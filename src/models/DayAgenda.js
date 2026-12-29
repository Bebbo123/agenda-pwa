/**
 * DayAgenda.js
 * -----------------------------------------------------------------------------
 * Rappresenta un'INTERA GIORNATA dell'agenda.
 *
 * Principio OOP applicato: INFORMATION EXPERT ("chi possiede i dati fa le operazioni
 * su quei dati"). Poiché DayAgenda custodisce la lista di tutti i TaskBlock del giorno,
 * è lei l'esperta che controlla le sovrapposizioni, mantiene l'ordine cronologico,
 * gestisce le Top 3 Priorità e calcola le statistiche di completamento.
 */

import { TaskBlock, TASK_STATUSES } from './TaskBlock.js';

export const MAX_TOP_PRIORITIES = 3;

export class DayAgenda {
  /**
   * @param {string} date - Data della giornata in formato ISO "YYYY-MM-DD"
   * @param {Array<TaskBlock|Object>} initialBlocks - Eventuali blocchi già presenti
   */
  constructor(date = DayAgenda.getTodayISO(), initialBlocks = []) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error(`Data "${date}" non valida. Usa il formato YYYY-MM-DD (es. "2026-12-29").`);
    }

    this.date = date;
    this.blocks = [];

    // Carichiamo gli eventuali blocchi iniziali passando da addBlock(),
    // così vengono tutti validati e ordinati fin da subito.
    for (const blockData of initialBlocks) {
      this.addBlock(blockData);
    }
  }

  /** Restituisce la data locale odierna nel formato "YYYY-MM-DD". */
  static getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  // --- GESTIONE BLOCCHI ------------------------------------------------------

  /**
   * Controlla se `candidateBlock` si sovrappone con uno dei blocchi già in agenda.
   * Restituisce il blocco in conflitto, oppure `null` se lo spazio è libero.
   *
   * @param {TaskBlock} candidateBlock
   * @param {string|null} ignoreId - Utile quando modifichi un blocco già esistente
   */
  findOverlap(candidateBlock, ignoreId = null) {
    return (
      this.blocks.find(
        (existing) => existing.id !== ignoreId && existing.overlapsWith(candidateBlock)
      ) || null
    );
  }

  /** Versione booleana (true/false) per leggere il codice in modo più naturale. */
  hasOverlap(candidateBlock, ignoreId = null) {
    return this.findOverlap(candidateBlock, ignoreId) !== null;
  }

  /**
   * Aggiunge un nuovo blocco alla giornata.
   * Accetta sia un'istanza di TaskBlock sia un oggetto semplice `{ title, startTime, ... }`.
   */
  addBlock(blockInput, { allowOverlap = false } = {}) {
    const block =
      blockInput instanceof TaskBlock ? blockInput : new TaskBlock(blockInput);

    // 1. Controllo sovrapposizioni
    if (!allowOverlap) {
      const conflict = this.findOverlap(block);
      if (conflict) {
        throw new Error(
          `Sovrapposizione oraria! "${block.title}" (${block.startTime}-${block.endTime}) ` +
            `si scontra con "${conflict.title}" (${conflict.startTime}-${conflict.endTime}).`
        );
      }
    }

    // 2. Controllo limite Top 3 Priorità
    if (block.isPriority && this.getTopPriorities().length >= MAX_TOP_PRIORITIES) {
      throw new Error(
        `Hai già raggiunto il massimo di ${MAX_TOP_PRIORITIES} priorità per questa giornata.`
      );
    }

    this.blocks.push(block);
    this.sortBlocks();
    return block;
  }

  /** Cerca un blocco tramite il suo id. Restituisce il TaskBlock o null. */
  getBlockById(id) {
    return this.blocks.find((block) => block.id === id) || null;
  }

  /**
   * Aggiorna un blocco esistente creando prima una versione validata e
   * verificando che non si sovrapponga ad altri blocchi (ignorando se stesso).
   */
  updateBlock(id, updates, { allowOverlap = false } = {}) {
    const existing = this.getBlockById(id);
    if (!existing) throw new Error(`Nessun blocco trovato con id "${id}".`);

    const updated = new TaskBlock({
      ...existing.toJSON(),
      ...updates,
      id: existing.id,
    });

    if (!allowOverlap) {
      const conflict = this.findOverlap(updated, existing.id);
      if (conflict) {
        throw new Error(
          `Sovrapposizione oraria! "${updated.title}" (${updated.startTime}-${updated.endTime}) ` +
            `si scontra con "${conflict.title}" (${conflict.startTime}-${conflict.endTime}).`
        );
      }
    }

    // Se sta diventando prioritario ora, controlla il limite Top 3
    if (!existing.isPriority && updated.isPriority && this.getTopPriorities().length >= MAX_TOP_PRIORITIES) {
      throw new Error(
        `Hai già raggiunto il massimo di ${MAX_TOP_PRIORITIES} priorità per questa giornata.`
      );
    }

    const index = this.blocks.findIndex((b) => b.id === id);
    this.blocks[index] = updated;
    this.sortBlocks();
    return updated;
  }

  /** Somma i minuti pianificati in tutta la giornata. */
  getTotalPlannedMinutes() {
    return this.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  }

  /**
   * Sposta un blocco esistente di `deltaMinutes` (es. -15 / +15) verificando
   * che non vada in sovrapposizione con altri blocchi della giornata.
   */
  shiftBlock(id, deltaMinutes) {
    const existing = this.getBlockById(id);
    if (!existing) throw new Error(`Nessun blocco trovato con id "${id}".`);

    const shifted = existing.shiftedBy(deltaMinutes);
    return this.updateBlock(id, {
      startTime: shifted.startTime,
      endTime: shifted.endTime,
    });
  }

  /**
   * Estende o riduce la durata di un blocco esistente di `deltaMinutes` (±15 min)
   * verificando che non invada il blocco successivo.
   */
  resizeBlock(id, deltaMinutes) {
    const existing = this.getBlockById(id);
    if (!existing) throw new Error(`Nessun blocco trovato con id "${id}".`);

    const resized = existing.resizedBy(deltaMinutes);
    return this.updateBlock(id, { endTime: resized.endTime });
  }

  /**
   * Trova il primo slot orario libero in questa giornata per un blocco di
   * `durationMinutes` minuti (usato da "Rimanda a domani").
   * Prova prima `preferredStartTime` (es. stessa ora di oggi) e poi scansiona
   * la timeline a passi di 15 minuti dalle 05:00 alle 23:00.
   *
   * @returns {{ startTime: string, endTime: string } | null}
   */
  findFirstFreeSlot(durationMinutes, preferredStartTime = '09:00', { minHour = 5, maxHour = 23 } = {}) {
    const minMinutes = minHour * 60;
    const maxMinutes = maxHour * 60;
    const preferredStart = TaskBlock.timeToMinutes(preferredStartTime);

    const isSlotFree = (candidateStart) => {
      const candidateEnd = candidateStart + durationMinutes;
      if (candidateStart < minMinutes || candidateEnd > maxMinutes) return false;
      const probe = new TaskBlock({
        title: '__probe__',
        startTime: TaskBlock.minutesToTime(candidateStart),
        endTime: TaskBlock.minutesToTime(candidateEnd),
      });
      return !this.hasOverlap(probe);
    };

    // 1. Tentativo preferito: stessa fascia oraria di origine
    if (!Number.isNaN(preferredStart) && isSlotFree(preferredStart)) {
      return {
        startTime: TaskBlock.minutesToTime(preferredStart),
        endTime: TaskBlock.minutesToTime(preferredStart + durationMinutes),
      };
    }

    // 2. Scansione ordinata a passi di 15 minuti (dalle 08:00 prima, poi 05:00-08:00)
    const scanOrder = [];
    for (let m = Math.max(minMinutes, 8 * 60); m + durationMinutes <= maxMinutes; m += 15) {
      scanOrder.push(m);
    }
    for (let m = minMinutes; m < Math.min(8 * 60, maxMinutes); m += 15) {
      scanOrder.push(m);
    }

    for (const startMin of scanOrder) {
      if (isSlotFree(startMin)) {
        return {
          startTime: TaskBlock.minutesToTime(startMin),
          endTime: TaskBlock.minutesToTime(startMin + durationMinutes),
        };
      }
    }

    return null;
  }

  /** Filtra i blocchi per testo su titolo o note (ricerca rapida). */
  searchBlocks(query) {
    const normalized = typeof query === 'string' ? query.trim().toLowerCase() : '';
    if (!normalized) return this.blocks;
    return this.blocks.filter(
      (b) =>
        b.title.toLowerCase().includes(normalized) ||
        b.notes.toLowerCase().includes(normalized)
    );
  }

  /** Rimuove un blocco tramite il suo id. Restituisce true se trovato ed eliminato. */
  removeBlock(id) {
    const initialLength = this.blocks.length;
    this.blocks = this.blocks.filter((block) => block.id !== id);
    return this.blocks.length < initialLength;
  }

  /** Mantiene la timeline sempre ordinata cronologicamente dall'alba alla sera. */
  sortBlocks() {
    this.blocks.sort((a, b) => a.startMinutes - b.startMinutes);
  }

  // --- AZIONI SUI BLOCCHI ----------------------------------------------------

  toggleBlockDone(id) {
    const block = this.getBlockById(id);
    if (!block) throw new Error(`Nessun blocco trovato con id "${id}".`);
    return block.toggleDone();
  }

  cycleBlockStatus(id) {
    const block = this.getBlockById(id);
    if (!block) throw new Error(`Nessun blocco trovato con id "${id}".`);
    return block.cycleStatus();
  }

  // --- TOP 3 PRIORITÀ --------------------------------------------------------

  /** Restituisce l'array dei blocchi contrassegnati come priorità della giornata. */
  getTopPriorities() {
    return this.blocks.filter((block) => block.isPriority);
  }

  /**
   * Attiva o disattiva un blocco tra le Top 3 Priorità, rispettando il limite di 3.
   */
  togglePriority(id) {
    const block = this.getBlockById(id);
    if (!block) throw new Error(`Nessun blocco trovato con id "${id}".`);

    // Se la stiamo attivando, verifichiamo che ci sia ancora posto nelle Top 3
    if (!block.isPriority && this.getTopPriorities().length >= MAX_TOP_PRIORITIES) {
      throw new Error(
        `Puoi avere al massimo ${MAX_TOP_PRIORITIES} priorità. Rimuovine una prima di aggiungerne un'altra.`
      );
    }

    block.isPriority = !block.isPriority;
    return block.isPriority;
  }

  // --- FILTRI ----------------------------------------------------------------

  filterByStatus(status) {
    return this.blocks.filter((block) => block.status === status);
  }

  filterByCategory(category) {
    return this.blocks.filter((block) => block.category === category);
  }

  /** Restituisce solo i blocchi ancora attivi (da fare + in corso). */
  getActiveBlocks() {
    return this.blocks.filter((block) => block.isActive);
  }

  // --- STATISTICHE GIORNALIERE -----------------------------------------------

  /**
   * Calcola i numeri per l'header dell'agenda, seguendo la regola che hai scelto:
   * - completamento sul totale (es. "2 su 4 completate" -> 50%)
   * - contatori separati per blocchi attivi (da fare / in corso) e non attivi (completati / saltati).
   */
  getStats() {
    const total = this.blocks.length;
    const done = this.blocks.filter((b) => b.isDone).length;
    const skipped = this.blocks.filter((b) => b.isSkipped).length;
    const todo = this.blocks.filter((b) => b.status === TASK_STATUSES.TODO).length;
    const inProgress = this.blocks.filter((b) => b.status === TASK_STATUSES.IN_PROGRESS).length;

    const active = todo + inProgress;       // Ancora da portare a termine
    const inactive = done + skipped;        // Chiusi (fatti oppure saltati)

    const completionPercent = total === 0 ? 0 : Math.round((done / total) * 100);

    return {
      total,
      done,
      active,
      inactive,
      todo,
      inProgress,
      skipped,
      completionPercent,
      summaryLabel: `${done} su ${total} completate`,
    };
  }
}
