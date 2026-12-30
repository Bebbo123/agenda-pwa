/**
 * HealthController.js
 * -----------------------------------------------------------------------------
 * Controller OOP dedicato al modulo SALUTE (Idratazione, Macros, Prodotti,
 * Open Food Facts e Scanner Codice a Barre).
 *
 * Separare questo controller da `main.js` impedisce che l'orchestratore diventi
 * monolitico man mano che aggiungiamo i moduli del Life OS (Salute, Kakebo, Piani).
 */

import { HydrationLog, HydrationSummary } from '../models/HydrationLog.js';
import { FoodProduct } from '../models/FoodProduct.js';
import { MealEntry, MacroSummary, DEFAULT_MACRO_TARGETS } from '../models/MealEntry.js';
import { HealthTrend } from '../models/HealthTrend.js';
import { HealthCloudService } from '../services/HealthCloudService.js';
import { OpenFoodFactsService } from '../services/OpenFoodFactsService.js';
import { BarcodeScannerService } from '../services/BarcodeScannerService.js';
import { HealthUI } from '../ui/HealthUI.js';

export class HealthController {
  /**
   * @param {Object} bridge - Ponte leggero verso AgendaApp (data corrente, toast, navigazione date)
   */
  constructor(bridge) {
    this.bridge = bridge;
    this.cloud = new HealthCloudService();
    this.off = new OpenFoodFactsService();
    this.scanner = new BarcodeScannerService();

    this.currentUser = null;
    this.unsubscribeRealtime = null;
    this.realtimeTimer = null;

    this.targets = { ...DEFAULT_MACRO_TARGETS };
    this.hydrationByDate = new Map(); // { "YYYY-MM-DD": HydrationLog[] }
    this.mealsByDate = new Map();     // { "YYYY-MM-DD": MealEntry[] }
    this.products = [];               // FoodProduct[] salvati dall'utente

    this.ui = new HealthUI({
      onShiftDate: (delta) => this.bridge.onShiftDate(delta),
      onSelectToday: () => this.bridge.onSelectToday(),
      onAddWater: (ml) => this.addWater(ml),
      onUndoWater: () => this.undoLastWater(),
      onOpenTargets: () => this.ui.openTargetsModal(this.targets),
      onSaveTargets: (newTargets) => this.saveTargets(newTargets),
      onOpenScanner: () => this.openScanner(),
      onCloseScanner: () => this.scanner.stop(),
      onBarcodeLookup: (code) => this.handleBarcodeDetected(code),
      onSearchOnlineProducts: (query) => this.searchOnlineProducts(query),
      onPickSavedProduct: (id) => this.pickSavedProduct(id),
      onDeleteProduct: (id) => this.deleteProduct(id),
      onCreateCustomProduct: (product) => this.createCustomProduct(product),
      onLogMealFromProduct: (payload) => this.logMealFromProduct(payload),
      onDeleteMealEntry: (id) => this.deleteMealEntry(id),
      onRefreshHealthUI: () => this.render(),
    });

    this.seedStarterProducts();
  }

  seedStarterProducts() {
    if (this.products.length > 0) return;
    this.products = [
      new FoodProduct({
        name: 'Yogurt Greco 0%',
        brand: 'Fage',
        kcalPer100g: 54,
        proteinPer100g: 10.3,
        carbsPer100g: 3,
        fatPer100g: 0,
        defaultServingG: 170,
      }),
      new FoodProduct({
        name: "Fiocchi d'avena",
        brand: 'Base',
        kcalPer100g: 372,
        proteinPer100g: 13.5,
        carbsPer100g: 58.7,
        fatPer100g: 7,
        defaultServingG: 60,
      }),
      new FoodProduct({
        name: 'Petto di pollo',
        brand: 'Fresco',
        kcalPer100g: 110,
        proteinPer100g: 23.3,
        carbsPer100g: 0,
        fatPer100g: 1.2,
        defaultServingG: 180,
      }),
    ];
  }

  // ===========================================================================
  // CICLO DI VITA UTENTE & SYNC CLOUD
  // ===========================================================================

  async setUser(user) {
    const prevId = this.currentUser?.id ?? null;
    const nextId = user?.id ?? null;
    this.currentUser = user;

    if (prevId !== nextId) {
      this.stopRealtime();
      this.hydrationByDate.clear();
      this.mealsByDate.clear();

      if (user) {
        this.startRealtime(user.id);
        await this.syncAllForCurrentDate();
      } else {
        this.targets = { ...DEFAULT_MACRO_TARGETS };
        this.products = [];
        this.seedStarterProducts();
        this.render();
      }
    }
  }

  async onDateChanged() {
    if (this.currentUser && this.bridge.isOnline()) {
      await this.syncDayFromCloud(this.bridge.getCurrentDate());
    } else {
      this.render();
    }
  }

  getSevenDayBounds(endDate) {
    const [y, m, d] = endDate.split('-').map(Number);
    const startObj = new Date(y, m - 1, d - 6);
    const startDate = `${startObj.getFullYear()}-${String(startObj.getMonth() + 1).padStart(2, '0')}-${String(startObj.getDate()).padStart(2, '0')}`;
    return { startDate, endDate };
  }

  async syncAllForCurrentDate() {
    if (!this.currentUser || !this.bridge.isOnline()) {
      this.render();
      return;
    }

    const { startDate, endDate } = this.getSevenDayBounds(this.bridge.getCurrentDate());
    try {
      const [targets, products, hydrationRange, mealsRange] = await Promise.all([
        this.cloud.loadTargets(),
        this.cloud.loadProducts(),
        this.cloud.loadHydrationForRange(startDate, endDate),
        this.cloud.loadMealsForRange(startDate, endDate),
      ]);

      this.targets = targets;
      this.products = products;
      this.mergeDateRange(this.hydrationByDate, hydrationRange, endDate, 7);
      this.mergeDateRange(this.mealsByDate, mealsRange, endDate, 7);
      this.render();
    } catch (error) {
      console.warn('[HealthController] Errore sync iniziale:', error);
      this.render();
    }
  }

  async syncDayFromCloud(date) {
    if (!this.currentUser || !this.bridge.isOnline()) return;
    const { startDate, endDate } = this.getSevenDayBounds(date);
    try {
      const [hydrationRange, mealsRange] = await Promise.all([
        this.cloud.loadHydrationForRange(startDate, endDate),
        this.cloud.loadMealsForRange(startDate, endDate),
      ]);
      this.mergeDateRange(this.hydrationByDate, hydrationRange, endDate, 7);
      this.mergeDateRange(this.mealsByDate, mealsRange, endDate, 7);
      this.render();
    } catch (error) {
      console.warn('[HealthController] Errore sync giorno:', error);
    }
  }

  mergeDateRange(targetMap, incomingMap, endDate, daysCount) {
    const [y, m, d] = endDate.split('-').map(Number);
    for (let i = 0; i < daysCount; i++) {
      const dt = new Date(y, m - 1, d - i);
      const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      targetMap.set(iso, incomingMap.get(iso) ?? []);
    }
  }

  startRealtime(userId) {
    this.stopRealtime();
    this.unsubscribeRealtime = this.cloud.subscribeToHealthChanges(userId, () => {
      clearTimeout(this.realtimeTimer);
      this.realtimeTimer = setTimeout(() => {
        if (this.currentUser && this.bridge.isOnline()) {
          this.syncAllForCurrentDate();
        }
      }, 350);
    });
  }

  stopRealtime() {
    clearTimeout(this.realtimeTimer);
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
  }

  // ===========================================================================
  // IDRATAZIONE GIORNALIERA
  // ===========================================================================

  getHydrationLogs(date = this.bridge.getCurrentDate()) {
    if (!this.hydrationByDate.has(date)) {
      this.hydrationByDate.set(date, []);
    }
    return this.hydrationByDate.get(date);
  }

  async addWater(amountMl) {
    const date = this.bridge.getCurrentDate();
    const log = new HydrationLog({ agendaDate: date, amountMl });
    const logs = this.getHydrationLogs(date);
    logs.push(log);
    this.render();
    this.bridge.showToast(`+${amountMl} ml registrati`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.addHydrationLog(log);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async undoLastWater() {
    const date = this.bridge.getCurrentDate();
    const logs = this.getHydrationLogs(date);
    if (logs.length === 0) {
      this.bridge.showToast('Nessuna bevuta da annullare oggi');
      return;
    }

    const removed = logs.pop();
    this.render();
    this.bridge.showToast(`Rimossi ${removed.amountMl} ml`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteHydrationLog(removed.id);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  // ===========================================================================
  // SCANNER CODICE A BARRE & OPEN FOOD FACTS
  // ===========================================================================

  async openScanner() {
    const videoEl = this.ui.openBarcodeModal();
    try {
      await this.scanner.start(videoEl, (code) => {
        this.handleBarcodeDetected(code);
      });
      this.ui.setBarcodeStatus('Inquadra il codice a barre nel riquadro...');
    } catch (error) {
      this.ui.setBarcodeStatus(
        error.message || 'Fotocamera non attiva: digita il codice EAN qui sotto.'
      );
    }
  }

  async handleBarcodeDetected(rawCode) {
    const cleanCode = String(rawCode ?? '').replace(/\D/g, '');
    if (cleanCode.length < 6) {
      this.ui.setBarcodeStatus('Codice a barre non valido (minimo 6 cifre).');
      return;
    }

    // 1. Controlla prima nella tua libreria salvata (istantaneo e funziona anche offline!)
    const localMatch = this.products.find((p) => p.barcode === cleanCode);
    if (localMatch) {
      this.ui.closeBarcodeModal();
      this.bridge.showToast(`Trovato in libreria: ${localMatch.name}`);
      this.ui.openMealModal(localMatch, { isExternal: false });
      return;
    }

    // 2. Altrimenti cerca su Open Food Facts
    this.ui.setBarcodeStatus(`Ricerca codice ${cleanCode} su Open Food Facts...`);
    try {
      const product = await this.off.fetchByBarcode(cleanCode);
      this.ui.closeBarcodeModal();

      if (product) {
        this.bridge.showToast(`Trovato: ${product.displayName}`);
        this.ui.openMealModal(product, { isExternal: true });
      } else {
        this.bridge.showToast('Prodotto non trovato online: inseriscilo una volta a mano!');
        this.ui.openNewProductModal(cleanCode);
      }
    } catch (error) {
      this.ui.setBarcodeStatus(error.message);
    }
  }

  async searchOnlineProducts(query) {
    try {
      const results = await this.off.searchProducts(query);
      if (results.length === 0) {
        this.bridge.showToast('Nessun prodotto trovato su Open Food Facts');
      } else {
        this.bridge.showToast(`Trovati ${results.length} prodotti online`);
      }
      return results;
    } catch (error) {
      this.bridge.showToast(error.message);
      return [];
    }
  }

  // ===========================================================================
  // LIBRERIA PRODOTTI, PASTI & TARGET
  // ===========================================================================

  pickSavedProduct(productId) {
    const product = this.products.find((p) => p.id === productId);
    if (!product) return;
    this.ui.openMealModal(product, { isExternal: false });
  }

  async createCustomProduct(product) {
    this.products.unshift(product);
    this.render();
    this.bridge.showToast(`Prodotto "${product.name}" salvato!`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveProduct(product);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }

    // Apre subito il modale grammatura così puoi registrarlo nel pasto con 1 tap!
    this.ui.openMealModal(product, { isExternal: false });
  }

  async deleteProduct(productId) {
    const target = this.products.find((p) => p.id === productId);
    if (!target) return;
    if (!window.confirm(`Vuoi eliminare "${target.displayName}" dalla tua libreria prodotti?`)) {
      return;
    }

    this.products = this.products.filter((p) => p.id !== productId);
    this.render();
    this.bridge.showToast('Prodotto rimosso dalla libreria');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteProduct(productId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  getMealEntries(date = this.bridge.getCurrentDate()) {
    if (!this.mealsByDate.has(date)) {
      this.mealsByDate.set(date, []);
    }
    return this.mealsByDate.get(date);
  }

  async logMealFromProduct({ product, grams, mealType, saveToLibrary }) {
    const date = this.bridge.getCurrentDate();
    let productRef = product;

    // Se è arrivato da Open Food Facts / barcode e l'utente vuole salvarlo in libreria
    if (saveToLibrary) {
      const existingByBarcode =
        product.barcode && this.products.find((p) => p.barcode === product.barcode);

      if (existingByBarcode) {
        productRef = existingByBarcode;
      } else {
        this.products.unshift(product);
        if (this.currentUser && this.bridge.isOnline()) {
          try {
            await this.cloud.saveProduct(product);
          } catch (error) {
            console.warn('[Health] Salvataggio prodotto fallito:', error);
          }
        }
      }
    }

    const entry = MealEntry.fromProduct(productRef, {
      agendaDate: date,
      mealType,
      grams,
    });

    this.getMealEntries(date).push(entry);
    this.render();
    this.bridge.showToast(`Aggiunto ${entry.productName} (${Math.round(entry.kcal)} kcal)`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveMealEntry(entry);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async deleteMealEntry(entryId) {
    const date = this.bridge.getCurrentDate();
    const entries = this.getMealEntries(date);
    this.mealsByDate.set(
      date,
      entries.filter((e) => e.id !== entryId)
    );
    this.render();
    this.bridge.showToast('Voce rimossa dal diario');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteMealEntry(entryId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async saveTargets(newTargets) {
    this.targets = { ...this.targets, ...newTargets };
    this.render();
    this.bridge.showToast('Obiettivi Salute aggiornati ✓');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveTargets(this.targets);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render() {
    const date = this.bridge.getCurrentDate();
    const hydrationSummary = new HydrationSummary({
      agendaDate: date,
      goalMl: this.targets.waterGoalMl,
      logs: this.getHydrationLogs(date),
    });
    const macroSummary = new MacroSummary({
      entries: this.getMealEntries(date),
      targets: this.targets,
    });
    const healthTrend = new HealthTrend({
      endDate: date,
      daysCount: 7,
      mealsByDate: this.mealsByDate,
      hydrationByDate: this.hydrationByDate,
      targets: this.targets,
    });

    this.ui.render({
      dateLabel: this.bridge.formatDate(date),
      hydrationSummary,
      macroSummary,
      healthTrend,
      products: this.products,
    });
  }
}
