/**
 * KakeboSummary.js
 * -----------------------------------------------------------------------------
 * Modello OOP puro di analisi mensile del metodo Kakebo + Piano di Accumulo.
 * Calcola: Entrate, Spese, Risparmio reale (e % tasso di risparmio), Versamenti
 * al PAC, Saldo libero, distribuzione sui 4 pilastri Kakebo e peso degli abbonamenti.
 */

import {
  FinanceEntry,
  FINANCE_TYPES,
  EXPENSE_PILLARS,
  KAKEBO_LABELS,
} from './FinanceEntry.js';

export class KakeboSummary {
  /**
   * @param {Object} params
   * @param {string} params.yearMonth - Es. "2026-12"
   * @param {FinanceEntry[]} [params.entries=[]]
   * @param {import('./Subscription.js').Subscription[]} [params.subscriptions=[]]
   * @param {import('./SavingsGoal.js').SavingsGoal[]} [params.savingsGoals=[]]
   */
  constructor({ yearMonth, entries = [], subscriptions = [], savingsGoals = [] }) {
    this.yearMonth = yearMonth;
    this.entries = Array.isArray(entries) ? entries : [];
    this.subscriptions = Array.isArray(subscriptions) ? subscriptions : [];
    this.savingsGoals = Array.isArray(savingsGoals) ? savingsGoals : [];

    this.totalIncomeCents = this.entries
      .filter((e) => e.type === FINANCE_TYPES.INCOME)
      .reduce((sum, e) => sum + e.amountCents, 0);

    this.totalExpensesCents = this.entries
      .filter((e) => e.type === FINANCE_TYPES.EXPENSE)
      .reduce((sum, e) => sum + e.amountCents, 0);

    this.totalPacSavedCents = this.entries
      .filter((e) => e.type === FINANCE_TYPES.SAVING)
      .reduce((sum, e) => sum + e.amountCents, 0);

    // Risparmio reale del mese = tutto ciò che è entrato e NON è stato speso
    this.realSavingsCents = this.totalIncomeCents - this.totalExpensesCents;

    // Liquido rimasto libero dopo spese e versamenti espliciti al PAC
    this.netFreeCents = this.totalIncomeCents - this.totalExpensesCents - this.totalPacSavedCents;

    // Tasso di risparmio % (es. metti da parte 600€ su 2000€ = 30%)
    this.savingsRatePercent =
      this.totalIncomeCents <= 0
        ? 0
        : Math.round((this.realSavingsCents / this.totalIncomeCents) * 100);

    // Breakdown sui 4 pilastri classici del Kakebo
    this.pillars = EXPENSE_PILLARS.map((pillar) => {
      const amountCents = this.entries
        .filter((e) => e.type === FINANCE_TYPES.EXPENSE && e.kakeboPillar === pillar)
        .reduce((sum, e) => sum + e.amountCents, 0);

      const sharePercent =
        this.totalExpensesCents === 0
          ? 0
          : Math.round((amountCents / this.totalExpensesCents) * 100);

      return {
        pillar,
        label: KAKEBO_LABELS[pillar],
        amountCents,
        formattedAmount: FinanceEntry.formatCurrency(amountCents),
        sharePercent,
      };
    });

    // Impatto totale abbonamenti attivi (mensile e annuale)
    const activeSubs = this.subscriptions.filter((s) => s.isActive);
    this.activeSubscriptionsCount = activeSubs.length;
    this.subscriptionsMonthlyCents = activeSubs.reduce((s, sub) => s + sub.monthlyEquivalentCents, 0);
    this.subscriptionsYearlyCents = activeSubs.reduce((s, sub) => s + sub.yearlyEquivalentCents, 0);

    // Patrimonio accumulato nei PAC
    this.totalPacAccumulatedCents = this.savingsGoals.reduce((s, g) => s + g.currentCents, 0);
    this.totalPacTargetCents = this.savingsGoals.reduce((s, g) => s + g.targetCents, 0);
    this.totalPacMonthlyPlanCents = this.savingsGoals.reduce(
      (s, g) => s + g.monthlyContributionCents,
      0
    );
  }

  get formattedIncome() {
    return FinanceEntry.formatCurrency(this.totalIncomeCents);
  }

  get formattedExpenses() {
    return FinanceEntry.formatCurrency(this.totalExpensesCents);
  }

  get formattedRealSavings() {
    return FinanceEntry.formatCurrency(this.realSavingsCents);
  }

  get formattedPacSaved() {
    return FinanceEntry.formatCurrency(this.totalPacSavedCents);
  }

  get formattedNetFree() {
    return FinanceEntry.formatCurrency(this.netFreeCents);
  }

  get formattedSubsMonthly() {
    return FinanceEntry.formatCurrency(this.subscriptionsMonthlyCents);
  }

  get formattedSubsYearly() {
    return FinanceEntry.formatCurrency(this.subscriptionsYearlyCents);
  }
}
