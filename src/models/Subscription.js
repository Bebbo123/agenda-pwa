/**
 * Subscription.js
 * -----------------------------------------------------------------------------
 * Modella un abbonamento o spesa fissa ricorrente (mensile o annuale, es.
 * Affitto, Palestra, Spotify, iCloud, ETF PAC mensile).
 *
 * Calcola automaticamente sia l'impatto mensile equivalente sia il costo annuo,
 * così vedi subito quanto incidono davvero gli abbonamenti sul tuo bilancio!
 */

import { TaskBlock } from './TaskBlock.js';
import { FinanceEntry, FINANCE_TYPES, KAKEBO_PILLARS } from './FinanceEntry.js';

export const BILLING_CYCLES = Object.freeze({
  MONTHLY: 'monthly',
  YEARLY: 'yearly',
});

export class Subscription {
  constructor({
    id = null,
    name,
    amountCents,
    billingCycle = BILLING_CYCLES.MONTHLY,
    kakeboPillar = KAKEBO_PILLARS.SURVIVAL,
    billingDay = 1,
    isActive = true,
  }) {
    const cents = Math.round(Number(amountCents));
    if (!Number.isFinite(cents) || cents <= 0) {
      throw new Error("L'importo dell'abbonamento deve essere maggiore di 0 €.");
    }
    if (!Object.values(BILLING_CYCLES).includes(billingCycle)) {
      throw new Error(`Frequenza "${billingCycle}" non valida.`);
    }

    const day = Math.round(Number(billingDay));
    if (!Number.isFinite(day) || day < 1 || day > 31) {
      throw new Error('Il giorno di addebito deve essere compreso tra 1 e 31.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.name = typeof name === 'string' ? name.trim() : '';
    this.amountCents = cents;
    this.billingCycle = billingCycle;
    this.kakeboPillar = kakeboPillar;
    this.billingDay = day;
    this.isActive = Boolean(isActive);

    if (!this.name) {
      throw new Error("Inserisci il nome dell'abbonamento.");
    }
  }

  /** Impatto mensile reale (un abbonamento annuale viene spalmato su 12 mesi). */
  get monthlyEquivalentCents() {
    return this.billingCycle === BILLING_CYCLES.YEARLY
      ? Math.round(this.amountCents / 12)
      : this.amountCents;
  }

  /** Impatto annuale reale (un abbonamento mensile × 12). */
  get yearlyEquivalentCents() {
    return this.billingCycle === BILLING_CYCLES.MONTHLY
      ? this.amountCents * 12
      : this.amountCents;
  }

  get cycleLabel() {
    return this.billingCycle === BILLING_CYCLES.YEARLY ? 'Annuale' : 'Mensile';
  }

  /**
   * Trasforma questo abbonamento in un movimento reale (`FinanceEntry`) per il
   * mese selezionato (`yearMonth` = "YYYY-MM") con un solo tap!
   */
  toFinanceEntry(yearMonth) {
    const [year, month] = yearMonth.split('-').map(Number);
    const maxDay = new Date(year, month, 0).getDate();
    const safeDay = String(Math.min(this.billingDay, maxDay)).padStart(2, '0');
    const entryDate = `${yearMonth}-${safeDay}`;

    const isPac = this.kakeboPillar === KAKEBO_PILLARS.PAC;
    return new FinanceEntry({
      entryDate,
      type: isPac ? FINANCE_TYPES.SAVING : FINANCE_TYPES.EXPENSE,
      kakeboPillar: this.kakeboPillar,
      title: this.name,
      amountCents: this.monthlyEquivalentCents,
      notes: `Da abbonamento (${this.cycleLabel})`,
    });
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      amountCents: this.amountCents,
      billingCycle: this.billingCycle,
      kakeboPillar: this.kakeboPillar,
      billingDay: this.billingDay,
      isActive: this.isActive,
    };
  }

  static fromJSON(raw) {
    return new Subscription(raw);
  }
}
