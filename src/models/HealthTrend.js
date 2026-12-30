/**
 * HealthTrend.js
 * -----------------------------------------------------------------------------
 * Modello OOP puro per l'andamento Salute degli ultimi 7 giorni:
 * aggrega Kcal, Proteine, Carboidrati, Grassi e Idratazione giorno per giorno
 * e calcola le medie settimanali rispetto ai target personalizzati dell'utente.
 */

import { DEFAULT_MACRO_TARGETS } from './MealEntry.js';
import { HydrationSummary } from './HydrationLog.js';

export class HealthTrend {
  /**
   * @param {Object} params
   * @param {string} params.endDate - Ultimo giorno della finestra ("YYYY-MM-DD")
   * @param {number} [params.daysCount=7]
   * @param {Map<string, import('./MealEntry.js').MealEntry[]>} params.mealsByDate
   * @param {Map<string, import('./HydrationLog.js').HydrationLog[]>} params.hydrationByDate
   * @param {Object} [params.targets]
   */
  constructor({
    endDate,
    daysCount = 7,
    mealsByDate = new Map(),
    hydrationByDate = new Map(),
    targets = DEFAULT_MACRO_TARGETS,
  }) {
    this.endDate = endDate;
    this.daysCount = daysCount;
    this.targets = { ...DEFAULT_MACRO_TARGETS, ...targets };
    this.days = this.buildPoints(mealsByDate, hydrationByDate);

    // Media calcolata sui giorni con almeno 1 dato (oppure su tutti se vuoto)
    const activeMealDays = this.days.filter((d) => d.kcal > 0);
    const mealDivisor = activeMealDays.length || 1;
    const activeWaterDays = this.days.filter((d) => d.waterMl > 0);
    const waterDivisor = activeWaterDays.length || 1;

    this.avgKcal = Math.round(
      activeMealDays.reduce((s, d) => s + d.kcal, 0) / mealDivisor
    );
    this.avgProteinG = Math.round(
      activeMealDays.reduce((s, d) => s + d.proteinG, 0) / mealDivisor
    );
    this.avgCarbsG = Math.round(
      activeMealDays.reduce((s, d) => s + d.carbsG, 0) / mealDivisor
    );
    this.avgFatG = Math.round(
      activeMealDays.reduce((s, d) => s + d.fatG, 0) / mealDivisor
    );
    this.avgWaterMl = Math.round(
      activeWaterDays.reduce((s, d) => s + d.waterMl, 0) / waterDivisor
    );
  }

  buildPoints(mealsByDate, hydrationByDate) {
    const [y, m, day] = this.endDate.split('-').map(Number);
    const dayFmt = new Intl.DateTimeFormat('it-IT', { weekday: 'short' });
    const points = [];

    for (let offset = this.daysCount - 1; offset >= 0; offset--) {
      const d = new Date(y, m - 1, day - offset);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const meals = mealsByDate.get(iso) ?? [];
      const waterLogs = hydrationByDate.get(iso) ?? [];

      const kcal = Math.round(meals.reduce((s, e) => s + e.kcal, 0));
      const proteinG = Math.round(meals.reduce((s, e) => s + e.proteinG, 0));
      const carbsG = Math.round(meals.reduce((s, e) => s + e.carbsG, 0));
      const fatG = Math.round(meals.reduce((s, e) => s + e.fatG, 0));
      const waterMl = waterLogs.reduce((s, l) => s + l.amountMl, 0);

      points.push({
        date: iso,
        label: dayFmt.format(d).replace('.', '').slice(0, 3),
        dayNum: d.getDate(),
        kcal,
        proteinG,
        carbsG,
        fatG,
        waterMl,
      });
    }

    return points;
  }

  get formattedAvgWater() {
    return HydrationSummary.formatLiters(this.avgWaterMl);
  }
}
