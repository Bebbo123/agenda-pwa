/**
 * LifeContextAnalyzer.js
 * -----------------------------------------------------------------------------
 * Modello OOP puro di analisi storica (fino a 365 giorni) per l'AI Coach Sensei.
 *
 * Trasforma i dati grezzi di Agenda, DailyReview, Piani Multi-Orizzonte e Kakebo
 * in un profilo compatto, oggettivo e anonimo (senza dati sensibili superflui)
 * che sia il motore locale sia Gemini possono usare per dare consigli reali.
 */

import { TASK_STATUSES, TASK_CATEGORIES } from './TaskBlock.js';
import { FINANCE_TYPES, KAKEBO_PILLARS } from './FinanceEntry.js';

export class LifeContextAnalyzer {
  /**
   * Analizza lo storico dell'Agenda (ultimi N giorni / anno) per scoprire:
   * - fasce orarie con tasso di completamento più alto (mattina / pomeriggio / sera)
   * - categorie più completate e più spesso saltate
   * - carico medio giornaliero sostenibile (ore pianificate vs ore completate)
   * - energia media dalle DailyReview
   * - obiettivi strategici ancora aperti in Piani
   */
  static analyzeAgendaHistory({
    blocksByDate = new Map(),
    reviewsByDate = new Map(),
    activePlans = [],
    targetDate,
  }) {
    const slotStats = {
      morning: { label: 'Mattina (05–12)', total: 0, done: 0, skipped: 0 },
      afternoon: { label: 'Pomeriggio (12–18)', total: 0, done: 0, skipped: 0 },
      evening: { label: 'Sera (18–23)', total: 0, done: 0, skipped: 0 },
    };

    const categoryStats = new Map();
    let trackedDays = 0;
    let totalBlocks = 0;
    let doneBlocks = 0;
    let skippedBlocks = 0;
    let totalPlannedMinutes = 0;
    let totalCompletedMinutes = 0;

    for (const [, blocks] of blocksByDate.entries()) {
      if (!Array.isArray(blocks) || blocks.length === 0) continue;
      trackedDays += 1;

      for (const b of blocks) {
        totalBlocks += 1;
        totalPlannedMinutes += b.durationMinutes;

        const slotKey =
          b.startMinutes < 12 * 60
            ? 'morning'
            : b.startMinutes < 18 * 60
              ? 'afternoon'
              : 'evening';
        slotStats[slotKey].total += 1;

        if (!categoryStats.has(b.category)) {
          categoryStats.set(b.category, { category: b.category, total: 0, done: 0, skipped: 0 });
        }
        const catEntry = categoryStats.get(b.category);
        catEntry.total += 1;

        if (b.status === TASK_STATUSES.DONE) {
          doneBlocks += 1;
          totalCompletedMinutes += b.durationMinutes;
          slotStats[slotKey].done += 1;
          catEntry.done += 1;
        } else if (b.status === TASK_STATUSES.SKIPPED) {
          skippedBlocks += 1;
          slotStats[slotKey].skipped += 1;
          catEntry.skipped += 1;
        }
      }
    }

    const slotBreakdown = Object.entries(slotStats).map(([key, s]) => ({
      slot: key,
      label: s.label,
      total: s.total,
      done: s.done,
      skipped: s.skipped,
      completionRate: s.total === 0 ? 0 : Math.round((s.done / s.total) * 100),
    }));

    const activeSlots = slotBreakdown.filter((s) => s.total >= 2);
    const bestSlot =
      activeSlots.sort((a, b) => b.completionRate - a.completionRate)[0] ?? slotBreakdown[0];
    const weakestSlot =
      [...activeSlots].sort((a, b) => a.completionRate - b.completionRate)[0] ?? slotBreakdown[2];

    const categoriesArr = Array.from(categoryStats.values()).map((c) => ({
      ...c,
      completionRate: c.total === 0 ? 0 : Math.round((c.done / c.total) * 100),
      skipRate: c.total === 0 ? 0 : Math.round((c.skipped / c.total) * 100),
    }));
    const mostSkippedCategory =
      categoriesArr.filter((c) => c.skipped > 0).sort((a, b) => b.skipRate - a.skipRate)[0] ?? null;

    // Energia media dalle DailyReview storiche
    const reviews = Array.from(reviewsByDate.values());
    const avgEnergy =
      reviews.length === 0
        ? null
        : Math.round((reviews.reduce((s, r) => s + r.energyScore, 0) / reviews.length) * 10) / 10;

    const avgPlannedHours =
      trackedDays === 0 ? 6 : Math.round((totalPlannedMinutes / trackedDays / 60) * 10) / 10;
    const avgCompletedHours =
      trackedDays === 0 ? 4.5 : Math.round((totalCompletedMinutes / trackedDays / 60) * 10) / 10;
    const overallCompletionRate =
      totalBlocks === 0 ? 0 : Math.round((doneBlocks / totalBlocks) * 100);

    const openPlans = activePlans
      .filter((p) => !p.isCompleted)
      .slice(0, 6)
      .map((p) => ({
        horizon: p.horizon,
        title: p.title,
        category: p.category,
        progress: p.progress,
      }));

    const existingToday = (blocksByDate.get(targetDate) ?? []).map((b) => ({
      title: b.title,
      startTime: b.startTime,
      endTime: b.endTime,
      category: b.category,
      status: b.status,
      isPriority: b.isPriority,
    }));

    return {
      targetDate,
      trackedDays,
      totalBlocks,
      overallCompletionRate,
      avgPlannedHours,
      avgCompletedHours,
      avgEnergy,
      bestSlot,
      weakestSlot,
      mostSkippedCategory,
      slotBreakdown,
      openPlans,
      existingToday,
    };
  }

  /**
   * Analizza Kakebo, Entrate, Spese Fisse Obbligatorie, Categorie Budget e PAC
   * per capire esattamente quanto si può risparmiare e dove ottimizzare.
   */
  static analyzeKakeboFinances({
    yearMonth,
    entries = [],
    entriesByMonth = new Map(),
    categories = [],
    subscriptions = [],
    savingsGoals = [],
  }) {
    const monthlyIncomeCents = entries
      .filter((e) => e.type === FINANCE_TYPES.INCOME)
      .reduce((s, e) => s + e.amountCents, 0);

    // Se nel mese corrente non è ancora arrivato lo stipendio, stimiamo dalla media degli ultimi mesi
    let referenceIncomeCents = monthlyIncomeCents;
    if (referenceIncomeCents === 0) {
      const monthIncomes = [];
      for (const [, list] of entriesByMonth.entries()) {
        const inc = list
          .filter((e) => e.type === FINANCE_TYPES.INCOME)
          .reduce((s, e) => s + e.amountCents, 0);
        if (inc > 0) monthIncomes.push(inc);
      }
      if (monthIncomes.length > 0) {
        referenceIncomeCents = Math.round(
          monthIncomes.reduce((a, b) => a + b, 0) / monthIncomes.length
        );
      }
    }

    const activeSubs = subscriptions.filter((s) => s.isActive);
    const subsMonthlyCents = activeSubs.reduce((s, sub) => s + sub.monthlyEquivalentCents, 0);
    const optionalSubsCents = activeSubs
      .filter((s) => s.kakeboPillar === KAKEBO_PILLARS.OPTIONAL)
      .reduce((s, sub) => s + sub.monthlyEquivalentCents, 0);

    const expenses = entries.filter((e) => e.type === FINANCE_TYPES.EXPENSE);
    const totalExpensesCents = expenses.reduce((s, e) => s + e.amountCents, 0);
    const survivalExpensesCents = expenses
      .filter((e) => e.kakeboPillar === KAKEBO_PILLARS.SURVIVAL)
      .reduce((s, e) => s + e.amountCents, 0);

    const survivalBudgetCents = categories
      .filter((c) => c.kind === 'expense' && c.kakeboPillar === KAKEBO_PILLARS.SURVIVAL)
      .reduce((s, c) => s + c.monthlyBudgetCents, 0);

    // Uscite fisse/obbligatorie stimate = massimo tra necessità già spese e budget necessità + abbonamenti non-survival
    const nonSurvivalSubsCents = activeSubs
      .filter((s) => s.kakeboPillar !== KAKEBO_PILLARS.SURVIVAL && s.kakeboPillar !== KAKEBO_PILLARS.PAC)
      .reduce((s, sub) => s + sub.monthlyEquivalentCents, 0);
    const mandatoryFixedCents =
      Math.max(survivalExpensesCents, survivalBudgetCents) + nonSurvivalSubsCents;

    const disposableCents = Math.max(0, referenceIncomeCents - mandatoryFixedCents);
    const currentSavingsRate =
      referenceIncomeCents > 0
        ? Math.round(((referenceIncomeCents - totalExpensesCents) / referenceIncomeCents) * 100)
        : 0;

    const categoryDetails = categories
      .filter((c) => c.kind === 'expense')
      .map((cat) => {
        const spentCents = expenses
          .filter((e) => e.categoryName.toLowerCase() === cat.name.toLowerCase())
          .reduce((s, e) => s + e.amountCents, 0);
        return {
          id: cat.id,
          name: cat.name,
          kakeboPillar: cat.kakeboPillar,
          currentBudgetCents: cat.monthlyBudgetCents,
          spentCents,
          isOver: cat.monthlyBudgetCents > 0 && spentCents > cat.monthlyBudgetCents,
        };
      });

    const pacSummary = savingsGoals.map((g) => ({
      id: g.id,
      name: g.name,
      currentCents: g.currentCents,
      targetCents: g.targetCents,
      monthlyContributionCents: g.monthlyContributionCents,
    }));

    return {
      yearMonth,
      monthlyIncomeCents,
      referenceIncomeCents,
      totalExpensesCents,
      mandatoryFixedCents,
      disposableCents,
      subsMonthlyCents,
      optionalSubsCents,
      activeSubsCount: activeSubs.length,
      currentSavingsRate,
      categoryDetails,
      pacSummary,
    };
  }
}
