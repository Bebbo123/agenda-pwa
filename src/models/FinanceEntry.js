/**
 * FinanceEntry.js
 * -----------------------------------------------------------------------------
 * Modella un singolo movimento economico (Entrata, Spesa Kakebo o Versamento PAC).
 *
 * Best practice finanziaria: tutti gli importi vengono memorizzati come INTERI
 * in centesimi (`amountCents`: es. 12,50 € -> 1250). Questo evita per sempre i
 * famosi errori di arrotondamento dei numeri decimali in JS (0.1 + 0.2 !== 0.3).
 */

import { TaskBlock } from './TaskBlock.js';

export const FINANCE_TYPES = Object.freeze({
  INCOME: 'income',   // Entrata (stipendio, fattura, rimborso)
  EXPENSE: 'expense', // Spesa (classificata nei 4 pilastri Kakebo)
  SAVING: 'saving',   // Versamento esplicito al Piano di Accumulo / Risparmio
});

// I 4 pilastri classici del Kakebo giapponese + Entrata e PAC
export const KAKEBO_PILLARS = Object.freeze({
  SURVIVAL: 'survival', // Necessità (spesa alimentare, affitto, bollette, trasporti)
  OPTIONAL: 'optional', // Desideri / Sfizi (ristoranti, shopping, bar, svago)
  CULTURE: 'culture',   // Cultura & Crescita (libri, corsi, sport, formazione)
  EXTRA: 'extra',       // Imprevisti & Extra (riparazioni, regali, visite mediche)
  INCOME: 'income',     // Entrata
  PAC: 'pac',           // Piano di Accumulo / Risparmio
});

export const KAKEBO_LABELS = Object.freeze({
  [KAKEBO_PILLARS.SURVIVAL]: 'Necessità',
  [KAKEBO_PILLARS.OPTIONAL]: 'Desideri',
  [KAKEBO_PILLARS.CULTURE]: 'Cultura',
  [KAKEBO_PILLARS.EXTRA]: 'Imprevisti',
  [KAKEBO_PILLARS.INCOME]: 'Entrata',
  [KAKEBO_PILLARS.PAC]: 'Accumulo / PAC',
});

export const EXPENSE_PILLARS = Object.freeze([
  KAKEBO_PILLARS.SURVIVAL,
  KAKEBO_PILLARS.OPTIONAL,
  KAKEBO_PILLARS.CULTURE,
  KAKEBO_PILLARS.EXTRA,
]);

export class FinanceEntry {
  constructor({
    id = null,
    entryDate,
    type = FINANCE_TYPES.EXPENSE,
    kakeboPillar = KAKEBO_PILLARS.SURVIVAL,
    categoryName = '',
    title,
    amountCents,
    notes = '',
    createdAt = null,
  }) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
      throw new Error(`Data movimento "${entryDate}" non valida (atteso YYYY-MM-DD).`);
    }
    if (!Object.values(FINANCE_TYPES).includes(type)) {
      throw new Error(`Tipo movimento "${type}" non valido.`);
    }

    const cents = Math.round(Number(amountCents));
    if (!Number.isFinite(cents) || cents <= 0) {
      throw new Error("L'importo deve essere maggiore di 0 €.");
    }

    this.id = id ?? TaskBlock.generateId();
    this.entryDate = entryDate;
    this.type = type;
    this.kakeboPillar =
      type === FINANCE_TYPES.INCOME
        ? KAKEBO_PILLARS.INCOME
        : type === FINANCE_TYPES.SAVING
          ? KAKEBO_PILLARS.PAC
          : EXPENSE_PILLARS.includes(kakeboPillar)
            ? kakeboPillar
            : KAKEBO_PILLARS.SURVIVAL;
    this.categoryName = typeof categoryName === 'string' ? categoryName.trim() : '';
    this.title = typeof title === 'string' ? title.trim() : '';
    this.amountCents = cents;
    this.notes = typeof notes === 'string' ? notes.trim() : '';
    this.createdAt = createdAt ?? new Date().toISOString();

    if (!this.title) {
      throw new Error('Inserisci una descrizione per il movimento.');
    }
  }

  /** Converte euro decimali (es. "14,90" o 14.9) in centesimi interi (1490). */
  static eurosToCents(rawAmount) {
    const normalized = String(rawAmount ?? '').trim().replace(',', '.');
    const num = Number(normalized);
    if (!Number.isFinite(num) || num < 0) return NaN;
    return Math.round(num * 100);
  }

  /** Formatta centesimi interi in valuta italiana (es. 125050 -> "1.250,50 €"). */
  static formatCurrency(cents) {
    const euros = (Number(cents) || 0) / 100;
    return new Intl.NumberFormat('it-IT', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(euros);
  }

  get formattedAmount() {
    const sign = this.type === FINANCE_TYPES.INCOME ? '+' : '−';
    return `${sign}${FinanceEntry.formatCurrency(this.amountCents)}`;
  }

  get pillarLabel() {
    if (this.categoryName) return this.categoryName;
    return KAKEBO_LABELS[this.kakeboPillar] ?? this.kakeboPillar;
  }

  get fullCategoryLabel() {
    if (this.type === FINANCE_TYPES.EXPENSE && this.categoryName) {
      const pillar = KAKEBO_LABELS[this.kakeboPillar] ?? '';
      return pillar ? `${this.categoryName} · ${pillar}` : this.categoryName;
    }
    return this.pillarLabel;
  }

  toJSON() {
    return {
      id: this.id,
      entryDate: this.entryDate,
      type: this.type,
      kakeboPillar: this.kakeboPillar,
      categoryName: this.categoryName,
      title: this.title,
      amountCents: this.amountCents,
      notes: this.notes,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(raw) {
    return new FinanceEntry(raw);
  }
}
