/**
 * MealEntry.js
 * -----------------------------------------------------------------------------
 * Modella un singolo alimento registrato nel diario alimentare giornaliero
 * e la classe `MacroSummary` per calcolare i totali e le % rispetto ai target.
 */

import { TaskBlock } from './TaskBlock.js';

export const MEAL_TYPES = Object.freeze({
  COLAZIONE: 'colazione',
  PRANZO: 'pranzo',
  CENA: 'cena',
  SPUNTINO: 'spuntino',
});

export const MEAL_LABELS = Object.freeze({
  [MEAL_TYPES.COLAZIONE]: 'Colazione',
  [MEAL_TYPES.PRANZO]: 'Pranzo',
  [MEAL_TYPES.CENA]: 'Cena',
  [MEAL_TYPES.SPUNTINO]: 'Spuntino',
});

export const DEFAULT_MACRO_TARGETS = Object.freeze({
  waterGoalMl: 2500,
  kcalGoal: 2200,
  proteinGoalG: 150,
  carbsGoalG: 230,
  fatGoalG: 70,
});

export class MealEntry {
  constructor({
    id = null,
    agendaDate,
    mealType = MEAL_TYPES.PRANZO,
    productId = null,
    productName,
    grams,
    kcal = 0,
    proteinG = 0,
    carbsG = 0,
    fatG = 0,
    loggedAt = null,
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(agendaDate)) {
      throw new Error(`Data pasto "${agendaDate}" non valida.`);
    }
    if (!Object.values(MEAL_TYPES).includes(mealType)) {
      throw new Error(`Tipo pasto "${mealType}" non valido.`);
    }
    const g = Number(grams);
    if (!Number.isFinite(g) || g <= 0) {
      throw new Error('La grammatura deve essere maggiore di 0.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.agendaDate = agendaDate;
    this.mealType = mealType;
    this.productId = productId || null;
    this.productName = typeof productName === 'string' ? productName.trim() : '';
    this.grams = Math.round(g * 10) / 10;
    this.kcal = Math.max(0, Math.round(Number(kcal) * 10) / 10);
    this.proteinG = Math.max(0, Math.round(Number(proteinG) * 10) / 10);
    this.carbsG = Math.max(0, Math.round(Number(carbsG) * 10) / 10);
    this.fatG = Math.max(0, Math.round(Number(fatG) * 10) / 10);
    this.loggedAt = loggedAt ?? new Date().toISOString();

    if (!this.productName) {
      throw new Error('Il nome alimento del pasto non può essere vuoto.');
    }
  }

  /**
   * Metodo Factory: crea un MealEntry direttamente da un FoodProduct e dai grammi!
   */
  static fromProduct(product, { agendaDate, mealType = MEAL_TYPES.PRANZO, grams }) {
    const scaled = product.calculateForGrams(grams);
    return new MealEntry({
      agendaDate,
      mealType,
      productId: product.id,
      productName: product.displayName,
      grams: scaled.grams,
      kcal: scaled.kcal,
      proteinG: scaled.proteinG,
      carbsG: scaled.carbsG,
      fatG: scaled.fatG,
    });
  }

  toJSON() {
    return {
      id: this.id,
      agendaDate: this.agendaDate,
      mealType: this.mealType,
      productId: this.productId,
      productName: this.productName,
      grams: this.grams,
      kcal: this.kcal,
      proteinG: this.proteinG,
      carbsG: this.carbsG,
      fatG: this.fatG,
      loggedAt: this.loggedAt,
    };
  }

  static fromJSON(raw) {
    return new MealEntry(raw);
  }
}

export class MacroSummary {
  constructor({ entries = [], targets = DEFAULT_MACRO_TARGETS }) {
    this.entries = Array.isArray(entries) ? entries : [];
    this.targets = { ...DEFAULT_MACRO_TARGETS, ...targets };

    const r1 = (n) => Math.round(n * 10) / 10;
    this.totalKcal = Math.round(this.entries.reduce((s, e) => s + e.kcal, 0));
    this.totalProteinG = r1(this.entries.reduce((s, e) => s + e.proteinG, 0));
    this.totalCarbsG = r1(this.entries.reduce((s, e) => s + e.carbsG, 0));
    this.totalFatG = r1(this.entries.reduce((s, e) => s + e.fatG, 0));

    this.remainingKcal = this.targets.kcalGoal - this.totalKcal;
    this.kcalPercent = this.pct(this.totalKcal, this.targets.kcalGoal);
    this.proteinPercent = this.pct(this.totalProteinG, this.targets.proteinGoalG);
    this.carbsPercent = this.pct(this.totalCarbsG, this.targets.carbsGoalG);
    this.fatPercent = this.pct(this.totalFatG, this.targets.fatGoalG);
  }

  pct(value, goal) {
    if (!goal || goal <= 0) return 0;
    return Math.min(100, Math.round((value / goal) * 100));
  }

  getEntriesByMealType() {
    const grouped = new Map();
    for (const type of Object.values(MEAL_TYPES)) {
      grouped.set(type, []);
    }
    for (const entry of this.entries) {
      if (grouped.has(entry.mealType)) {
        grouped.get(entry.mealType).push(entry);
      }
    }
    return grouped;
  }
}
