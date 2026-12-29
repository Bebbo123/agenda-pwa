/**
 * KakeboUI.js
 * -----------------------------------------------------------------------------
 * Interfaccia OOP dedicata esclusivamente al modulo KAKEBO & PIANO DI ACCUMULO:
 * - KPI mensili (Entrate, Spese, Risparmiato + %, Saldo libero)
 * - Distribuzione sui 4 pilastri Kakebo
 * - Lista movimenti filtrabile + Modale Nuovo Movimento
 * - Piano di Accumulo (PAC) + Modale Nuovo Obiettivo + Modale Versamento rapido
 * - Abbonamenti ricorrenti + 1-tap "Registra nel mese" + Modale Nuovo Abbonamento
 */

import { FinanceEntry, FINANCE_TYPES } from '../models/FinanceEntry.js';
import { Subscription } from '../models/Subscription.js';
import { SavingsGoal } from '../models/SavingsGoal.js';

export class KakeboUI {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeFilter = 'all'; // 'all' | 'income' | 'expense' | 'saving'
    this.activeContributeGoalId = null;

    this.el = {
      monthTitle: document.getElementById('kakebo-month-title'),
      btnPrevMonth: document.getElementById('btn-kakebo-prev'),
      btnCurrMonth: document.getElementById('btn-kakebo-curr'),
      btnNextMonth: document.getElementById('btn-kakebo-next'),
      btnNewEntry: document.getElementById('btn-kakebo-new-entry'),

      kpiGrid: document.getElementById('kakebo-kpi-grid'),
      pillarList: document.getElementById('kakebo-pillar-list'),
      filterChips: document.getElementById('kakebo-filter-chips'),
      entryList: document.getElementById('kakebo-entry-list'),
      entryCount: document.getElementById('kakebo-entry-count'),

      pacList: document.getElementById('kakebo-pac-list'),
      btnNewPac: document.getElementById('btn-kakebo-new-pac'),

      subsBanner: document.getElementById('kakebo-subs-banner'),
      subsList: document.getElementById('kakebo-subs-list'),
      btnNewSub: document.getElementById('btn-kakebo-new-sub'),

      // Modale Movimento
      entryModal: document.getElementById('finance-entry-modal'),
      entryForm: document.getElementById('finance-entry-form'),
      entryType: document.getElementById('fin-type'),
      entryPillarWrap: document.getElementById('fin-pillar-wrap'),
      entryPillar: document.getElementById('fin-pillar'),
      entryTitle: document.getElementById('fin-title'),
      entryAmount: document.getElementById('fin-amount'),
      entryDate: document.getElementById('fin-date'),
      entryNotes: document.getElementById('fin-notes'),
      entryError: document.getElementById('fin-entry-error'),
      btnCloseEntry: document.getElementById('btn-close-fin-entry'),
      btnCancelEntry: document.getElementById('btn-cancel-fin-entry'),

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
    this.el.btnNewPac.addEventListener('click', () => this.openPacModal());
    this.el.btnNewSub.addEventListener('click', () => this.openSubModal());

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

    // Azioni lista movimenti
    this.el.entryList.addEventListener('click', (event) => {
      const del = event.target.closest('[data-delete-entry]');
      if (del) this.handlers.onDeleteEntry(del.dataset.deleteEntry);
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

    // Modale Movimento
    this.el.entryType.addEventListener('change', () => {
      this.el.entryPillarWrap.hidden = this.el.entryType.value !== FINANCE_TYPES.EXPENSE;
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
      this.el.subModal.hidden = true;
      this.el.pacModal.hidden = true;
      this.el.contribModal.hidden = true;
    });
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render({ yearMonth, summary, entries, subscriptions, savingsGoals }) {
    this.el.monthTitle.textContent = this.formatMonthLabel(yearMonth);

    // 1. 4 KPI Kakebo
    this.el.kpiGrid.innerHTML = `
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Entrate</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--income">${summary.formattedIncome}</span>
        <span class="kakebo-kpi-sub">Totale mese</span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Spese</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--expense">${summary.formattedExpenses}</span>
        <span class="kakebo-kpi-sub">4 pilastri Kakebo</span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Risparmio</span>
        <span class="kakebo-kpi-val kakebo-kpi-val--saving">${summary.formattedRealSavings}</span>
        <span class="kakebo-kpi-sub">Tasso: <strong>${summary.savingsRatePercent}%</strong></span>
      </div>
      <div class="kakebo-kpi">
        <span class="kakebo-kpi-label">Versato PAC</span>
        <span class="kakebo-kpi-val">${summary.formattedPacSaved}</span>
        <span class="kakebo-kpi-sub">Libero: ${summary.formattedNetFree}</span>
      </div>
    `;

    // 2. 4 Pilastri Kakebo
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

    // 3. Lista Movimenti filtrata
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
                  ${entry.entryDate} · ${this.escapeHtml(entry.pillarLabel)}${entry.notes ? ` · ${this.escapeHtml(entry.notes)}` : ''}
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

    // 4. Piano di Accumulo (PAC)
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

    // 5. Abbonamenti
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
                <button type="button" class="btn btn-compact" data-log-sub="${sub.id}" title="Registra spesa nel mese">+ Mese</button>
                <button type="button" class="btn btn-ghost btn-compact" data-toggle-sub="${sub.id}" title="Attiva / Pausa">${sub.isActive ? '⏸' : '▶'}</button>
                <button type="button" class="btn btn-ghost btn-compact" data-delete-sub="${sub.id}" aria-label="Elimina abbonamento">✕</button>
              </div>
            </div>
          `
            )
            .join('')
        : '<p class="empty-hint">Nessun abbonamento salvato. Aggiungi le tue spese fisse per calcolarne il peso annuo.</p>';
  }

  // ===========================================================================
  // APERTURA & INVIO MODALI
  // ===========================================================================

  openEntryModal(defaultDate = new Date().toISOString().slice(0, 10)) {
    this.el.entryForm.reset();
    this.el.entryDate.value = defaultDate;
    this.el.entryType.value = FINANCE_TYPES.EXPENSE;
    this.el.entryPillarWrap.hidden = false;
    this.el.entryError.hidden = true;
    this.el.entryModal.hidden = false;
    setTimeout(() => this.el.entryTitle.focus(), 40);
  }

  handleEntrySubmit() {
    try {
      const amountCents = FinanceEntry.eurosToCents(this.el.entryAmount.value);
      const entry = new FinanceEntry({
        entryDate: this.el.entryDate.value,
        type: this.el.entryType.value,
        kakeboPillar: this.el.entryPillar.value,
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
