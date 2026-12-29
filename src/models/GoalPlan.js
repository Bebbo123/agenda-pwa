/**
 * GoalPlan.js
 * -----------------------------------------------------------------------------
 * Modella un obiettivo strategico su 4 orizzonti temporali:
 * - Settimanale (`weekly`,    chiave ISO "YYYY-Www", es. "2026-W53")
 * - Mensile     (`monthly`,   chiave "YYYY-MM",      es. "2026-12")
 * - Trimestrale (`quarterly`, chiave "YYYY-Qn",      es. "2026-Q4")
 * - Annuale     (`yearly`,    chiave "YYYY",         es. "2026")
 *
 * Supporta milestone spuntabili (`keyResults`) con ricalcolo automatico della %,
 * più il ponte `toTaskBlockProposal()` per trasformare un obiettivo in un vero
 * blocco orario sulla timeline giornaliera!
 */

import { TaskBlock, TASK_CATEGORIES } from './TaskBlock.js';

export const PLAN_HORIZONS = Object.freeze({
  WEEKLY: 'weekly',
  MONTHLY: 'monthly',
  QUARTERLY: 'quarterly',
  YEARLY: 'yearly',
});

export const HORIZON_ORDER = Object.freeze([
  PLAN_HORIZONS.WEEKLY,
  PLAN_HORIZONS.MONTHLY,
  PLAN_HORIZONS.QUARTERLY,
  PLAN_HORIZONS.YEARLY,
]);

export const HORIZON_LABELS = Object.freeze({
  [PLAN_HORIZONS.WEEKLY]: 'Settimanale',
  [PLAN_HORIZONS.MONTHLY]: 'Mensile',
  [PLAN_HORIZONS.QUARTERLY]: 'Trimestrale',
  [PLAN_HORIZONS.YEARLY]: 'Annuale',
});

export const PLAN_STATUSES = Object.freeze({
  ACTIVE: 'active',
  COMPLETED: 'completed',
  PAUSED: 'paused',
});

export class GoalPlan {
  constructor({
    id = null,
    horizon = PLAN_HORIZONS.WEEKLY,
    periodKey,
    title,
    category = TASK_CATEGORIES.FOCUS,
    status = PLAN_STATUSES.ACTIVE,
    progress = 0,
    keyResults = [],
    notes = '',
    createdAt = null,
  }) {
    if (!Object.values(PLAN_HORIZONS).includes(horizon)) {
      throw new Error(`Orizzonte "${horizon}" non valido.`);
    }
    if (!periodKey || typeof periodKey !== 'string') {
      throw new Error('Un GoalPlan richiede una periodKey valida.');
    }

    this.id = id ?? TaskBlock.generateId();
    this.horizon = horizon;
    this.periodKey = periodKey.trim();
    this.title = typeof title === 'string' ? title.trim() : '';
    this.category = Object.values(TASK_CATEGORIES).includes(category)
      ? category
      : TASK_CATEGORIES.FOCUS;
    this.status = Object.values(PLAN_STATUSES).includes(status)
      ? status
      : PLAN_STATUSES.ACTIVE;
    this.keyResults = Array.isArray(keyResults)
      ? keyResults
          .filter((kr) => kr && typeof kr.text === 'string' && kr.text.trim())
          .map((kr) => ({
            id: kr.id || TaskBlock.generateId(),
            text: kr.text.trim(),
            done: Boolean(kr.done),
          }))
      : [];
    this.notes = typeof notes === 'string' ? notes.trim() : '';
    this.createdAt = createdAt ?? new Date().toISOString();

    const pct = Math.round(Number(progress) || 0);
    this.progress = Math.max(0, Math.min(100, pct));

    if (this.keyResults.length > 0) {
      this.recalculateProgressFromKeyResults();
    }

    if (!this.title) {
      throw new Error("Il titolo dell'obiettivo non può essere vuoto.");
    }
  }

  get isCompleted() {
    return this.status === PLAN_STATUSES.COMPLETED || this.progress >= 100;
  }

  // --- MILESTONE & PROGRESSO -------------------------------------------------

  addKeyResult(text) {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) throw new Error('Inserisci il testo della tappa.');
    this.keyResults.push({ id: TaskBlock.generateId(), text: clean, done: false });
    this.recalculateProgressFromKeyResults();
  }

  toggleKeyResult(krId) {
    const kr = this.keyResults.find((item) => item.id === krId);
    if (!kr) return;
    kr.done = !kr.done;
    this.recalculateProgressFromKeyResults();
  }

  removeKeyResult(krId) {
    this.keyResults = this.keyResults.filter((item) => item.id !== krId);
    if (this.keyResults.length > 0) {
      this.recalculateProgressFromKeyResults();
    }
  }

  recalculateProgressFromKeyResults() {
    if (this.keyResults.length === 0) return;
    const doneCount = this.keyResults.filter((kr) => kr.done).length;
    this.progress = Math.round((doneCount / this.keyResults.length) * 100);
    this.status = this.progress === 100 ? PLAN_STATUSES.COMPLETED : PLAN_STATUSES.ACTIVE;
  }

  setProgress(value) {
    const clamped = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    this.progress = clamped;
    this.status = clamped === 100 ? PLAN_STATUSES.COMPLETED : PLAN_STATUSES.ACTIVE;
  }

  toggleCompleted() {
    if (this.isCompleted) {
      this.status = PLAN_STATUSES.ACTIVE;
      if (this.progress === 100) this.progress = 50;
    } else {
      this.status = PLAN_STATUSES.COMPLETED;
      this.progress = 100;
      this.keyResults.forEach((kr) => {
        kr.done = true;
      });
    }
  }

  /** Ponte diretto verso la Timeline giornaliera: propone i dati di un TaskBlock. */
  toTaskBlockProposal(startTime = '09:00', endTime = '10:00') {
    return {
      title: this.title,
      startTime,
      endTime,
      category: this.category,
    };
  }

  // --- HELPER CALENDARIO MULTI-ORIZZONTE -------------------------------------

  /** Restituisce la periodKey (es. "2026-W53", "2026-12", "2026-Q4", "2026") per una data ISO. */
  static getPeriodKeyForDate(horizon, isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);

    switch (horizon) {
      case PLAN_HORIZONS.YEARLY:
        return String(year);
      case PLAN_HORIZONS.QUARTERLY: {
        const q = Math.floor((month - 1) / 3) + 1;
        return `${year}-Q${q}`;
      }
      case PLAN_HORIZONS.MONTHLY:
        return `${year}-${String(month).padStart(2, '0')}`;
      case PLAN_HORIZONS.WEEKLY: {
        const { isoYear, isoWeek } = GoalPlan.getISOWeekInfo(year, month, day);
        return `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
      }
      default:
        return `${year}-${String(month).padStart(2, '0')}`;
    }
  }

  /** Calcola anno e numero settimana secondo lo standard ISO-8601 (Lunedì primo giorno). */
  static getISOWeekInfo(year, month, day) {
    const d = new Date(Date.UTC(year, month - 1, day));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const isoYear = d.getUTCFullYear();
    const yearStart = new Date(Date.UTC(isoYear, 0, 1));
    const isoWeek = Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
    return { isoYear, isoWeek };
  }

  /** Sposta una periodKey avanti o indietro di `delta` (±1 settimana, mese, trimestre o anno). */
  static shiftPeriodKey(horizon, periodKey, delta) {
    if (horizon === PLAN_HORIZONS.YEARLY) {
      return String(Number(periodKey) + delta);
    }

    if (horizon === PLAN_HORIZONS.QUARTERLY) {
      const [yStr, qStr] = periodKey.split('-Q');
      const totalQ = Number(yStr) * 4 + (Number(qStr) - 1) + delta;
      const nextY = Math.floor(totalQ / 4);
      const nextQ = (totalQ % 4) + 1;
      return `${nextY}-Q${nextQ}`;
    }

    if (horizon === PLAN_HORIZONS.MONTHLY) {
      const [y, m] = periodKey.split('-').map(Number);
      const d = new Date(y, m - 1 + delta, 1);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    }

    // Weekly: trova il lunedì della settimana ISO, aggiungi delta*7 giorni e ricalcola
    const [yStr, wStr] = periodKey.split('-W');
    const jan4 = new Date(Date.UTC(Number(yStr), 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const week1Monday = new Date(jan4);
    week1Monday.setUTCDate(jan4.getUTCDate() - jan4Day + 1);

    const targetMonday = new Date(week1Monday);
    targetMonday.setUTCDate(week1Monday.getUTCDate() + (Number(wStr) - 1 + delta) * 7);

    const { isoYear, isoWeek } = GoalPlan.getISOWeekInfo(
      targetMonday.getUTCFullYear(),
      targetMonday.getUTCMonth() + 1,
      targetMonday.getUTCDate()
    );
    return `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;
  }

  /** Formatta una periodKey in etichetta leggibile in italiano. */
  static formatPeriodLabel(horizon, periodKey) {
    if (horizon === PLAN_HORIZONS.YEARLY) {
      return `Anno ${periodKey}`;
    }
    if (horizon === PLAN_HORIZONS.QUARTERLY) {
      const [y, q] = periodKey.split('-Q');
      const rangeMap = { 1: 'Gen–Mar', 2: 'Apr–Giu', 3: 'Lug–Set', 4: 'Ott–Dic' };
      return `Q${q} ${y} (${rangeMap[Number(q)] ?? ''})`;
    }
    if (horizon === PLAN_HORIZONS.MONTHLY) {
      const [y, m] = periodKey.split('-').map(Number);
      return new Intl.DateTimeFormat('it-IT', {
        month: 'long',
        year: 'numeric',
      }).format(new Date(y, m - 1, 1));
    }
    const [y, w] = periodKey.split('-W');
    return `Settimana ${Number(w)} · ${y}`;
  }

  toJSON() {
    return {
      id: this.id,
      horizon: this.horizon,
      periodKey: this.periodKey,
      title: this.title,
      category: this.category,
      status: this.status,
      progress: this.progress,
      keyResults: this.keyResults,
      notes: this.notes,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(raw) {
    return new GoalPlan(raw);
  }
}
