/**
 * QuickNote.js
 * -----------------------------------------------------------------------------
 * Modella un appunto lampo (Quick Capture): un pensiero catturato al volo
 * senza ancora un orario, pronto per essere convertito in un vero TaskBlock.
 */

import { TaskBlock, TASK_CATEGORIES } from './TaskBlock.js';

export class QuickNote {
  constructor({ id = null, text, createdAt = null }) {
    this.id = id ?? TaskBlock.generateId();
    this.text = typeof text === 'string' ? text.trim() : '';
    this.createdAt = createdAt ?? new Date().toISOString();

    if (!this.text) {
      throw new Error("L'appunto rapido non può essere vuoto.");
    }
  }

  /**
   * Converte l'appunto nei dati necessari per creare un TaskBlock sulla timeline.
   */
  toTaskBlockData({ startTime, endTime, category = TASK_CATEGORIES.FOCUS, isPriority = false }) {
    return {
      title: this.text,
      startTime,
      endTime,
      category,
      isPriority,
    };
  }

  toJSON() {
    return {
      id: this.id,
      text: this.text,
      createdAt: this.createdAt,
    };
  }

  static fromJSON(raw) {
    return new QuickNote(raw);
  }
}
