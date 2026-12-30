/**
 * KakeboController.js
 * -----------------------------------------------------------------------------
 * Controller OOP dedicato al modulo FINANZE (Kakebo + Categorie & Budget Cap
 * + Grafico Andamento 6 mesi + Abbonamenti + Piano di Accumulo PAC).
 */

import { DayAgenda } from '../models/DayAgenda.js';
import { FinanceEntry, FINANCE_TYPES, KAKEBO_PILLARS } from '../models/FinanceEntry.js';
import {
  FinanceCategory,
  CATEGORY_KINDS,
  buildDefaultFinanceCategories,
} from '../models/FinanceCategory.js';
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
    this.categories = buildDefaultFinanceCategories();
    this.subscriptions = [];
    this.savingsGoals = [];

    this.ui = new KakeboUI({
      onShiftMonth: (delta) => this.shiftMonth(delta),
      onSelectCurrentMonth: () => this.selectMonth(DayAgenda.getTodayISO().slice(0, 7)),
      onAddEntry: (entry) => this.addEntry(entry),
      onDeleteEntry: (id) => this.deleteEntry(id),
      onSaveCategory: (category) => this.saveCategory(category),
      onDeleteCategory: (id) => this.deleteCategory(id),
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

    const prev1 = this.shiftYearMonth(ym, -1);
    const prev2 = this.shiftYearMonth(ym, -2);

    this.entriesByMonth.set(prev2, [
      new FinanceEntry({ entryDate: `${prev2}-01`, type: FINANCE_TYPES.INCOME, categoryName: 'Stipendio', title: 'Stipendio mensile', amountCents: 210000 }),
      new FinanceEntry({ entryDate: `${prev2}-08`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.SURVIVAL, categoryName: 'Casa & Bollette', title: 'Affitto e utenze', amountCents: 72000 }),
      new FinanceEntry({ entryDate: `${prev2}-14`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.SURVIVAL, categoryName: 'Spesa alimentare', title: 'Spesa del mese', amountCents: 31000 }),
      new FinanceEntry({ entryDate: `${prev2}-20`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.OPTIONAL, categoryName: 'Ristoranti & Bar', title: 'Cene fuori', amountCents: 13500 }),
    ]);

    this.entriesByMonth.set(prev1, [
      new FinanceEntry({ entryDate: `${prev1}-01`, type: FINANCE_TYPES.INCOME, categoryName: 'Stipendio', title: 'Stipendio mensile', amountCents: 210000 }),
      new FinanceEntry({ entryDate: `${prev1}-12`, type: FINANCE_TYPES.INCOME, categoryName: 'Freelance / Extra', title: 'Consulenza extra', amountCents: 35000 }),
      new FinanceEntry({ entryDate: `${prev1}-05`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.SURVIVAL, categoryName: 'Casa & Bollette', title: 'Affitto e utenze', amountCents: 72000 }),
      new FinanceEntry({ entryDate: `${prev1}-18`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.SURVIVAL, categoryName: 'Spesa alimentare', title: 'Supermercato', amountCents: 29000 }),
      new FinanceEntry({ entryDate: `${prev1}-22`, type: FINANCE_TYPES.EXPENSE, kakeboPillar: KAKEBO_PILLARS.OPTIONAL, categoryName: 'Spettacoli & Svago', title: 'Concerto + Cinema', amountCents: 6800 }),
    ]);

    this.entriesByMonth.set(ym, [
      new FinanceEntry({
        entryDate: `${ym}-01`,
        type: FINANCE_TYPES.INCOME,
        categoryName: 'Stipendio',
        title: 'Stipendio mensile',
        amountCents: 210000,
      }),
      new FinanceEntry({
        entryDate: `${ym}-03`,
        type: FINANCE_TYPES.EXPENSE,
        kakeboPillar: KAKEBO_PILLARS.SURVIVAL,
        categoryName: 'Spesa alimentare',
        title: 'Spesa settimanale supermercato',
        amountCents: 11540,
      }),
      new FinanceEntry({
        entryDate: `${ym}-05`,
        type: FINANCE_TYPES.EXPENSE,
        kakeboPillar: KAKEBO_PILLARS.OPTIONAL,
        categoryName: 'Spettacoli & Svago',
        title: 'Biglietti teatro',
        amountCents: 5400,
      }),
      new FinanceEntry({
        entryDate: `${ym}-06`,
        type: FINANCE_TYPES.SAVING,
        categoryName: 'Accumulo / PAC',
        title: 'Rata mensile ETF PAC',
        amountCents: 30000,
      }),
    ]);

    this.subscriptions = [
      new Subscription({
        name: 'Palestra',
        amountCents: 4990,
        billingCycle: BILLING_CYCLES.MONTHLY,
        kakeboPillar: KAKEBO_PILLARS.CULTURE,
        billingDay: 1,
      }),
      new Subscription({
        name: 'Spotify',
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
  // CICLO DI VITA UTENTE & SYNC CLOUD (ULTIMI 6 MESI PER IL GRAFICO)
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
        this.categories = buildDefaultFinanceCategories();
        this.subscriptions = [];
        this.savingsGoals = [];
        this.seedDemoData();
        this.render();
      }
    }
  }

  getSixMonthRange(endYearMonth) {
    const startYm = this.shiftYearMonth(endYearMonth, -5);
    const [endY, endM] = endYearMonth.split('-').map(Number);
    const lastDay = String(new Date(endY, endM, 0).getDate()).padStart(2, '0');
    return {
      startDate: `${startYm}-01`,
      endDate: `${endYearMonth}-${lastDay}`,
    };
  }

  async syncAll() {
    if (!this.currentUser || !this.bridge.isOnline()) {
      this.render();
      return;
    }

    try {
      const { startDate, endDate } = this.getSixMonthRange(this.currentYearMonth);
      const [entriesByMonth, subscriptions, savingsGoals, loadedCategories] = await Promise.all([
        this.cloud.loadEntriesForRange(startDate, endDate),
        this.cloud.loadSubscriptions(),
        this.cloud.loadSavingsGoals(),
        this.cloud.loadCategories(),
      ]);

      // Aggiorna la finestra dei 6 mesi in memoria
      for (let i = 0; i < 6; i++) {
        const ym = this.shiftYearMonth(this.currentYearMonth, -i);
        this.entriesByMonth.set(ym, entriesByMonth.get(ym) ?? []);
      }

      this.subscriptions = subscriptions;
      this.savingsGoals = savingsGoals;

      // Se la tabella categorie esiste ma è vuota, usiamo i default (salvandoli alla prima modifica)
      if (Array.isArray(loadedCategories) && loadedCategories.length > 0) {
        this.categories = loadedCategories;
      } else if (this.categories.length === 0) {
        this.categories = buildDefaultFinanceCategories();
      }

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

  shiftYearMonth(yearMonth, deltaMonths) {
    const [year, month] = yearMonth.split('-').map(Number);
    const d = new Date(year, month - 1 + deltaMonths, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  shiftMonth(deltaMonths) {
    this.selectMonth(this.shiftYearMonth(this.currentYearMonth, deltaMonths));
  }

  async selectMonth(yearMonth) {
    this.currentYearMonth = yearMonth;
    this.render();
    if (this.currentUser && this.bridge.isOnline()) {
      await this.syncAll();
    }
  }

  getEntriesForCurrentMonth() {
    if (!this.entriesByMonth.has(this.currentYearMonth)) {
      this.entriesByMonth.set(this.currentYearMonth, []);
    }
    return this.entriesByMonth.get(this.currentYearMonth);
  }

  // ===========================================================================
  // AZIONI MOVIMENTI, CATEGORIE & BUDGET, ABBONAMENTI & PAC
  // ===========================================================================

  openNewEntryModal() {
    this.ui.openEntryModal(this.bridge.getCurrentDate(), this.categories);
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

  async saveCategory(category) {
    const idx = this.categories.findIndex((c) => c.id === category.id);
    if (idx !== -1) {
      this.categories[idx] = category;
      this.bridge.showToast(`Categoria "${category.name}" aggiornata`);
    } else {
      this.categories.push(category);
      this.bridge.showToast(`Categoria "${category.name}" creata`);
    }
    this.render();

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveCategory(category);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  async deleteCategory(categoryId) {
    const target = this.categories.find((c) => c.id === categoryId);
    if (!target) return;
    if (!window.confirm(`Vuoi eliminare la categoria "${target.name}"?`)) return;

    this.categories = this.categories.filter((c) => c.id !== categoryId);
    this.render();
    this.bridge.showToast(`Categoria "${target.name}" rimossa`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deleteCategory(categoryId);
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
    this.bridge.showToast(`Obiettivo PAC "${goal.name}" creato`);

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.saveSavingsGoal(goal);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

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
        categoryName: 'Accumulo / PAC',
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
      categories: this.categories,
    });

    const monthlyTrend = KakeboSummary.buildMonthlyTrend(
      this.entriesByMonth,
      this.currentYearMonth,
      6
    );

    this.ui.render({
      yearMonth: this.currentYearMonth,
      summary,
      monthlyTrend,
      categories: this.categories,
      entries: this.getEntriesForCurrentMonth(),
      subscriptions: this.subscriptions,
      savingsGoals: this.savingsGoals,
    });
  }
}
