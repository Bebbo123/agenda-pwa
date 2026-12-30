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
  constructor({
    yearMonth,
    entries = [],
    subscriptions = [],
    savingsGoals = [],
    categories = [],
  }) {
    this.yearMonth = yearMonth;
    this.entries = Array.isArray(entries) ? entries : [];
    this.subscriptions = Array.isArray(subscriptions) ? subscriptions : [];
    this.savingsGoals = Array.isArray(savingsGoals) ? savingsGoals : [];
    this.categories = Array.isArray(categories) ? categories : [];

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

    // Breakdown delle Entrate per categoria (Stipendio, Freelance, ecc. — mai mescolate alle spese!)
    const incomeMap = new Map();
    for (const e of this.entries.filter((item) => item.type === FINANCE_TYPES.INCOME)) {
      const label = e.categoryName || 'Altre entrate';
      incomeMap.set(label, (incomeMap.get(label) ?? 0) + e.amountCents);
    }
    this.incomeBreakdown = Array.from(incomeMap.entries())
      .map(([name, amountCents]) => ({
        name,
        amountCents,
        formattedAmount: FinanceEntry.formatCurrency(amountCents),
        sharePercent:
          this.totalIncomeCents === 0
            ? 0
            : Math.round((amountCents / this.totalIncomeCents) * 100),
      }))
      .sort((a, b) => b.amountCents - a.amountCents);

    // Budget personalizzati per categoria di spesa (es. Spettacoli max 80€ -> spesi 60€ -> 75%)
    this.categoryBudgets = this.categories
      .filter((c) => c.kind === 'expense')
      .map((cat) => {
        const spentCents = this.entries
          .filter(
            (e) =>
              e.type === FINANCE_TYPES.EXPENSE &&
              e.categoryName.toLowerCase() === cat.name.toLowerCase()
          )
          .reduce((sum, e) => sum + e.amountCents, 0);

        const budgetCents = cat.monthlyBudgetCents;
        const remainingCents = budgetCents - spentCents;
        const rawPercent =
          budgetCents > 0 ? Math.round((spentCents / budgetCents) * 100) : 0;
        const barPercent = Math.min(100, rawPercent);

        let status = 'ok';
        if (budgetCents > 0 && spentCents > budgetCents) status = 'over';
        else if (budgetCents > 0 && rawPercent >= 80) status = 'warn';

        return {
          id: cat.id,
          name: cat.name,
          kakeboPillar: cat.kakeboPillar,
          pillarLabel: KAKEBO_LABELS[cat.kakeboPillar] ?? '',
          budgetCents,
          spentCents,
          remainingCents,
          rawPercent,
          barPercent,
          status,
          formattedBudget: FinanceEntry.formatCurrency(budgetCents),
          formattedSpent: FinanceEntry.formatCurrency(spentCents),
          formattedRemaining: FinanceEntry.formatCurrency(Math.abs(remainingCents)),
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

  /**
   * Costruisce la serie storica degli ultimi `monthsCount` mesi (fino a `endYearMonth`)
   * per il grafico dell'andamento Entrate vs Spese vs Risparmio.
   */
  static buildMonthlyTrend(entriesByMonth, endYearMonth, monthsCount = 6) {
    const [endY, endM] = endYearMonth.split('-').map(Number);
    const shortMonthFmt = new Intl.DateTimeFormat('it-IT', { month: 'short' });
    const points = [];

    for (let offset = monthsCount - 1; offset >= 0; offset--) {
      const d = new Date(endY, endM - 1 - offset, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const list = entriesByMonth.get(ym) ?? [];

      const incomeCents = list
        .filter((e) => e.type === FINANCE_TYPES.INCOME)
        .reduce((s, e) => s + e.amountCents, 0);
      const expenseCents = list
        .filter((e) => e.type === FINANCE_TYPES.EXPENSE)
        .reduce((s, e) => s + e.amountCents, 0);
      const savingsCents = incomeCents - expenseCents;

      points.push({
        yearMonth: ym,
        label: shortMonthFmt.format(d).replace('.', ''),
        incomeCents,
        expenseCents,
        savingsCents,
      });
    }

    return points;
  }
}
