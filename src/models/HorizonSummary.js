/**
 * HorizonSummary.js
 * -----------------------------------------------------------------------------
 * Modello OOP puro che aggrega lo stato di avanzamento di tutti e 4 gli
 * orizzonti (Settimanale, Mensile, Trimestrale, Annuale) per la Bussola Strategica.
 */

import { HORIZON_ORDER, HORIZON_LABELS } from './GoalPlan.js';

export class HorizonSummary {
  /**
   * @param {Object} params
   * @param {import('./GoalPlan.js').GoalPlan[]} params.allPlans
   * @param {Record<string, string>} params.selectedPeriodByHorizon
   */
  constructor({ allPlans = [], selectedPeriodByHorizon = {} }) {
    this.cards = HORIZON_ORDER.map((horizon) => {
      const periodKey = selectedPeriodByHorizon[horizon];
      const plans = allPlans.filter(
        (p) => p.horizon === horizon && p.periodKey === periodKey
      );
      const total = plans.length;
      const completed = plans.filter((p) => p.isCompleted).length;
      const avgProgress =
        total === 0
          ? 0
          : Math.round(plans.reduce((sum, p) => sum + p.progress, 0) / total);

      return {
        horizon,
        label: HORIZON_LABELS[horizon],
        periodKey,
        total,
        completed,
        avgProgress,
      };
    });
  }
}
