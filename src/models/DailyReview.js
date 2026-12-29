/**
 * DailyReview.js
 * -----------------------------------------------------------------------------
 * Modella la Daily Review serale di una giornata: punteggio energia (1-5)
 * e breve riflessione testuale, sincronizzabili nel cloud su Supabase.
 */

import { TaskBlock } from './TaskBlock.js';

export const ENERGY_LABELS = Object.freeze({
  1: 'Scarica',
  2: 'Bassa',
  3: 'Stabile',
  4: 'Alta',
  5: 'Picco',
});

export class DailyReview {
  constructor({
    id = null,
    agendaDate,
    energyScore = 3,
    reflection = '',
    updatedAt = null,
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(agendaDate)) {
      throw new Error(`Data review "${agendaDate}" non valida (atteso YYYY-MM-DD).`);
    }

    const numericScore = Number(energyScore);
    if (!Number.isInteger(numericScore) || numericScore < 1 || numericScore > 5) {
      throw new Error('Il punteggio energia deve essere un numero intero tra 1 e 5.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.agendaDate = agendaDate;
    this.energyScore = numericScore;
    this.reflection = typeof reflection === 'string' ? reflection.trim() : '';
    this.updatedAt = updatedAt ?? new Date().toISOString();
  }

  get energyLabel() {
    return ENERGY_LABELS[this.energyScore] ?? 'Stabile';
  }

  toJSON() {
    return {
      id: this.id,
      agendaDate: this.agendaDate,
      energyScore: this.energyScore,
      reflection: this.reflection,
      updatedAt: this.updatedAt,
    };
  }

  static fromJSON(raw) {
    return new DailyReview(raw);
  }
}
