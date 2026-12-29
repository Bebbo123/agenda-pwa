/**
 * DayTemplate.js
 * -----------------------------------------------------------------------------
 * Modella un template giornaliero riutilizzabile (es. "Feriale", "Weekend").
 * Con un solo tap permette di popolare una giornata vuota (o sostituirla)
 * con una routine già strutturata.
 */

import { TASK_CATEGORIES } from './TaskBlock.js';

export class DayTemplate {
  constructor({ id, name, description = '', blocks = [] }) {
    if (!id || !name) {
      throw new Error('Un DayTemplate richiede almeno id e name.');
    }
    this.id = id;
    this.name = name;
    this.description = description;
    this.blocks = blocks; // Lista di configurazioni { title, startTime, endTime, category, isPriority }
  }

  /**
   * Applica questo template a un'istanza di DayAgenda.
   * @param {import('./DayAgenda.js').DayAgenda} agenda
   * @param {Object} options
   * @param {boolean} options.replaceExisting - Se true svuota prima la giornata
   */
  applyTo(agenda, { replaceExisting = true } = {}) {
    if (replaceExisting) {
      agenda.blocks = [];
    }

    const createdBlocks = [];
    for (const templateBlock of this.blocks) {
      // Creiamo un NUOVO blocco (senza id) così ogni giornata ha i propri UUID univoci
      const created = agenda.addBlock({
        title: templateBlock.title,
        startTime: templateBlock.startTime,
        endTime: templateBlock.endTime,
        category: templateBlock.category ?? TASK_CATEGORIES.FOCUS,
        isPriority: Boolean(templateBlock.isPriority),
      });
      createdBlocks.push(created);
    }

    return createdBlocks;
  }
}

/**
 * Template pronti all'uso per iniziare subito (nello Step 3 potremo anche
 * salvarne di personalizzati su Supabase).
 */
export const DEFAULT_TEMPLATES = Object.freeze([
  new DayTemplate({
    id: 'weekday',
    name: 'Feriale',
    description: 'Deep work mattutino, lavoro operativo, allenamento e chiusura serale.',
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
    blocks: [
      { title: 'Colazione lenta & Caffè', startTime: '08:00', endTime: '09:00', category: TASK_CATEGORIES.PERSONAL },
      { title: 'Allenamento lungo / Aria aperta', startTime: '09:30', endTime: '11:00', category: TASK_CATEGORIES.HEALTH, isPriority: true },
      { title: 'Progetto personale / Studio', startTime: '11:30', endTime: '13:00', category: TASK_CATEGORIES.FOCUS, isPriority: true },
      { title: 'Tempo libero / Uscita', startTime: '15:00', endTime: '18:30', category: TASK_CATEGORIES.PERSONAL },
      { title: 'Pianificazione settimana', startTime: '19:00', endTime: '19:45', category: TASK_CATEGORIES.ADMIN, isPriority: true },
    ],
  }),
]);
