/**
 * KakeboUI.js
 * -----------------------------------------------------------------------------
 * Interfaccia OOP minimalista in stile giapponese per il modulo KAKEBO & PAC:
 * - Organizzata in 3 sotto-sezioni pulite (`Panoramica` | `Budget & Categorie` | `PAC & Fissi`)
 * - Grafico SVG dell'andamento 6 mesi (Entrate vs Spese + linea Risparmio)
 * - Categorie di ENTRATA completamente separate dalle spese (Stipendio, Freelance, ecc.)
 * - Categorie di SPESA personalizzabili con limiti massimi mensili (Budget Cap) e
 *   barre visive di allerta (Matcha ok · Hinoki >= 80% · Vermiglio sforato)
 */

import { FinanceEntry, FINANCE_TYPES, KAKEBO_LABELS } from '../models/FinanceEntry.js';
import { FinanceCategory, CATEGORY_KINDS } from '../models/FinanceCategory.js';
import { Subscription } from '../models/Subscription.js';
import { SavingsGoal } from '../models/SavingsGoal.js';
import { ChartRenderer } from './ChartRenderer.js';

export class KakeboUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeFilter = 'all';
    this.activeSubtab = 'overview'; // 'overview' | 'budgets' | 'pac'
    this.activeContributeGoalId = null;
    this.cachedCategories = [];

    this.el = {
      monthTitle: document.getElementById('kakebo-month-title'),
      btnPrevMonth: document.getElementById('btn-kakebo-prev'),
      btnCurrMonth: document.getElementById('btn-kakebo-curr'),
      btnNextMonth: document.getElementById('btn-kakebo-next'),
      btnNewEntry: document.getElementById('btn-kakebo-new-entry'),
      subtabs: document.getElementById('kakebo-subtabs'),

      kpiGrid: document.getElementById('kakebo-kpi-grid'),
      trendChart: document.getElementById('kakebo-trend-chart'),
      pillarList: document.getElementById('kakebo-pillar-list'),
      incomeBreakdown: document.getElementById('kakebo-income-breakdown'),
      filterChips: document.getElementById('kakebo-filter-chips'),
      entryList: document.getElementById('kakebo-entry-list'),
      entryCount: document.getElementById('kakebo-entry-count'),

      // Budget & Categorie personalizzabili
      budgetList: document.getElementById('kakebo-budget-list'),
      incomeCatList: document.getElementById('kakebo-income-cat-list'),
      btnNewCategory: document.getElementById('btn-kakebo-new-cat'),

      // PAC & Abbonamenti
      pacList: document.getElementById('kakebo-pac-list'),
      btnNewPac: document.getElementById('btn-kakebo-new-pac'),
      subsBanner: document.getElementById('kakebo-subs-banner'),
      subsList: document.getElementById('kakebo-subs-list'),
      btnNewSub: document.getElementById('btn-kakebo-new-sub'),

      // Modale Movimento
      entryModal: document.getElementById('finance-entry-modal'),
      entryForm: document.getElementById('finance-entry-form'),
      entryType: document.getElementById('fin-type'),
      entryCategoryWrap: document.getElementById('fin-category-wrap'),
      entryCategoryLabel: document.getElementById('fin-category-label'),
      entryCategory: document.getElementById('fin-category'),
      entryPillarWrap: document.getElementById('fin-pillar-wrap'),
      entryPillar: document.getElementById('fin-pillar'),
      entryTitle: document.getElementById('fin-title'),
      entryAmount: document.getElementById('fin-amount'),
      entryDate: document.getElementById('fin-date'),
      entryNotes: document.getElementById('fin-notes'),
      entryError: document.getElementById('fin-entry-error'),
      btnCloseEntry: document.getElementById('btn-close-fin-entry'),
      btnCancelEntry: document.getElementById('btn-cancel-fin-entry'),

      // Modale Categoria & Limite Budget
      catModal: document.getElementById('finance-category-modal'),
      catModalTitle: document.getElementById('fin-cat-modal-title'),
      catForm: document.getElementById('finance-category-form'),
      catId: document.getElementById('fin-cat-id'),
      catKind: document.getElementById('fin-cat-kind'),
      catName: document.getElementById('fin-cat-name'),
      catExpenseFields: document.getElementById('fin-cat-expense-fields'),
      catPillar: document.getElementById('fin-cat-pillar'),
      catBudget: document.getElementById('fin-cat-budget'),
      catError: document.getElementById('fin-cat-error'),
      btnCloseCat: document.getElementById('btn-close-fin-cat'),
      btnCancelCat: document.getElementById('btn-cancel-fin-cat'),

      // Modale Abbonamento
      subModal: document.getElementById('subscription-modal'),
      subForm: document.getElementById('subscription-form'),
      subName: document.getElementById('sub-name'),
      subAmount: document.getElementById('sub-amount'),
      subCycle: document.getElementById('sub-cycle'),
      subPillar: document.getElementById('sub-pillar'),
      subDay: document.getElementById('sub-day'),
      subError: document.getElementById('sub-error'),
      btnCloseSub: document.getElementById('btn-close-sub'),
      btnCancelSub: document.getElementById('btn-cancel-sub'),

      // Modale Obiettivo PAC
      pacModal: document.getElementById('pac-goal-modal'),
      pacForm: document.getElementById('pac-goal-form'),
      pacName: document.getElementById('pac-name'),
      pacTarget: document.getElementById('pac-target'),
      pacCurrent: document.getElementById('pac-current'),
      pacMonthly: document.getElementById('pac-monthly'),
      pacError: document.getElementById('pac-error'),
      btnClosePac: document.getElementById('btn-close-pac'),
      btnCancelPac: document.getElementById('btn-cancel-pac'),

      // Modale Versamento rapido PAC
      contribModal: document.getElementById('pac-contrib-modal'),
      contribTitle: document.getElementById('pac-contrib-title'),
      contribForm: document.getElementById('pac-contrib-form'),
      contribAmount: document.getElementById('pac-contrib-amount'),
      contribLogEntry: document.getElementById('pac-contrib-log'),
      contribError: document.getElementById('pac-contrib-error'),
      btnCloseContrib: document.getElementById('btn-close-contrib'),
      btnCancelContrib: document.getElementById('btn-cancel-contrib'),
    };

    this.bindEvents();
  }

  bindEvents() {
    this.el.btnPrevMonth.addEventListener('click', () => this.handlers.onShiftMonth(-1));
    this.el.btnCurrMonth.addEventListener('click', () => this.handlers.onSelectCurrentMonth());
    this.el.btnNextMonth.addEventListener('click', () => this.handlers.onShiftMonth(1));
    this.el.btnNewEntry.addEventListener('click', () => this.openEntryModal());
    this.el.btnNewCategory.addEventListener('click', () => this.openCategoryModal());
    this.el.btnNewPac.addEventListener('click', () => this.openPacModal());
    this.el.btnNewSub.addEventListener('click', () => this.openSubModal());

    // Sub-sezioni Kakebo (Panoramica / Budget & Categorie / PAC & Fissi)
    if (this.el.subtabs) {
      this.el.subtabs.addEventListener('click', (event) => {
        const btn = event.target.closest('[data-kakebo-subtab]');
        if (!btn) return;
        this.setSubtab(btn.dataset.kakeboSubtab);
      });
    }

    // Filtri lista movimenti
    this.el.filterChips.addEventListener('click', (event) => {
      const chip = event.target.closest('[data-fin-filter]');
      if (!chip) return;
      this.activeFilter = chip.dataset.finFilter;
      this.el.filterChips.querySelectorAll('[data-fin-filter]').forEach((btn) => {
        btn.classList.toggle('filter-chip--active', btn.dataset.finFilter === this.activeFilter);
      });
      this.handlers.onRefreshUI();
    });

    this.el.entryList.addEventListener('click', (event) => {
      const del = event.target.closest('[data-delete-entry]');
      if (del) this.handlers.onDeleteEntry(del.dataset.deleteEntry);
    });

    // Azioni Budget & Categorie Spesa
    this.el.budgetList.addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-edit-cat]');
      if (editBtn) {
        const cat = this.cachedCategories.find((c) => c.id === editBtn.dataset.editCat);
        if (cat) this.openCategoryModal(cat);
        return;
      }
      const delBtn = event.target.closest('[data-delete-cat]');
      if (delBtn) this.handlers.onDeleteCategory(delBtn.dataset.deleteCat);
    });

    // Azioni Categorie Entrata
    this.el.incomeCatList.addEventListener('click', (event) => {
      const editBtn = event.target.closest('[data-edit-cat]');
      if (editBtn) {
        const cat = this.cachedCategories.find((c) => c.id === editBtn.dataset.editCat);
        if (cat) this.openCategoryModal(cat);
        return;
      }
      const delBtn = event.target.closest('[data-delete-cat]');
      if (delBtn) this.handlers.onDeleteCategory(delBtn.dataset.deleteCat);
    });

    // Azioni Piano di Accumulo (PAC)
    this.el.pacList.addEventListener('click', (event) => {
      const contribBtn = event.target.closest('[data-contribute-goal]');
      if (contribBtn) {
        this.openContribModal(
          contribBtn.dataset.contributeGoal,
          contribBtn.dataset.goalName,
          Number(contribBtn.dataset.suggestedCents || 0)
        );
        return;
      }
      const delBtn = event.target.closest('[data-delete-goal]');
      if (delBtn) this.handlers.onDeleteSavingsGoal(delBtn.dataset.deleteGoal);
    });

    // Azioni Abbonamenti
    this.el.subsList.addEventListener('click', (event) => {
      const logBtn = event.target.closest('[data-log-sub]');
      if (logBtn) {
        this.handlers.onLogSubscriptionToMonth(logBtn.dataset.logSub);
        return;
      }
      const toggleBtn = event.target.closest('[data-toggle-sub]');
      if (toggleBtn) {
        this.handlers.onToggleSubscription(toggleBtn.dataset.toggleSub);
        return;
      }
      const delBtn = event.target.closest('[data-delete-sub]');
      if (delBtn) this.handlers.onDeleteSubscription(delBtn.dataset.deleteSub);
    });

    // Modale Movimento: adatta dinamicamente le categorie tra Entrata / Spesa / PAC!
    this.el.entryType.addEventListener('change', () => this.syncEntryModalCategories());
    this.el.entryCategory.addEventListener('change', () => {
      if (this.el.entryType.value !== FINANCE_TYPES.EXPENSE) return;
      const selected = this.cachedCategories.find(
        (c) => c.kind === CATEGORY_KINDS.EXPENSE && c.name === this.el.entryCategory.value
      );
      if (selected) {
        this.el.entryPillar.value = selected.kakeboPillar;
      }
    });

    this.el.btnCloseEntry.addEventListener('click', () => (this.el.entryModal.hidden = true));
    this.el.btnCancelEntry.addEventListener('click', () => (this.el.entryModal.hidden = true));
    this.el.entryModal.addEventListener('click', (e) => {
      if (e.target === this.el.entryModal) this.el.entryModal.hidden = true;
    });
    this.el.entryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleEntrySubmit();
    });

    // Modale Categoria & Budget
    this.el.catKind.addEventListener('change', () => {
      this.el.catExpenseFields.hidden = this.el.catKind.value !== CATEGORY_KINDS.EXPENSE;
    });
    this.el.btnCloseCat.addEventListener('click', () => (this.el.catModal.hidden = true));
    this.el.btnCancelCat.addEventListener('click', () => (this.el.catModal.hidden = true));
    this.el.catModal.addEventListener('click', (e) => {
      if (e.target === this.el.catModal) this.el.catModal.hidden = true;
    });
    this.el.catForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleCategorySubmit();
    });

    // Modale Abbonamento
    this.el.btnCloseSub.addEventListener('click', () => (this.el.subModal.hidden = true));
    this.el.btnCancelSub.addEventListener('click', () => (this.el.subModal.hidden = true));
    this.el.subModal.addEventListener('click', (e) => {
      if (e.target === this.el.subModal) this.el.subModal.hidden = true;
    });
    this.el.subForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSubSubmit();
    });

    // Modale PAC
    this.el.btnClosePac.addEventListener('click', () => (this.el.pacModal.hidden = true));
    this.el.btnCancelPac.addEventListener('click', () => (this.el.pacModal.hidden = true));
    this.el.pacModal.addEventListener('click', (e) => {
      if (e.target === this.el.pacModal) this.el.pacModal.hidden = true;
    });
    this.el.pacForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handlePacSubmit();
    });

    // Modale Versamento PAC
    this.el.btnCloseContrib.addEventListener('click', () => (this.el.contribModal.hidden = true));
    this.el.btnCancelContrib.addEventListener('click', () => (this.el.contribModal.hidden = true));
    this.el.contribModal.addEventListener('click', (e) => {
      if (e.target === this.el.contribModal) this.el.contribModal.hidden = true;
    });
    this.el.contribForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleContribSubmit();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      this.el.entryModal.hidden = true;
      this.el.catModal.hidden = true;
      this.el.subModal.hidden = true;
      this.el.pacModal.hidden = true;
      this.el.contribModal.hidden = true;
    });
  }

  setSubtab(subtab) {
    this.activeSubtab = subtab;
    if (this.el.subtabs) {
      this.el.subtabs.querySelectorAll('[data-kakebo-subtab]').forEach((btn) => {
        btn.classList.toggle('subtab-btn--active', btn.dataset.kakeboSubtab === subtab);
      });
    }
    document.querySelectorAll('[data-kakebo-section]').forEach((sec) => {
      sec.hidden = sec.dataset.kakeboSection !== subtab;
    });
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render({ yearMonth, summary, monthlyTrend, categories, entries, subscriptions, savingsGoals }) {
    this.cachedCategories = categories;
    this.el.monthTitle.textContent = this.formatMonthLabel(yearMonth);

    // 1. 4 KPI Kakebo
    this.el.kpiGrid.innerHTML = `
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Entrate</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--income">${summary.formattedIncome}</span>
        <span class="kakebo-kpi-sub">${summary.incomeBreakdown.length} fonti</span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Spese</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--expense">${summary.formattedExpenses}</span>
        <span class="kakebo-kpi-sub">4 pilastri</span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Risparmio</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--saving">${summary.formattedRealSavings}</span>
        <span class="kakebo-kpi-sub">Tasso <strong>${summary.savingsRatePercent}%</strong></span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Versato PAC</span>
        <span class="kakebo-kpi-val">${summary.formattedPacSaved}</span>
        <span class="kakebo-kpi-sub">Libero ${summary.formattedNetFree}</span>
      </div>
    `;

    // 2. Grafico Andamento 6 Mesi (SVG minimalista)
    this.el.trendChart.innerHTML = ChartRenderer.renderKakeboTrendSVG(monthlyTrend);

    // 3. 4 Pilastri Kakebo
    this.el.pillarList.innerHTML = summary.pillars
      .map(
        (p) => `
        <div class="pillar-row" data-pillar="${p.pillar}">
          <div class="pillar-row-top tabular">
            <span class="pillar-name">
              <span class="pillar-dot" aria-hidden="true"></span>
              ${this.escapeHtml(p.label)}
            </span>
            <span>${p.formattedAmount} · <strong>${p.sharePercent}%</strong></span>
          </div>
          <div class="progress-track">
            <div class="pillar-bar-fill" style="width: ${p.sharePercent}%"></div>
          </div>
        </div>
      `
      )
      .join('');

    // 4. Origine delle Entrate (separate dalle spese!)
    this.el.incomeBreakdown.innerHTML =
      summary.incomeBreakdown.length > 0
        ? summary.incomeBreakdown
            .map(
              (inc) => `
            <div class="income-source-row tabular">
              <span>${this.escapeHtml(inc.name)}</span>
              <span><strong class="kakebo-kpi-val--income">${inc.formattedAmount}</strong> · ${inc.sharePercent}%</span>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Nessuna entrata registrata in questo mese.</p>';

    // 5. Budget Cap personalizzati per Categoria di Spesa
    this.el.budgetList.innerHTML =
      summary.categoryBudgets.length > 0
        ? summary.categoryBudgets
            .map((b) => {
              const capMeta =
                b.budgetCents > 0
                  ? b.remainingCents >= 0
                    ? `Restano ${b.formattedRemaining}`
                    : `Sforato di ${b.formattedRemaining}`
                  : 'Senza tetto';

              return `
                <div class="budget-card" data-status="${b.status}">
                  <div class="budget-card-top">
                    <div>
                      <span class="budget-name">${this.escapeHtml(b.name)}</span>
                      <span class="budget-pillar">${this.escapeHtml(b.pillarLabel)}</span>
                    </div>
                    <div class="budget-actions">
                      <button type="button" class="btn btn-ghost btn-compact" data-edit-cat="${b.id}" title="Modifica limite">Modifica</button>
                      <button type="button" class="btn btn-ghost btn-compact" data-delete-cat="${b.id}" aria-label="Elimina categoria">✕</button>
                    </div>
                  </div>
                  <div class="budget-nums tabular">
                    <span><strong>${b.formattedSpent}</strong> ${b.budgetCents > 0 ? `/ ${b.formattedBudget}` : ''}</span>
                    <span class="budget-status-text budget-status-text--${b.status}">${capMeta}${b.budgetCents > 0 ? ` · ${b.rawPercent}%` : ''}</span>
                  </div>
                  ${
                    b.budgetCents > 0
                      ? `<div class="progress-track"><div class="budget-bar-fill budget-bar-fill--${b.status}" style="width: ${b.barPercent}%"></div></div>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')
        : '<p class="empty-hint">Crea categorie di spesa con un tetto mensile (es. Spettacoli max 80 €).</p>';

    // 6. Categorie di Entrata personalizzabili
    const incomeCats = categories.filter((c) => c.kind === CATEGORY_KINDS.INCOME);
    this.el.incomeCatList.innerHTML =
      incomeCats.length > 0
        ? incomeCats
            .map(
              (c) => `
            <div class="income-cat-chip">
              <span>${this.escapeHtml(c.name)}</span>
              <div class="product-item-actions">
                <button type="button" class="btn btn-ghost btn-compact" data-edit-cat="${c.id}" aria-label="Modifica">✎</button>
                <button type="button" class="btn btn-ghost btn-compact" data-delete-cat="${c.id}" aria-label="Elimina">✕</button>
              </div>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Aggiungi le tue categorie di entrata (es. Stipendio, Freelance).</p>';

    // 7. Lista Movimenti filtrata
    const filtered =
      this.activeFilter === 'all'
        ? entries
        : entries.filter((e) => e.type === this.activeFilter);
    this.el.entryCount.textContent = `${filtered.length} voci`;

    this.el.entryList.innerHTML =
      filtered.length > 0
        ? filtered
            .map(
              (entry) => `
            <div class="entry-item">
              <div class="entry-item-main">
                <span class="entry-item-title">${this.escapeHtml(entry.title)}</span>
                <span class="entry-item-meta tabular">
                  ${entry.entryDate} · ${this.escapeHtml(entry.fullCategoryLabel)}${entry.notes ? ` · ${this.escapeHtml(entry.notes)}` : ''}
                </span>
              </div>
              <div class="entry-item-right">
                <span class="entry-amount entry-amount--${entry.type} tabular">${entry.formattedAmount}</span>
                <button type="button" class="btn btn-ghost btn-compact" data-delete-entry="${entry.id}" aria-label="Elimina movimento">✕</button>
              </div>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Nessun movimento registrato in questo mese.</p>';

    // 8. Piano di Accumulo (PAC)
    this.el.pacList.innerHTML =
      savingsGoals.length > 0
        ? savingsGoals
            .map(
              (goal) => `
            <div class="pac-card">
              <div class="pac-card-top">
                <span class="pac-name">${this.escapeHtml(goal.name)}</span>
                <span class="pac-eta tabular">${goal.etaLabel}</span>
              </div>
              <div class="pac-amounts tabular">
                <span><strong>${goal.formattedCurrent}</strong> / ${goal.formattedTarget}</span>
                <span><strong>${goal.progressPercent}%</strong></span>
              </div>
              <div class="progress-track">
                <div class="pac-bar-fill" style="width: ${goal.progressPercent}%"></div>
              </div>
              <div class="pac-card-footer">
                <span class="template-desc tabular">Rata: ${goal.formattedMonthly}/mese</span>
                <div class="product-item-actions">
                  <button
                    type="button"
                    class="btn btn-compact"
                    data-contribute-goal="${goal.id}"
                    data-goal-name="${this.escapeHtml(goal.name)}"
                    data-suggested-cents="${goal.monthlyContributionCents}"
                  >+ Versa</button>
                  <button type="button" class="btn btn-ghost btn-compact" data-delete-goal="${goal.id}" aria-label="Elimina obiettivo">✕</button>
                </div>
              </div>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Crea il tuo primo obiettivo PAC (es. Fondo Emergenza o ETF mensile).</p>';

    // 9. Abbonamenti
    this.el.subsBanner.innerHTML = `
      <span>${summary.activeSubscriptionsCount} abbonamenti attivi</span>
      <span class="tabular"><strong>${summary.formattedSubsMonthly}/mese</strong> · ${summary.formattedSubsYearly}/anno</span>
    `;

    this.el.subsList.innerHTML =
      subscriptions.length > 0
        ? subscriptions
            .map(
              (sub) => `
            <div class="sub-item ${sub.isActive ? '' : 'sub-item--paused'}">
              <div class="sub-item-main">
                <span class="entry-item-title">${this.escapeHtml(sub.name)}</span>
                <span class="entry-item-meta tabular">
                  ${FinanceEntry.formatCurrency(sub.amountCents)} (${sub.cycleLabel}) · giorno ${sub.billingDay}
                </span>
              </div>
              <div class="sub-item-actions">
                <button type="button" class="btn btn-compact" data-log-sub="${sub.id}" title="Registra nel mese">+ Mese</button>
                <button type="button" class="btn btn-ghost btn-compact" data-toggle-sub="${sub.id}" title="Attiva / Pausa">${sub.isActive ? '⏸' : '▶'}</button>
                <button type="button" class="btn btn-ghost btn-compact" data-delete-sub="${sub.id}" aria-label="Elimina abbonamento">✕</button>
              </div>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Nessun abbonamento salvato.</p>';
  }

  // ===========================================================================
  // MODALI
  // ===========================================================================

  openEntryModal(defaultDate = new Date().toISOString().slice(0, 10), categories = this.cachedCategories) {
    this.cachedCategories = categories;
    this.el.entryForm.reset();
    this.el.entryDate.value = defaultDate;
    this.el.entryType.value = FINANCE_TYPES.EXPENSE;
    this.el.entryError.hidden = true;
    this.syncEntryModalCategories();
    this.el.entryModal.hidden = false;
    setTimeout(() => this.el.entryTitle.focus(), 40);
  }

  /**
   * Aggiorna il selettore Categoria in base al Tipo movimento:
   * - Entrata -> mostra SOLO categorie Entrata (Stipendio, Freelance, ...), NASCONDE il pilastro spese!
   * - Spesa   -> mostra categorie Spesa con relativo tetto + pilastro Kakebo.
   * - PAC     -> nasconde entrambi (è un versamento accumulo).
   */
  syncEntryModalCategories() {
    const type = this.el.entryType.value;

    if (type === FINANCE_TYPES.SAVING) {
      this.el.entryCategoryWrap.hidden = true;
      this.el.entryPillarWrap.hidden = true;
      return;
    }

    const isIncome = type === FINANCE_TYPES.INCOME;
    this.el.entryCategoryWrap.hidden = false;
    this.el.entryPillarWrap.hidden = isIncome;
    this.el.entryCategoryLabel.textContent = isIncome ? 'Categoria Entrata' : 'Categoria Spesa';

    const list = this.cachedCategories.filter(
      (c) => c.kind === (isIncome ? CATEGORY_KINDS.INCOME : CATEGORY_KINDS.EXPENSE)
    );

    const options = list.map((c) => {
      const cap = c.hasBudgetCap ? ` (max ${c.formattedBudget})` : '';
      return `<option value="${this.escapeHtml(c.name)}">${this.escapeHtml(c.name)}${cap}</option>`;
    });

    if (options.length === 0) {
      options.push(
        `<option value="${isIncome ? 'Stipendio' : 'Altro'}">${isIncome ? 'Stipendio' : 'Altro'}</option>`
      );
    }

    this.el.entryCategory.innerHTML = options.join('');

    if (!isIncome && list.length > 0) {
      this.el.entryPillar.value = list[0].kakeboPillar;
    }
  }

  handleEntrySubmit() {
    try {
      const type = this.el.entryType.value;
      const amountCents = FinanceEntry.eurosToCents(this.el.entryAmount.value);
      const categoryName =
        type === FINANCE_TYPES.SAVING ? 'Accumulo / PAC' : this.el.entryCategory.value;

      const entry = new FinanceEntry({
        entryDate: this.el.entryDate.value,
        type,
        kakeboPillar: this.el.entryPillar.value,
        categoryName,
        title: this.el.entryTitle.value,
        amountCents,
        notes: this.el.entryNotes.value,
      });

      this.handlers.onAddEntry(entry);
      this.el.entryModal.hidden = true;
    } catch (error) {
      this.el.entryError.textContent = error.message;
      this.el.entryError.hidden = false;
    }
  }

  openCategoryModal(existingCategory = null) {
    this.el.catForm.reset();
    this.el.catError.hidden = true;

    if (existingCategory) {
      this.el.catModalTitle.textContent = 'Modifica Categoria';
      this.el.catId.value = existingCategory.id;
      this.el.catKind.value = existingCategory.kind;
      this.el.catName.value = existingCategory.name;
      this.el.catPillar.value = existingCategory.kakeboPillar;
      this.el.catBudget.value =
        existingCategory.monthlyBudgetCents > 0
          ? (existingCategory.monthlyBudgetCents / 100).toFixed(2)
          : '';
    } else {
      this.el.catModalTitle.textContent = 'Nuova Categoria & Budget';
      this.el.catId.value = '';
      this.el.catKind.value = CATEGORY_KINDS.EXPENSE;
      this.el.catPillar.value = 'optional';
      this.el.catBudget.value = '';
    }

    this.el.catExpenseFields.hidden = this.el.catKind.value !== CATEGORY_KINDS.EXPENSE;
    this.el.catModal.hidden = false;
    setTimeout(() => this.el.catName.focus(), 40);
  }

  handleCategorySubmit() {
    try {
      const kind = this.el.catKind.value;
      const rawBudget = this.el.catBudget.value.trim();
      const budgetCents =
        kind === CATEGORY_KINDS.EXPENSE && rawBudget
          ? FinanceEntry.eurosToCents(rawBudget)
          : 0;

      const category = new FinanceCategory({
        id: this.el.catId.value || null,
        kind,
        name: this.el.catName.value,
        kakeboPillar: this.el.catPillar.value,
        monthlyBudgetCents: budgetCents,
      });

      this.handlers.onSaveCategory(category);
      this.el.catModal.hidden = true;
    } catch (error) {
      this.el.catError.textContent = error.message;
      this.el.catError.hidden = false;
    }
  }

  openSubModal() {
    this.el.subForm.reset();
    this.el.subDay.value = '1';
    this.el.subError.hidden = true;
    this.el.subModal.hidden = false;
    setTimeout(() => this.el.subName.focus(), 40);
  }

  handleSubSubmit() {
    try {
      const sub = new Subscription({
        name: this.el.subName.value,
        amountCents: FinanceEntry.eurosToCents(this.el.subAmount.value),
        billingCycle: this.el.subCycle.value,
        kakeboPillar: this.el.subPillar.value,
        billingDay: Number(this.el.subDay.value),
      });
      this.handlers.onAddSubscription(sub);
      this.el.subModal.hidden = true;
    } catch (error) {
      this.el.subError.textContent = error.message;
      this.el.subError.hidden = false;
    }
  }

  openPacModal() {
    this.el.pacForm.reset();
    this.el.pacCurrent.value = '0';
    this.el.pacMonthly.value = '200';
    this.el.pacError.hidden = true;
    this.el.pacModal.hidden = false;
    setTimeout(() => this.el.pacName.focus(), 40);
  }

  handlePacSubmit() {
    try {
      const goal = new SavingsGoal({
        name: this.el.pacName.value,
        targetCents: FinanceEntry.eurosToCents(this.el.pacTarget.value),
        currentCents: FinanceEntry.eurosToCents(this.el.pacCurrent.value || 0),
        monthlyContributionCents: FinanceEntry.eurosToCents(this.el.pacMonthly.value || 0),
      });
      this.handlers.onAddSavingsGoal(goal);
      this.el.pacModal.hidden = true;
    } catch (error) {
      this.el.pacError.textContent = error.message;
      this.el.pacError.hidden = false;
    }
  }

  openContribModal(goalId, goalName, suggestedCents) {
    this.activeContributeGoalId = goalId;
    this.el.contribTitle.textContent = `Versa su "${goalName}"`;
    this.el.contribAmount.value = suggestedCents > 0 ? (suggestedCents / 100).toFixed(2) : '';
    this.el.contribLogEntry.checked = true;
    this.el.contribError.hidden = true;
    this.el.contribModal.hidden = false;
    setTimeout(() => this.el.contribAmount.focus(), 40);
  }

  handleContribSubmit() {
    try {
      const amountCents = FinanceEntry.eurosToCents(this.el.contribAmount.value);
      if (!Number.isFinite(amountCents) || amountCents <= 0) {
        throw new Error('Inserisci un importo valido maggiore di 0 €.');
      }
      this.handlers.onContributeToGoal(
        this.activeContributeGoalId,
        amountCents,
        this.el.contribLogEntry.checked
      );
      this.el.contribModal.hidden = true;
    } catch (error) {
      this.el.contribError.textContent = error.message;
      this.el.contribError.hidden = false;
    }
  }

  formatMonthLabel(yearMonth) {
    const [year, month] = yearMonth.split('-').map(Number);
    return new Intl.DateTimeFormat('it-IT', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(year, month - 1, 1));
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
