/**
 * DayTemplate.js
 * -----------------------------------------------------------------------------
 * Modella un template giornaliero riutilizzabile (sia predefinito come "Feriale"
 * / "Weekend", sia personalizzato dall'utente e sincronizzato su Supabase).
 */

import { TaskBlock, TASK_CATEGORIES } from './TaskBlock.js';

export class DayTemplate {
  constructor({ id = null, name, description = '', blocks = [], isCustom = false }) {
    this.id = id ?? TaskBlock.generateId();
    this.name = typeof name === 'string' ? name.trim() : '';
    this.description = typeof description === 'string' ? description.trim() : '';
    this.blocks = Array.isArray(blocks) ? blocks : [];
    this.isCustom = Boolean(isCustom);

    if (!this.name) {
      throw new Error('Il nome del template non può essere vuoto.');
    }
  }

  /**
   * Applica questo template a un'istanza di DayAgenda creando nuovi TaskBlock
   * con UUID freschi (così ogni giornata resta indipendente).
   */
  applyTo(agenda, { replaceExisting = true } = {}) {
    if (replaceExisting) {
      agenda.blocks = [];
    }

    const createdBlocks = [];
    for (const templateBlock of this.blocks) {
      const created = agenda.addBlock({
        title: templateBlock.title,
        startTime: templateBlock.startTime,
        endTime: templateBlock.endTime,
        category: templateBlock.category ?? TASK_CATEGORIES.FOCUS,
        isPriority: Boolean(templateBlock.isPriority),
        notes: templateBlock.notes ?? '',
      });
      createdBlocks.push(created);
    }

    return createdBlocks;
  }

  /**
   * Metodo Factory: trasforma i blocchi della giornata corrente in un nuovo
   * DayTemplate personalizzato pronto per essere salvato su Supabase!
   */
  static fromDayAgenda(agenda, { name, description = '' }) {
    if (!agenda || agenda.blocks.length === 0) {
      throw new Error('Aggiungi almeno un blocco alla giornata prima di salvarla come template.');
    }

    const templateBlocks = agenda.blocks.map((block) => ({
      title: block.title,
      startTime: block.startTime,
      endTime: block.endTime,
      category: block.category,
      isPriority: block.isPriority,
      notes: block.notes,
    }));

    return new DayTemplate({
      name,
      description: description || `Creato dalla giornata del ${agenda.date}`,
      blocks: templateBlocks,
      isCustom: true,
    });
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      description: this.description,
      blocks: this.blocks,
      isCustom: this.isCustom,
    };
  }

  static fromJSON(raw) {
    return new DayTemplate(raw);
  }
}

/**
 * Template predefiniti di sistema (sempre disponibili, non eliminabili).
 */
export const DEFAULT_TEMPLATES = Object.freeze([
  new DayTemplate({
    id: 'weekday',
    name: 'Feriale',
    description: 'Deep work mattutino, lavoro operativo, allenamento e chiusura serale.',
    isCustom: false,
    blocks: [
      { title: 'Routine mattutina + Mobilità', startTime: '06:30', endTime: '07:30', category: TASK_CATEGORIES.HEALTH },
      { title: 'Deep Work — Blocco #1', startTime: '08:30', endTime: '11:00', category: TASK_CATEGORIES.FOCUS, isPriority: true },
      { title: 'Email & Operatività', startTime: '11:15', endTime: '12:30', category: TASK_CATEGORIES.ADMIN },
      { title: 'Pranzo + Pausa senza schermi', startTime: '13:00', endTime: '14:00', category: TASK_CATEGORIES.HEALTH },
      { title: 'Progetti / Riunioni', startTime: '14:30', endTime: '17:00', category: TASK_CATEGORIES.WORK, isPriority: true },
      { title: 'Allenamento', startTime: '18:00', endTime: '19:15', category: TASK_CATEGORIES.HEALTH, isPriority: true },
      { title: 'Revisione giornata & Lettura', startTime: '21:30', endTime: '22:15', category: TASK_CATEGORIES.PERSONAL },
    ],
  }),
  new DayTemplate({
    id: 'weekend',
    name: 'Weekend',
    description: 'Ritmo disteso: sport, progetto personale, tempo libero e pianificazione.',
    isCustom: false,
    blocks: [
      { title: 'Colazione lenta & Caffè', startTime: '08:00', endTime: '09:00', category: TASK_CATEGORIES.PERSONAL },
      { title: 'Allenamento lungo / Aria aperta', startTime: '09:30', endTime: '11:00', category: TASK_CATEGORIES.HEALTH, isPriority: true },
      { title: 'Progetto personale / Studio', startTime: '11:30', endTime: '13:00', category: TASK_CATEGORIES.FOCUS, isPriority: true },
      { title: 'Tempo libero / Uscita', startTime: '15:00', endTime: '18:30', category: TASK_CATEGORIES.PERSONAL },
      { title: 'Pianificazione settimana', startTime: '19:00', endTime: '19:45', category: TASK_CATEGORIES.ADMIN, isPriority: true },
    ],
  }),
]);
