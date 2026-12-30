/**
 * FinanceCategory.js
 * -----------------------------------------------------------------------------
 * Modella una categoria economica personalizzabile dall'utente:
 * - Categorie di ENTRATA (`kind: 'income'`): es. "Stipendio", "Freelance", "Rimborsi"
 *   (completamente separate dai pilastri di spesa del Kakebo!).
 * - Categorie di SPESA (`kind: 'expense'`): es. "Spettacoli", "Spesa alimentare",
 *   "Ristoranti", ciascuna collegata a un pilastro Kakebo e dotata di un
 *   limite massimo mensile (`monthlyBudgetCents`) per regolarsi visivamente!
 */

import { TaskBlock } from './TaskBlock.js';
import { FinanceEntry, KAKEBO_PILLARS, EXPENSE_PILLARS } from './FinanceEntry.js';

export const CATEGORY_KINDS = Object.freeze({
  INCOME: 'income',
  EXPENSE: 'expense',
});

export class FinanceCategory {
  constructor({
    id = null,
    kind = CATEGORY_KINDS.EXPENSE,
    name,
    kakeboPillar = KAKEBO_PILLARS.SURVIVAL,
    monthlyBudgetCents = 0,
  }) {
    if (!Object.values(CATEGORY_KINDS).includes(kind)) {
      throw new Error(`Tipo categoria "${kind}" non valido.`);
    }

    const budget = Math.round(Number(monthlyBudgetCents) || 0);
    if (!Number.isFinite(budget) || budget < 0) {
      throw new Error('Il limite mensile di spesa non può essere negativo.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.kind = kind;
    this.name = typeof name === 'string' ? name.trim() : '';
    this.kakeboPillar =
      kind === CATEGORY_KINDS.INCOME
        ? KAKEBO_PILLARS.INCOME
        : EXPENSE_PILLARS.includes(kakeboPillar)
          ? kakeboPillar
          : KAKEBO_PILLARS.OPTIONAL;
    this.monthlyBudgetCents = kind === CATEGORY_KINDS.EXPENSE ? budget : 0;

    if (!this.name) {
      throw new Error('Inserisci un nome per la categoria.');
    }
  }

  get hasBudgetCap() {
    return this.kind === CATEGORY_KINDS.EXPENSE && this.monthlyBudgetCents > 0;
  }

  get formattedBudget() {
    return FinanceEntry.formatCurrency(this.monthlyBudgetCents);
  }

  toJSON() {
    return {
      id: this.id,
      kind: this.kind,
      name: this.name,
      kakeboPillar: this.kakeboPillar,
      monthlyBudgetCents: this.monthlyBudgetCents,
    };
  }

  static fromJSON(raw) {
    return new FinanceCategory(raw);
  }
}

/**
 * Categorie iniziali pulite (modificabili ed eliminabili dall'utente).
 */
export function buildDefaultFinanceCategories() {
  return [
    // Categorie Entrate (dedicate, mai mescolate alle spese)
    new FinanceCategory({ kind: CATEGORY_KINDS.INCOME, name: 'Stipendio' }),
    new FinanceCategory({ kind: CATEGORY_KINDS.INCOME, name: 'Freelance / Extra' }),
    new FinanceCategory({ kind: CATEGORY_KINDS.INCOME, name: 'Rimborsi & Rendite' }),

    // Categorie Spese con tetti mensili personalizzabili
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Spesa alimentare',
      kakeboPillar: KAKEBO_PILLARS.SURVIVAL,
      monthlyBudgetCents: 35000,
    }),
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Casa & Bollette',
      kakeboPillar: KAKEBO_PILLARS.SURVIVAL,
      monthlyBudgetCents: 75000,
    }),
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Ristoranti & Bar',
      kakeboPillar: KAKEBO_PILLARS.OPTIONAL,
      monthlyBudgetCents: 15000,
    }),
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Spettacoli & Svago',
      kakeboPillar: KAKEBO_PILLARS.OPTIONAL,
      monthlyBudgetCents: 8000,
    }),
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Cultura & Sport',
      kakeboPillar: KAKEBO_PILLARS.CULTURE,
      monthlyBudgetCents: 10000,
    }),
    new FinanceCategory({
      kind: CATEGORY_KINDS.EXPENSE,
      name: 'Imprevisti',
      kakeboPillar: KAKEBO_PILLARS.EXTRA,
      monthlyBudgetCents: 10000,
    }),
  ];
}
