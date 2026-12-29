/**
 * WeeklyStats.js
 * -----------------------------------------------------------------------------
 * Modello OOP puro dedicato alle STATISTICHE SETTIMANALI (Lunedì -> Domenica).
 *
 * Principio OOP applicato: SEPARATION OF CONCERNS (Modello di analisi puro).
 * Non conosce né l'HTML né Supabase: riceve un intervallo settimanale e i blocchi
 * della settimana, e calcola tutti i totali per categoria e complessivi.
 */

import { TASK_CATEGORIES, TASK_STATUSES } from './TaskBlock.js';

export const CATEGORY_LABELS = Object.freeze({
  [TASK_CATEGORIES.FOCUS]: 'Focus / Deep Work',
  [TASK_CATEGORIES.WORK]: 'Lavoro / Riunioni',
  [TASK_CATEGORIES.HEALTH]: 'Salute / Sport',
  [TASK_CATEGORIES.PERSONAL]: 'Personale',
  [TASK_CATEGORIES.ADMIN]: 'Admin / Email',
});

export class WeeklyStats {
  /**
   * @param {Object} params
   * @param {string} params.startDate - Lunedì della settimana ("YYYY-MM-DD")
   * @param {string} params.endDate   - Domenica della settimana ("YYYY-MM-DD")
   * @param {Array<import('./TaskBlock.js').TaskBlock>} [params.blocks=[]]
   */
  constructor({ startDate, endDate, blocks = [] }) {
    this.startDate = startDate;
    this.endDate = endDate;
    this.blocks = Array.isArray(blocks) ? blocks : [];

    // Calcoliamo subito tutte le metriche così l'istanza è pronta e coerente
    this.categories = this.computeCategoryBreakdown();

    this.totalBlocks = this.blocks.length;
    this.completedBlocks = this.blocks.filter((b) => b.status === TASK_STATUSES.DONE).length;
    this.skippedBlocks = this.blocks.filter((b) => b.status === TASK_STATUSES.SKIPPED).length;

    this.totalPlannedMinutes = this.blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
    this.totalCompletedMinutes = this.blocks
      .filter((b) => b.status === TASK_STATUSES.DONE)
      .reduce((sum, b) => sum + b.durationMinutes, 0);
    this.totalSkippedMinutes = this.blocks
      .filter((b) => b.status === TASK_STATUSES.SKIPPED)
      .reduce((sum, b) => sum + b.durationMinutes, 0);

    // Percentuale intera calcolata sui minuti (più fedele al time-blocking!)
    this.totalCompletionRate =
      this.totalPlannedMinutes === 0
        ? 0
        : Math.round((this.totalCompletedMinutes / this.totalPlannedMinutes) * 100);
  }

  /**
   * Formatta una durata in minuti in modo leggibile:
   * 0 -> "0m", 45 -> "45m", 120 -> "2h", 150 -> "2h 30m".
   */
  static formatMinutes(totalMinutes) {
    const safeMinutes = Math.max(0, Math.round(totalMinutes));
    const hours = Math.floor(safeMinutes / 60);
    const mins = safeMinutes % 60;

    if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
    if (hours > 0) return `${hours}h`;
    return `${mins}m`;
  }

  /**
   * Raggruppa i blocchi per categoria (riutilizzando TASK_CATEGORIES) e calcola
   * minuti pianificati, completati, saltati e tasso di completamento.
   * Restituisce solo le categorie effettivamente presenti nella settimana,
   * ordinate dalla più pianificata alla meno pianificata.
   */
  computeCategoryBreakdown() {
    const accumulator = new Map();
    const validCategories = Object.values(TASK_CATEGORIES);

    for (const block of this.blocks) {
      const cat = validCategories.includes(block.category)
        ? block.category
        : TASK_CATEGORIES.FOCUS;

      if (!accumulator.has(cat)) {
        accumulator.set(cat, {
          category: cat,
          label: CATEGORY_LABELS[cat] ?? cat,
          plannedMinutes: 0,
          completedMinutes: 0,
          skippedMinutes: 0,
          blockCount: 0,
        });
      }

      const entry = accumulator.get(cat);
      entry.plannedMinutes += block.durationMinutes;
      entry.blockCount += 1;

      if (block.status === TASK_STATUSES.DONE) {
        entry.completedMinutes += block.durationMinutes;
      } else if (block.status === TASK_STATUSES.SKIPPED) {
        entry.skippedMinutes += block.durationMinutes;
      }
    }

    return Array.from(accumulator.values())
      .map((entry) => {
        const completionRate =
          entry.plannedMinutes === 0
            ? 0
            : Math.round((entry.completedMinutes / entry.plannedMinutes) * 100);

        return {
          ...entry,
          completionRate,
          formattedPlanned: WeeklyStats.formatMinutes(entry.plannedMinutes),
          formattedCompleted: WeeklyStats.formatMinutes(entry.completedMinutes),
          formattedSkipped: WeeklyStats.formatMinutes(entry.skippedMinutes),
        };
      })
      .sort((a, b) => b.plannedMinutes - a.plannedMinutes);
  }

  get formattedTotalPlanned() {
    return WeeklyStats.formatMinutes(this.totalPlannedMinutes);
  }

  get formattedTotalCompleted() {
    return WeeklyStats.formatMinutes(this.totalCompletedMinutes);
  }

  get formattedTotalSkipped() {
    return WeeklyStats.formatMinutes(this.totalSkippedMinutes);
  }

  /** Serializzazione pulita per test in console o future esportazioni. */
  toJSON() {
    return {
      startDate: this.startDate,
      endDate: this.endDate,
      totalPlannedMinutes: this.totalPlannedMinutes,
      totalCompletedMinutes: this.totalCompletedMinutes,
      totalSkippedMinutes: this.totalSkippedMinutes,
      totalCompletionRate: this.totalCompletionRate,
      totalBlocks: this.totalBlocks,
      completedBlocks: this.completedBlocks,
      skippedBlocks: this.skippedBlocks,
      categories: this.categories,
    };
  }
}
