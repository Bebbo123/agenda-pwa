/**
 * SavingsGoal.js
 * -----------------------------------------------------------------------------
 * Modella un obiettivo del Piano di Accumulo (PAC) / Risparmio
 * (es. "Fondo Emergenza 5.000 €", "ETF World PAC", "Viaggio").
 *
 * Calcola automaticamente quanto manca, la % completata e i mesi stimati per
 * raggiungere l'obiettivo al ritmo di versamento mensile impostato.
 */

import { TaskBlock } from './TaskBlock.js';
import { FinanceEntry } from './FinanceEntry.js';

export class SavingsGoal {
  constructor({
    id = null,
    name,
    targetCents,
    currentCents = 0,
    monthlyContributionCents = 0,
  }) {
    const target = Math.round(Number(targetCents));
    const current = Math.round(Number(currentCents) || 0);
    const monthly = Math.round(Number(monthlyContributionCents) || 0);

    if (!Number.isFinite(target) || target <= 0) {
      throw new Error("L'obiettivo del PAC deve essere maggiore di 0 €.");
    }
    if (!Number.isFinite(current) || current < 0) {
      throw new Error('Il saldo attuale non può essere negativo.');
    }
    if (!Number.isFinite(monthly) || monthly < 0) {
      throw new Error('La rata mensile non può essere negativa.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.name = typeof name === 'string' ? name.trim() : '';
    this.targetCents = target;
    this.currentCents = current;
    this.monthlyContributionCents = monthly;

    if (!this.name) {
      throw new Error("Inserisci un nome per l'obiettivo di accumulo.");
    }
  }

  get remainingCents() {
    return Math.max(0, this.targetCents - this.currentCents);
  }

  get progressPercent() {
    return Math.min(100, Math.round((this.currentCents / this.targetCents) * 100));
  }

  /** Stima i mesi mancanti al raggiungimento dell'obiettivo al ritmo della rata PAC. */
  get estimatedMonthsToGoal() {
    if (this.remainingCents === 0) return 0;
    if (this.monthlyContributionCents <= 0) return null;
    return Math.ceil(this.remainingCents / this.monthlyContributionCents);
  }

  get etaLabel() {
    const months = this.estimatedMonthsToGoal;
    if (months === 0) return 'Obiettivo raggiunto ✓';
    if (months === null) return 'Imposta rata mensile';
    if (months < 12) return `~${months} ${months === 1 ? 'mese' : 'mesi'}`;
    const years = Math.floor(months / 12);
    const remMonths = months % 12;
    return remMonths > 0 ? `~${years}a ${remMonths}m` : `~${years} ${years === 1 ? 'anno' : 'anni'}`;
  }

  addContribution(amountCents) {
    const cents = Math.round(Number(amountCents));
    if (!Number.isFinite(cents) || cents <= 0) {
      throw new Error('Il versamento deve essere maggiore di 0 €.');
    }
    this.currentCents += cents;
    return this.currentCents;
  }

  get formattedCurrent() {
    return FinanceEntry.formatCurrency(this.currentCents);
  }

  get formattedTarget() {
    return FinanceEntry.formatCurrency(this.targetCents);
  }

  get formattedMonthly() {
    return FinanceEntry.formatCurrency(this.monthlyContributionCents);
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      targetCents: this.targetCents,
      currentCents: this.currentCents,
      monthlyContributionCents: this.monthlyContributionCents,
    };
  }

  static fromJSON(raw) {
    return new SavingsGoal(raw);
  }
}
