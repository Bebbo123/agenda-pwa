/**
 * HealthUI.js
 * -----------------------------------------------------------------------------
 * Classe OOP dedicata ESCLUSIVAMENTE all'interfaccia del modulo SALUTE:
 * - Idratazione giornaliera (card completa + strip rapida nell'header Giorno)
 * - Riepilogo Macros + Diario Pasti
 * - Libreria Prodotti personali + Ricerca online Open Food Facts
 * - Scanner Codice a Barre (fotocamera iPhone + input EAN manuale)
 * - Modale Grammatura con calcolo live + Modale Prodotto manuale + Modale Target
 *
 * Come AgendaUI, NON modifica mai i dati da sola: delega ogni azione al
 * controller (`main.js`) tramite `this.handlers`.
 */

import { MEAL_LABELS } from '../models/MealEntry.js';
import { FoodProduct } from '../models/FoodProduct.js';
import { ChartRenderer } from './ChartRenderer.js';

export class HealthUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeMealProduct = null;
    this.activeMealProductIsExternal = false;
    this.onlineResults = [];
    this.productFilter = '';
    this.activeSubtab = 'today'; // 'today' | 'trend' | 'library'
    this.activeTrendMetric = 'kcal'; // 'kcal' | 'protein' | 'water'
    this.lastTrend = null;

    this.el = {
      // Strip rapida acqua nella vista Giorno
      dayWaterText: document.getElementById('day-water-text'),
      btnDayWater250: document.getElementById('btn-day-water-250'),

      // Header data in vista Salute
      healthDateTitle: document.getElementById('health-date-title'),
      btnHealthPrev: document.getElementById('btn-health-prev'),
      btnHealthToday: document.getElementById('btn-health-today'),
      btnHealthNext: document.getElementById('btn-health-next'),
      btnHealthTargets: document.getElementById('btn-health-targets'),
      btnCustomizeMacros: document.getElementById('btn-customize-macros'),
      healthSubtabs: document.getElementById('health-subtabs'),

      // Card Andamento 7 giorni
      healthTrendAvg: document.getElementById('health-trend-avg'),
      healthTrendSwitcher: document.getElementById('health-trend-switcher'),
      healthTrendChart: document.getElementById('health-trend-chart'),

      // Card Idratazione
      waterAmount: document.getElementById('water-amount'),
      waterGoalLabel: document.getElementById('water-goal-label'),
      waterBarFill: document.getElementById('water-bar-fill'),
      waterButtons: document.getElementById('water-buttons'),

      // Card Macros
      kcalBig: document.getElementById('kcal-big'),
      kcalRemaining: document.getElementById('kcal-remaining'),
      kcalBarFill: document.getElementById('kcal-bar-fill'),
      macroGrid: document.getElementById('macro-grid'),
      btnOpenScanner: document.getElementById('btn-open-scanner'),
      btnOpenNewProduct: document.getElementById('btn-open-new-product'),
      mealGroups: document.getElementById('meal-groups'),

      // Libreria Prodotti & Ricerca Open Food Facts
      productSearchForm: document.getElementById('product-search-form'),
      productSearchInput: document.getElementById('product-search-input'),
      btnSearchOff: document.getElementById('btn-search-off'),
      productList: document.getElementById('product-list'),
      productsCount: document.getElementById('products-count'),

      // Modale Scanner Barcode
      barcodeModal: document.getElementById('barcode-modal'),
      barcodeVideo: document.getElementById('barcode-video'),
      barcodeStatus: document.getElementById('barcode-status'),
      barcodeManualForm: document.getElementById('barcode-manual-form'),
      barcodeManualInput: document.getElementById('barcode-manual-input'),
      btnCloseBarcode: document.getElementById('btn-close-barcode'),

      // Modale Grammatura & Pasto
      mealModal: document.getElementById('meal-modal'),
      mealProductTitle: document.getElementById('meal-product-title'),
      mealProductSub: document.getElementById('meal-product-sub'),
      mealForm: document.getElementById('meal-form'),
      mealTypeField: document.getElementById('meal-type-field'),
      mealGramsField: document.getElementById('meal-grams-field'),
      mealGramsChips: document.getElementById('meal-grams-chips'),
      mealPreviewBox: document.getElementById('meal-preview-box'),
      mealSaveToLibraryWrap: document.getElementById('meal-save-library-wrap'),
      mealSaveToLibrary: document.getElementById('meal-save-library'),
      mealError: document.getElementById('meal-error'),
      btnCloseMeal: document.getElementById('btn-close-meal'),
      btnCancelMeal: document.getElementById('btn-cancel-meal'),

      // Modale Nuovo Prodotto manuale
      productModal: document.getElementById('product-modal'),
      productForm: document.getElementById('product-form'),
      prodBarcode: document.getElementById('prod-barcode'),
      prodName: document.getElementById('prod-name'),
      prodBrand: document.getElementById('prod-brand'),
      prodKcal: document.getElementById('prod-kcal'),
      prodProtein: document.getElementById('prod-protein'),
      prodCarbs: document.getElementById('prod-carbs'),
      prodFat: document.getElementById('prod-fat'),
      prodServing: document.getElementById('prod-serving'),
      prodError: document.getElementById('prod-error'),
      btnCloseProduct: document.getElementById('btn-close-product'),
      btnCancelProduct: document.getElementById('btn-cancel-product'),

      // Modale Target Giornalieri
      targetsModal: document.getElementById('health-targets-modal'),
      targetsForm: document.getElementById('health-targets-form'),
      targetWater: document.getElementById('target-water'),
      targetKcal: document.getElementById('target-kcal'),
      targetProtein: document.getElementById('target-protein'),
      targetCarbs: document.getElementById('target-carbs'),
      targetFat: document.getElementById('target-fat'),
      targetAutoKcal: document.getElementById('target-auto-kcal'),
      btnCalcKcal: document.getElementById('btn-calc-kcal'),
      btnCloseTargets: document.getElementById('btn-close-targets'),
      btnCancelTargets: document.getElementById('btn-cancel-targets'),
    };

    this.bindEvents();
  }

  bindEvents() {
    // Strip rapida acqua nella vista Giorno
    this.el.btnDayWater250.addEventListener('click', () => this.handlers.onAddWater(250));

    // Navigazione data nella vista Salute
    this.el.btnHealthPrev.addEventListener('click', () => this.handlers.onShiftDate(-1));
    this.el.btnHealthToday.addEventListener('click', () => this.handlers.onSelectToday());
    this.el.btnHealthNext.addEventListener('click', () => this.handlers.onShiftDate(1));
    this.el.btnHealthTargets.addEventListener('click', () => this.handlers.onOpenTargets());
    if (this.el.btnCustomizeMacros) {
      this.el.btnCustomizeMacros.addEventListener('click', () => this.handlers.onOpenTargets());
    }

    // Sub-sezioni Salute (Oggi / Andamento 7gg / Libreria)
    if (this.el.healthSubtabs) {
      this.el.healthSubtabs.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-health-subtab]');
        if (!btn) return;
        this.setSubtab(btn.dataset.healthSubtab);
      });
    }

    // Switcher metrica grafico 7 giorni (Kcal / Proteine / Acqua)
    if (this.el.healthTrendSwitcher) {
      this.el.healthTrendSwitcher.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-trend-metric]');
        if (!btn) return;
        this.activeTrendMetric = btn.dataset.trendMetric;
        this.el.healthTrendSwitcher.querySelectorAll('[data-trend-metric]').forEach((b) => {
          b.classList.toggle('filter-chip--active', b.dataset.trendMetric === this.activeTrendMetric);
        });
        if (this.lastTrend) {
          this.renderTrend(this.lastTrend);
        }
      });
    }

    // Calcolo automatico Kcal dai grammi P/C/G nel modale personalizzazione macros
    const updateKcalHint = () => {
      const p = Number(this.el.targetProtein.value) || 0;
      const c = Number(this.el.targetCarbs.value) || 0;
      const f = Number(this.el.targetFat.value) || 0;
      const computed = Math.round(p * 4 + c * 4 + f * 9);
      if (this.el.targetAutoKcal) {
        this.el.targetAutoKcal.textContent = `Da macros: ${computed} kcal`;
      }
      return computed;
    };

    [this.el.targetProtein, this.el.targetCarbs, this.el.targetFat].forEach((input) => {
      input.addEventListener('input', updateKcalHint);
    });

    if (this.el.btnCalcKcal) {
      this.el.btnCalcKcal.addEventListener('click', () => {
        this.el.targetKcal.value = String(updateKcalHint());
      });
    }

    // Bottoni rapidi acqua (+250, +500, +750, Annulla)
    this.el.waterButtons.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-water-ml]');
      if (btn) {
        this.handlers.onAddWater(Number(btn.dataset.waterMl));
        return;
      }
      if (event.target.closest('[data-action="undo-water"]')) {
        this.handlers.onUndoWater();
      }
    });

    // Apertura Scanner & Nuovo Prodotto manuale
    this.el.btnOpenScanner.addEventListener('click', () => this.handlers.onOpenScanner());
    this.el.btnOpenNewProduct.addEventListener('click', () => this.openNewProductModal());

    // Eliminazione voci nel diario pasti
    this.el.mealGroups.addEventListener('click', (event) => {
      const delBtn = event.target.closest('[data-delete-meal]');
      if (!delBtn) return;
      this.handlers.onDeleteMealEntry(delBtn.dataset.deleteMeal);
    });

    // Filtro libreria locale & ricerca Open Food Facts
    this.el.productSearchInput.addEventListener('input', (event) => {
      this.productFilter = event.target.value;
      if (!this.productFilter.trim()) {
        this.onlineResults = [];
      }
      this.handlers.onRefreshHealthUI();
    });

    this.el.productSearchForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await this.triggerOnlineSearch();
    });

    this.el.btnSearchOff.addEventListener('click', async () => {
      await this.triggerOnlineSearch();
    });

    // Azioni sui prodotti della lista (Usa / Elimina)
    this.el.productList.addEventListener('click', (event) => {
      const useBtn = event.target.closest('[data-use-product]');
      if (useBtn) {
        const source = useBtn.dataset.source;
        const id = useBtn.dataset.useProduct;
        if (source === 'online') {
          const found = this.onlineResults.find((p) => p.id === id);
          if (found) this.openMealModal(found, { isExternal: true });
        } else {
          this.handlers.onPickSavedProduct(id);
        }
        return;
      }

      const delBtn = event.target.closest('[data-delete-product]');
      if (delBtn) {
        this.handlers.onDeleteProduct(delBtn.dataset.deleteProduct);
      }
    });

    // Modale Scanner Barcode
    this.el.btnCloseBarcode.addEventListener('click', () => this.closeBarcodeModal());
    this.el.barcodeModal.addEventListener('click', (event) => {
      if (event.target === this.el.barcodeModal) this.closeBarcodeModal();
    });
    this.el.barcodeManualForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = this.el.barcodeManualInput.value.trim();
      if (!code) return;
      await this.handlers.onBarcodeLookup(code);
    });

    // Modale Grammatura & Pasto
    this.el.btnCloseMeal.addEventListener('click', () => this.closeMealModal());
    this.el.btnCancelMeal.addEventListener('click', () => this.closeMealModal());
    this.el.mealModal.addEventListener('click', (event) => {
      if (event.target === this.el.mealModal) this.closeMealModal();
    });
    this.el.mealGramsField.addEventListener('input', () => this.updateMealPreview());
    this.el.mealGramsChips.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-grams]');
      if (!chip) return;
      this.el.mealGramsField.value = chip.dataset.grams;
      this.updateMealPreview();
    });
    this.el.mealForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handleMealSubmit();
    });

    // Modale Nuovo Prodotto manuale
    this.el.btnCloseProduct.addEventListener('click', () => this.closeProductModal());
    this.el.btnCancelProduct.addEventListener('click', () => this.closeProductModal());
    this.el.productModal.addEventListener('click', (event) => {
      if (event.target === this.el.productModal) this.closeProductModal();
    });
    this.el.productForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handleProductSubmit();
    });

    // Modale Target Giornalieri
    this.el.btnCloseTargets.addEventListener('click', () => this.closeTargetsModal());
    this.el.btnCancelTargets.addEventListener('click', () => this.closeTargetsModal());
    this.el.targetsModal.addEventListener('click', (event) => {
      if (event.target === this.el.targetsModal) this.closeTargetsModal();
    });
    this.el.targetsForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handlers.onSaveTargets({
        waterGoalMl: Number(this.el.targetWater.value),
        kcalGoal: Number(this.el.targetKcal.value),
        proteinGoalG: Number(this.el.targetProtein.value),
        carbsGoalG: Number(this.el.targetCarbs.value),
        fatGoalG: Number(this.el.targetFat.value),
      });
      this.closeTargetsModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (!this.el.barcodeModal.hidden) this.closeBarcodeModal();
      if (!this.el.mealModal.hidden) this.closeMealModal();
      if (!this.el.productModal.hidden) this.closeProductModal();
      if (!this.el.targetsModal.hidden) this.closeTargetsModal();
    });
  }

  // ===========================================================================
  // RENDER PRINCIPALE
  // ===========================================================================

  setSubtab(subtab) {
    this.activeSubtab = subtab;
    if (this.el.healthSubtabs) {
      this.el.healthSubtabs.querySelectorAll('[data-health-subtab]').forEach((btn) => {
        btn.classList.toggle('subtab-btn--active', btn.dataset.healthSubtab === subtab);
      });
    }
    document.querySelectorAll('[data-health-section]').forEach((sec) => {
      sec.hidden = sec.dataset.healthSection !== subtab;
    });
  }

  render({ dateLabel, hydrationSummary, macroSummary, healthTrend, products }) {
    this.lastTrend = healthTrend;

    // 1. Strip acqua veloce nell'header della vista Giorno
    this.el.dayWaterText.textContent = `${hydrationSummary.formattedTotal} / ${hydrationSummary.formattedGoal}`;

    // 2. Data vista Salute
    this.el.healthDateTitle.textContent = dateLabel;

    // 3. Card Idratazione
    this.el.waterAmount.textContent = hydrationSummary.formattedTotal;
    this.el.waterGoalLabel.textContent =
      `Obiettivo ${hydrationSummary.formattedGoal} · ${hydrationSummary.rawPercent}% (${hydrationSummary.glassesCount} bicchieri)`;
    this.el.waterBarFill.style.width = `${hydrationSummary.percent}%`;

    // 4. Card Macros
    this.el.kcalBig.textContent = `${macroSummary.totalKcal} / ${macroSummary.targets.kcalGoal} kcal`;
    this.el.kcalRemaining.textContent =
      macroSummary.remainingKcal >= 0
        ? `Restanti: ${macroSummary.remainingKcal} kcal`
        : `Surplus: +${Math.abs(macroSummary.remainingKcal)} kcal`;
    this.el.kcalBarFill.style.width = `${macroSummary.kcalPercent}%`;

    this.el.macroGrid.innerHTML = `
      <div class="macro-card">
        <span class="macro-card-label">Proteine</span>
        <span class="macro-card-val">${macroSummary.totalProteinG} / ${macroSummary.targets.proteinGoalG} g</span>
        <div class="macro-bar-track"><div class="macro-bar-fill macro-bar-fill--protein" style="width: ${macroSummary.proteinPercent}%"></div></div>
      </div>
      <div class="macro-card">
        <span class="macro-card-label">Carboidrati</span>
        <span class="macro-card-val">${macroSummary.totalCarbsG} / ${macroSummary.targets.carbsGoalG} g</span>
        <div class="macro-bar-track"><div class="macro-bar-fill macro-bar-fill--carbs" style="width: ${macroSummary.carbsPercent}%"></div></div>
      </div>
      <div class="macro-card">
        <span class="macro-card-label">Grassi</span>
        <span class="macro-card-val">${macroSummary.totalFatG} / ${macroSummary.targets.fatGoalG} g</span>
        <div class="macro-bar-track"><div class="macro-bar-fill macro-bar-fill--fat" style="width: ${macroSummary.fatPercent}%"></div></div>
      </div>
    `;

    // 5. Grafico Andamento 7 giorni
    if (healthTrend) {
      this.renderTrend(healthTrend);
    }

    // 6. Diario Pasti
    this.renderMealGroups(macroSummary);

    // 7. Libreria Prodotti + Risultati online Open Food Facts
    this.renderProducts(products);
  }

  renderTrend(trend) {
    if (this.el.healthTrendAvg) {
      this.el.healthTrendAvg.innerHTML = `
        <div class="trend-avg-pill"><span>Media Kcal</span><strong>${trend.avgKcal}</strong></div>
        <div class="trend-avg-pill"><span>Proteine</span><strong>${trend.avgProteinG} g</strong></div>
        <div class="trend-avg-pill"><span>Carbo</span><strong>${trend.avgCarbsG} g</strong></div>
        <div class="trend-avg-pill"><span>Grassi</span><strong>${trend.avgFatG} g</strong></div>
        <div class="trend-avg-pill"><span>Acqua</span><strong>${trend.formattedAvgWater}</strong></div>
      `;
    }
    if (this.el.healthTrendChart) {
      this.el.healthTrendChart.innerHTML = ChartRenderer.renderHealthTrendSVG(
        trend,
        this.activeTrendMetric
      );
    }
  }

  renderMealGroups(macroSummary) {
    const grouped = macroSummary.getEntriesByMealType();
    const sections = [];

    for (const [mealType, entries] of grouped.entries()) {
      if (entries.length === 0) continue;
      const mealKcal = Math.round(entries.reduce((s, e) => s + e.kcal, 0));

      const itemsHtml = entries
        .map(
          (e) => `
          <div class="meal-item">
            <div class="meal-item-main">
              <span class="meal-item-name">${this.escapeHtml(e.productName)}</span>
              <span class="meal-item-macros tabular">
                ${e.grams}g · <strong>${Math.round(e.kcal)} kcal</strong> · P ${e.proteinG}g · C ${e.carbsG}g · G ${e.fatG}g
              </span>
            </div>
            <button type="button" class="btn btn-ghost btn-compact" data-delete-meal="${e.id}" aria-label="Rimuovi pasto">✕</button>
          </div>
        `
        )
        .join('');

      sections.push(`
        <div class="meal-group">
          <div class="meal-group-head tabular">
            <span>${MEAL_LABELS[mealType]}</span>
            <span>${mealKcal} kcal</span>
          </div>
          ${itemsHtml}
        </div>
      `);
    }

    this.el.mealGroups.innerHTML =
      sections.length > 0
        ? sections.join('')
        : '<p class="empty-hint">Nessun alimento registrato oggi. Scansiona un codice a barre o scegli un prodotto dalla libreria!</p>';
  }

  renderProducts(savedProducts) {
    const q = this.productFilter.trim().toLowerCase();
    const filteredSaved = q
      ? savedProducts.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.barcode.includes(q)
        )
      : savedProducts;

    this.el.productsCount.textContent = `${savedProducts.length} salvati`;

    const savedHtml = filteredSaved.map((p) => this.renderProductRow(p, 'saved'));
    const onlineHtml = this.onlineResults.map((p) => this.renderProductRow(p, 'online'));

    const combined = [...onlineHtml, ...savedHtml];
    this.el.productList.innerHTML =
      combined.length > 0
        ? combined.join('')
        : '<p class="empty-hint">Nessun prodotto locale trovato. Premi "Cerca online" per cercarlo su Open Food Facts o aggiungilo a mano!</p>';
  }

  renderProductRow(product, source) {
    const isOnline = source === 'online';
    const badge = isOnline ? '<span class="source-pill">Open Food Facts</span>' : '';
    const deleteBtn = isOnline
      ? ''
      : `<button type="button" class="btn btn-ghost btn-compact" data-delete-product="${product.id}" aria-label="Elimina prodotto">✕</button>`;

    return `
      <div class="product-item">
        <div class="product-item-main">
          <span class="product-item-name">${this.escapeHtml(product.displayName)}${badge}</span>
          <span class="product-item-meta tabular">
            100g: <strong>${Math.round(product.kcalPer100g)} kcal</strong> · P ${product.proteinPer100g}g · C ${product.carbsPer100g}g · G ${product.fatPer100g}g
          </span>
        </div>
        <div class="product-item-actions">
          <button type="button" class="btn btn-compact" data-use-product="${product.id}" data-source="${source}">+ Usa</button>
          ${deleteBtn}
        </div>
      </div>
    `;
  }

  async triggerOnlineSearch() {
    const query = this.el.productSearchInput.value.trim();
    if (query.length < 2) return;

    this.el.btnSearchOff.disabled = true;
    this.el.btnSearchOff.textContent = '...';
    try {
      this.onlineResults = await this.handlers.onSearchOnlineProducts(query);
      this.handlers.onRefreshHealthUI();
    } finally {
      this.el.btnSearchOff.disabled = false;
      this.el.btnSearchOff.textContent = 'Cerca Online';
    }
  }

  // ===========================================================================
  // MODALI (SCANNER BARCODE, GRAMMATURA PASTO, PRODOTTO MANUALE, TARGET)
  // ===========================================================================

  openBarcodeModal() {
    this.el.barcodeManualInput.value = '';
    this.el.barcodeStatus.textContent = 'Avvio fotocamera posteriore...';
    this.el.barcodeModal.hidden = false;
    return this.el.barcodeVideo;
  }

  setBarcodeStatus(text) {
    this.el.barcodeStatus.textContent = text;
  }

  closeBarcodeModal() {
    this.el.barcodeModal.hidden = true;
    this.handlers.onCloseScanner();
  }

  openMealModal(product, { isExternal = false } = {}) {
    this.activeMealProduct = product;
    this.activeMealProductIsExternal = isExternal;

    this.el.mealProductTitle.textContent = product.displayName;
    this.el.mealProductSub.textContent =
      `Valori per 100g: ${Math.round(product.kcalPer100g)} kcal · P ${product.proteinPer100g}g · C ${product.carbsPer100g}g · G ${product.fatPer100g}g`;
    this.el.mealGramsField.value = String(product.defaultServingG || 100);
    this.el.mealSaveToLibraryWrap.hidden = !isExternal;
    this.el.mealSaveToLibrary.checked = isExternal;
    this.el.mealError.hidden = true;

    this.updateMealPreview();
    this.el.mealModal.hidden = false;
    setTimeout(() => this.el.mealGramsField.focus(), 40);
  }

  closeMealModal() {
    this.el.mealModal.hidden = true;
    this.activeMealProduct = null;
  }

  updateMealPreview() {
    if (!this.activeMealProduct) return;
    const grams = Number(this.el.mealGramsField.value);
    if (!Number.isFinite(grams) || grams <= 0) {
      this.el.mealPreviewBox.innerHTML = '';
      return;
    }
    const calc = this.activeMealProduct.calculateForGrams(grams);
    this.el.mealPreviewBox.innerHTML = `
      <div class="macro-preview-cell">
        <span class="macro-preview-label">Kcal</span>
        <span class="macro-preview-val">${Math.round(calc.kcal)}</span>
      </div>
      <div class="macro-preview-cell">
        <span class="macro-preview-label">Prot</span>
        <span class="macro-preview-val">${calc.proteinG}g</span>
      </div>
      <div class="macro-preview-cell">
        <span class="macro-preview-label">Carbo</span>
        <span class="macro-preview-val">${calc.carbsG}g</span>
      </div>
      <div class="macro-preview-cell">
        <span class="macro-preview-label">Grassi</span>
        <span class="macro-preview-val">${calc.fatG}g</span>
      </div>
    `;
  }

  handleMealSubmit() {
    if (!this.activeMealProduct) return;
    try {
      this.handlers.onLogMealFromProduct({
        product: this.activeMealProduct,
        grams: Number(this.el.mealGramsField.value),
        mealType: this.el.mealTypeField.value,
        saveToLibrary: this.activeMealProductIsExternal && this.el.mealSaveToLibrary.checked,
      });
      this.closeMealModal();
    } catch (error) {
      this.el.mealError.textContent = error.message;
      this.el.mealError.hidden = false;
    }
  }

  openNewProductModal(prefillBarcode = '') {
    this.el.productForm.reset();
    this.el.prodBarcode.value = prefillBarcode;
    this.el.prodServing.value = '100';
    this.el.prodError.hidden = true;
    this.el.productModal.hidden = false;
    setTimeout(() => this.el.prodName.focus(), 40);
  }

  closeProductModal() {
    this.el.productModal.hidden = true;
  }

  handleProductSubmit() {
    try {
      const product = new FoodProduct({
        barcode: this.el.prodBarcode.value,
        name: this.el.prodName.value,
        brand: this.el.prodBrand.value,
        kcalPer100g: this.el.prodKcal.value,
        proteinPer100g: this.el.prodProtein.value,
        carbsPer100g: this.el.prodCarbs.value,
        fatPer100g: this.el.prodFat.value,
        defaultServingG: this.el.prodServing.value,
      });
      this.handlers.onCreateCustomProduct(product);
      this.closeProductModal();
    } catch (error) {
      this.el.prodError.textContent = error.message;
      this.el.prodError.hidden = false;
    }
  }

  openTargetsModal(targets) {
    this.el.targetWater.value = String(targets.waterGoalMl);
    this.el.targetKcal.value = String(targets.kcalGoal);
    this.el.targetProtein.value = String(targets.proteinGoalG);
    this.el.targetCarbs.value = String(targets.carbsGoalG);
    this.el.targetFat.value = String(targets.fatGoalG);
    if (this.el.targetAutoKcal) {
      const computed = Math.round(
        targets.proteinGoalG * 4 + targets.carbsGoalG * 4 + targets.fatGoalG * 9
      );
      this.el.targetAutoKcal.textContent = `Da macros: ${computed} kcal`;
    }
    this.el.targetsModal.hidden = false;
  }

  closeTargetsModal() {
    this.el.targetsModal.hidden = true;
  }

  escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
