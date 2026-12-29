/**
 * HydrationLog.js
 * -----------------------------------------------------------------------------
 * Modelli OOP puri per l'idratazione giornaliera:
 * - `HydrationLog`: singola bevuta registrata (es. +250 ml, +500 ml).
 * - `HydrationSummary`: riepilogo della giornata rispetto all'obiettivo (es. 2500 ml).
 */

import { TaskBlock } from './TaskBlock.js';

export const DEFAULT_WATER_GOAL_ML = 2500;

export class HydrationLog {
  constructor({ id = null, agendaDate, amountMl, loggedAt = null }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(agendaDate)) {
      throw new Error(`Data idratazione "${agendaDate}" non valida.`);
    }
    const ml = Math.round(Number(amountMl));
    if (!Number.isFinite(ml) || ml <= 0 || ml > 5000) {
      throw new Error('La quantità di acqua deve essere compresa tra 1 e 5000 ml.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.agendaDate = agendaDate;
    this.amountMl = ml;
    this.loggedAt = loggedAt ?? new Date().toISOString();
  }

  toJSON() {
    return {
      id: this.id,
      agendaDate: this.agendaDate,
      amountMl: this.amountMl,
      loggedAt: this.loggedAt,
    };
  }

  static fromJSON(raw) {
    return new HydrationLog(raw);
  }
}

export class HydrationSummary {
  /**
   * @param {Object} params
   * @param {string} params.agendaDate
   * @param {number} [params.goalMl=2500]
   * @param {HydrationLog[]} [params.logs=[]]
   */
  constructor({ agendaDate, goalMl = DEFAULT_WATER_GOAL_ML, logs = [] }) {
    this.agendaDate = agendaDate;
    this.goalMl = Math.max(500, Math.round(Number(goalMl) || DEFAULT_WATER_GOAL_ML));
    this.logs = Array.isArray(logs) ? logs : [];

    this.totalMl = this.logs.reduce((sum, l) => sum + l.amountMl, 0);
    this.remainingMl = Math.max(0, this.goalMl - this.totalMl);
    this.percent = Math.min(100, Math.round((this.totalMl / this.goalMl) * 100));
    this.rawPercent = Math.round((this.totalMl / this.goalMl) * 100);
    this.glassesCount = Math.round((this.totalMl / 250) * 10) / 10;
  }

  static formatLiters(ml) {
    const liters = ml / 1000;
    return `${liters.toFixed(2).replace('.', ',')} L`;
  }

  get formattedTotal() {
    return HydrationSummary.formatLiters(this.totalMl);
  }

  get formattedGoal() {
    return HydrationSummary.formatLiters(this.goalMl);
  }

  get formattedRemaining() {
    return HydrationSummary.formatLiters(this.remainingMl);
  }
}
