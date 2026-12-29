/**
 * FoodProduct.js
 * -----------------------------------------------------------------------------
 * Modella un alimento/prodotto nella libreria personale (o importato tramite
 * codice a barre da Open Food Facts), con i valori nutrizionali standard per 100g.
 *
 * Il metodo `calculateForGrams(grams)` calcola automaticamente kcal e macros
 * proporzionali alla grammatura scelta dall'utente.
 */

import { TaskBlock } from './TaskBlock.js';

export class FoodProduct {
  constructor({
    id = null,
    barcode = '',
    name,
    brand = '',
    kcalPer100g = 0,
    proteinPer100g = 0,
    carbsPer100g = 0,
    fatPer100g = 0,
    fiberPer100g = 0,
    defaultServingG = 100,
  }) {
    this.id = id ?? TaskBlock.generateId();
    this.barcode = typeof barcode === 'string' ? barcode.trim() : '';
    this.name = typeof name === 'string' ? name.trim() : '';
    this.brand = typeof brand === 'string' ? brand.trim() : '';

    this.kcalPer100g = FoodProduct.sanitizeNum(kcalPer100g);
    this.proteinPer100g = FoodProduct.sanitizeNum(proteinPer100g);
    this.carbsPer100g = FoodProduct.sanitizeNum(carbsPer100g);
    this.fatPer100g = FoodProduct.sanitizeNum(fatPer100g);
    this.fiberPer100g = FoodProduct.sanitizeNum(fiberPer100g);

    const serving = Number(defaultServingG);
    this.defaultServingG = Number.isFinite(serving) && serving > 0 ? Math.round(serving) : 100;

    if (!this.name) {
      throw new Error('Il nome del prodotto non può essere vuoto.');
    }
  }

  static sanitizeNum(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.round(n * 100) / 100;
  }

  /** Nome completo leggibile (es. "Yogurt Greco 0% · Fage"). */
  get displayName() {
    return this.brand ? `${this.name} · ${this.brand}` : this.name;
  }

  /**
   * Calcola i valori nutrizionali reali per una determinata grammatura.
   * Esempio: 150g di un prodotto con 350 kcal/100g -> 525 kcal.
   */
  calculateForGrams(grams) {
    const g = Number(grams);
    if (!Number.isFinite(g) || g <= 0) {
      throw new Error('Inserisci una grammatura valida maggiore di 0.');
    }
    const factor = g / 100;
    const round1 = (val) => Math.round(val * 10) / 10;

    return {
      grams: round1(g),
      kcal: round1(this.kcalPer100g * factor),
      proteinG: round1(this.proteinPer100g * factor),
      carbsG: round1(this.carbsPer100g * factor),
      fatG: round1(this.fatPer100g * factor),
    };
  }

  toJSON() {
    return {
      id: this.id,
      barcode: this.barcode,
      name: this.name,
      brand: this.brand,
      kcalPer100g: this.kcalPer100g,
      proteinPer100g: this.proteinPer100g,
      carbsPer100g: this.carbsPer100g,
      fatPer100g: this.fatPer100g,
      fiberPer100g: this.fiberPer100g,
      defaultServingG: this.defaultServingG,
    };
  }

  static fromJSON(raw) {
    return new FoodProduct(raw);
  }
}
