/**
 * KakeboController.js
 * -----------------------------------------------------------------------------
 * Controller OOP dedicato al modulo FINANZE (Kakebo + Abbonamenti + PAC).
 * Coordina `FinanceCloudService`, i modelli (`FinanceEntry`, `Subscription`,
 * `SavingsGoal`, `KakeboSummary`) e `KakeboUI`.
 */

import { DayAgenda } from '../models/DayAgenda.js';
import { FinanceEntry, FINANCE_TYPES, KAKEBO_PILLARS } from '../models/FinanceEntry.js';
import { Subscription, BILLING_CYCLES } from '../models/Subscription.js';
import { SavingsGoal } from '../models/SavingsGoal.js';
import { KakeboSummary } from '../models/KakeboSummary.js';
import { FinanceCloudService } from '../services/FinanceCloudService.js';
import { KakeboUI } from '../ui/KakeboUI.js';

export class KakeboController {
  constructor(bridge) {
    this.bridge = bridge;
    this.cloud = new FinanceCloudService();

    this.currentUser = null;
    this.unsubscribeRealtime = null;
    this.realtimeTimer = null;

    this.currentYearMonth = DayAgenda.getTodayISO().slice(0, 7); // "YYYY-MM"
    this.entriesByMonth = new Map();
    this.subscriptions = [];
    this.savingsGoals = [];

    this.ui = new KakeboUI({
      onShiftMonth: (delta) => this.shiftMonth(delta),
      onSelectCurrentMonth: () => this.selectMonth(DayAgenda.getTodayISO().slice(0, 7)),
      onAddEntry: (entry) => this.addEntry(entry),
      onDeleteEntry: (id) => this.deleteEntry(id),
      onAddSubscription: (sub) => this.addSubscription(sub),
      onToggleSubscription: (id) => this.toggleSubscription(id),
      onLogSubscriptionToMonth: (id) => this.logSubscriptionToMonth(id),
      onDeleteSubscription: (id) => this.deleteSubscription(id),
      onAddSavingsGoal: (goal) => this.addSavingsGoal(goal),
      onContributeToGoal: (goalId, amountCents, alsoLogEntry) =>
        this.contributeToGoal(goalId, amountCents, alsoLogEntry),
      onDeleteSavingsGoal: (id) => this.deleteSavingsGoal(id),
      onRefreshUI: () => this.render(),
    });

    this.seedDemoData();
  }

  seedDemoData() {
    const ym = this.currentYearMonth;
    if (this.entriesByMonth.has(ym)) return;

    const demoEntries = [
      new FinanceEntry({
        entryDate: `${ym}-01`,
        type: FINANCE_TYPES.INCOME,
        title: 'Stipendio / Entrata mensile',
        amountCents: 210000,
      }),
      new FinanceEntry({
        entryDate: `${ym}-03`,
        type: FINANCE_TYPES.EXPENSE,
        kakeboPillar: KAKEBO_PILLARS.SURVIVAL,
        title: 'Spesa settimanale supermercato',
        amountCents: 9540,
      }),
      new FinanceEntry({
        entryDate: `${ym}-05`,
        type: FINANCE_TYPES.EXPENSE,
        kakeboPillar: KAKEBO_PILLARS.OPTIONAL,
        title: 'Cena fuori con amici',
        amountCents: 4200,
      }),
      new FinanceEntry({
        entryDate: `${ym}-06`,
        type: FINANCE_TYPES.SAVING,
        title: 'Rata mensile ETF PAC',
        amountCents: 30000,
      }),
    ];

    this.entriesByMonth.set(ym, demoEntries);

    this.subscriptions = [
      new Subscription({
        name: 'Palestra',
        amountCents: 4990,
        billingCycle: BILLING_CYCLES.MONTHLY,
        kakeboPillar: KAKEBO_PILLARS.CULTURE,
        billingDay: 1,
      }),
      new Subscription({
        name: 'Spotify / Streaming',
        amountCents: 1199,
        billingCycle: BILLING_CYCLES.MONTHLY,
        kakeboPillar: KAKEBO_PILLARS.OPTIONAL,
        billingDay: 10,
      }),
      new Subscription({
        name: 'iCloud+ 200GB',
        amountCents: 299,
        billingCycle: BILLING_CYCLES.MONTHLY,
        kakeboPillar: KAKEBO_PILLARS.SURVIVAL,
        billingDay: 15,
      }),
    ];

    this.savingsGoals = [
      new SavingsGoal({
        name: 'Fondo Emergenza',
        targetCents: 600000,
        currentCents: 240000,
        monthlyContributionCents: 30000,
      }),
      new SavingsGoal({
        name: 'PAC ETF Lungo Termine',
        targetCents: 1500000,
        currentCents: 360000,
        monthlyContributionCents: 30000,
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
      this.entriesByMonth.clear();

      if (user) {
        this.startRealtime(user.id);
        await this.syncAll();
      } else {
        this.subscriptions = [];
        this.savingsGoals = [];
        this.seedDemoData();
        this.render();
      }
    }
  }

  async syncAll() {
    if (!this.currentUser || !this.bridge.isOnline()) {
      this.render();
      return;
    }

    try {
      const [entries, subscriptions, savingsGoals] = await Promise.all([
        this.cloud.loadEntriesForMonth(this.currentYearMonth),
        this.cloud.loadSubscriptions(),
        this.cloud.loadSavingsGoals(),
      ]);

      this.entriesByMonth.set(this.currentYearMonth, entries);
      this.subscriptions = subscriptions;
      this.savingsGoals = savingsGoals;
      this.render();
    } catch (error) {
      console.warn('[KakeboController] Errore sync:', error);
      this.render();
    }
  }

  startRealtime(userId) {
    this.stopRealtime();
    this.unsubscribeRealtime = this.cloud.subscribeToFinanceChanges(userId, () => {
      clearTimeout(this.realtimeTimer);
      this.realtimeTimer = setTimeout(() => {
        if (this.currentUser && this.bridge.isOnline()) {
          this.syncAll();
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
  // NAVIGAZIONE MESI
  // ===========================================================================

  shiftMonth(deltaMonths) {
    const [year, month] = this.currentYearMonth.split('-').map(Number);
    const d = new Date(year, month - 1 + deltaMonths, 1);
    const nextYm = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.selectMonth(nextYm);
  }

  async selectMonth(yearMonth) {
    this.currentYearMonth = yearMonth;
    this.render();
    if (this.currentUser && this.bridge.isOnline()) {
      try {
        const entries = await this.cloud.loadEntriesForMonth(yearMonth);
        this.entriesByMonth.set(yearMonth, entries);
        this.render();
      } catch (error) {
        console.warn('[Kakebo] Errore cambio mese:', error);
      }
    }
  }

  getEntriesForCurrentMonth() {
    if (!this.entriesByMonth.has(this.currentYearMonth)) {
      this.entriesByMonth.set(this.currentYearMonth, []);
    }
    return this.entriesByMonth.get(this.currentYearMonth);
  }

  // ===========================================================================
  // AZIONI MOVIMENTI, ABBONAMENTI & PAC
  // ===========================================================================

  openNewEntryModal() {
    this.ui.openEntryModal(this.bridge.getCurrentDate());
  }

  async addEntry(entry) {
    const ym = entry.entryDate.slice(0, 7);
    if (!this.entriesByMonth.has(ym)) {
      this.entriesByMonth.set(ym, []);
    }
    this.entriesByMonth.get(ym).unshift(entry);
    this.currentYearMonth = ym;
    this.render();
    this.bridge.showToast(`Movimento salvato: ${entry.title}`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveEntry(entry);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async deleteEntry(entryId) {
    const list = this.getEntriesForCurrentMonth();
    this.entriesByMonth.set(
      this.currentYearMonth,
      list.filter((e) => e.id !== entryId)
    );
    this.render();
    this.bridge.showToast('Movimento eliminato');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteEntry(entryId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async addSubscription(sub) {
    this.subscriptions.unshift(sub);
    this.render();
    this.bridge.showToast(`Abbonamento "${sub.name}" aggiunto`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveSubscription(sub);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async toggleSubscription(subId) {
    const sub = this.subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    sub.isActive = !sub.isActive;
    this.render();
    this.bridge.showToast(sub.isActive ? `"${sub.name}" riattivato` : `"${sub.name}" in pausa`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveSubscription(sub);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async logSubscriptionToMonth(subId) {
    const sub = this.subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    const entry = sub.toFinanceEntry(this.currentYearMonth);
    await this.addEntry(entry);
  }

  async deleteSubscription(subId) {
    const sub = this.subscriptions.find((s) => s.id === subId);
    if (!sub) return;
    if (!window.confirm(`Vuoi eliminare l'abbonamento "${sub.name}"?`)) return;

    this.subscriptions = this.subscriptions.filter((s) => s.id !== subId);
    this.render();
    this.bridge.showToast('Abbonamento eliminato');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteSubscription(subId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async addSavingsGoal(goal) {
    this.savingsGoals.unshift(goal);
    this.render();
    this.bridge.showToast(`Obiettivo PAC "${goal.name}" creato!`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveSavingsGoal(goal);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  /**
   * Versa una somma nell'obiettivo PAC e (opzionalmente, di default sì) registra
   * automaticamente il movimento `saving` nel Kakebo del mese corrente!
   */
  async contributeToGoal(goalId, amountCents, alsoLogEntry = true) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal) return;

    goal.addContribution(amountCents);
    this.render();

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveSavingsGoal(goal);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }

    if (alsoLogEntry) {
      const entry = new FinanceEntry({
        entryDate: this.bridge.getCurrentDate(),
        type: FINANCE_TYPES.SAVING,
        title: `Versamento PAC: ${goal.name}`,
        amountCents,
      });
      await this.addEntry(entry);
    } else {
      this.bridge.showToast(`+${FinanceEntry.formatCurrency(amountCents)} su "${goal.name}"`);
    }
  }

  async deleteSavingsGoal(goalId) {
    const goal = this.savingsGoals.find((g) => g.id === goalId);
    if (!goal) return;
    if (!window.confirm(`Vuoi eliminare l'obiettivo "${goal.name}"?`)) return;

    this.savingsGoals = this.savingsGoals.filter((g) => g.id !== goalId);
    this.render();
    this.bridge.showToast('Obiettivo PAC eliminato');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteSavingsGoal(goalId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render() {
    const summary = new KakeboSummary({
      yearMonth: this.currentYearMonth,
      entries: this.getEntriesForCurrentMonth(),
      subscriptions: this.subscriptions,
      savingsGoals: this.savingsGoals,
    });

    this.ui.render({
      yearMonth: this.currentYearMonth,
      summary,
      entries: this.getEntriesForCurrentMonth(),
      subscriptions: this.subscriptions,
      savingsGoals: this.savingsGoals,
    });
  }
}
