/**
 * OfflineQueue.js
 * -----------------------------------------------------------------------------
 * Gestisce una coda persistente di operazioni Cloud non ancora inviate a Supabase.
 *
 * Principio OOP applicato: PERSISTENZA E RESILIENZA ISOLATE.
 * Quando su iPhone cade la linea (es. in metro o in aereo), le modifiche non vanno
 * perse: vengono salvate in `localStorage` e spedite in ordine cronologico (FIFO)
 * appena torna la connessione.
 *
 * Caratteristica chiave — COALESCING (deduplicazione intelligente):
 * - Se modifichi 5 volte lo stesso blocco offline, in coda resta solo l'ultima
 *   versione (evitando 5 richieste inutili al rientro online).
 * - Se crei un blocco offline e poi lo elimini prima di tornare online,
 *   l'operazione viene rimossa completamente dalla coda (zero traffico sprecato!).
 */

import { TaskBlock } from '../models/TaskBlock.js';
import { QuickNote } from '../models/QuickNote.js';
import { DayTemplate } from '../models/DayTemplate.js';
import { DailyReview } from '../models/DailyReview.js';

export const OFFLINE_QUEUE_STORAGE_KEY = 'agenda_pwa_offline_queue_v1';

export const OFFLINE_OPERATIONS = Object.freeze({
  UPSERT_BLOCK: 'upsert_block',
  DELETE_BLOCK: 'delete_block',
  UPSERT_NOTE: 'upsert_note',
  DELETE_NOTE: 'delete_note',
  UPSERT_TEMPLATE: 'upsert_template',
  DELETE_TEMPLATE: 'delete_template',
  UPSERT_REVIEW: 'upsert_review',
});

const VALID_OPERATIONS = new Set(Object.values(OFFLINE_OPERATIONS));

export class OfflineQueue {
  /**
   * @param {string} storageKey - Chiave usata in localStorage per persistere la coda
   */
  constructor(storageKey = OFFLINE_QUEUE_STORAGE_KEY) {
    this.storageKey = storageKey;
    this.items = [];
    this.isFlushing = false;
    this.load();
  }

  // ===========================================================================
  // LETTURA / SCRITTURA SU LOCALSTORAGE
  // ===========================================================================

  /** Carica le operazioni salvate in localStorage (sopravvivono alla chiusura iOS). */
  load() {
    try {
      const raw = window.localStorage.getItem(this.storageKey);
      if (!raw) {
        this.items = [];
        return;
      }
      const parsed = JSON.parse(raw);
      this.items = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn('[OfflineQueue] Impossibile leggere localStorage:', error);
      this.items = [];
    }
  }

  /** Salva la coda corrente su localStorage. */
  save() {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(this.items));
    } catch (error) {
      console.warn('[OfflineQueue] Impossibile scrivere su localStorage:', error);
    }
  }

  // ===========================================================================
  // ACCODAMENTO E COALESCING (DEDUPLICAZIONE)
  // ===========================================================================

  /**
   * Aggiunge un'operazione in coda applicando il coalescing per `entityKey`.
   *
   * @param {string} type - Uno dei valori di OFFLINE_OPERATIONS
   * @param {string} entityKey - Chiave univoca entità (es. "block:<uuid>" o "note:<uuid>")
   * @param {Object} payload - Dati serializzabili necessari al CloudStorageService
   * @param {Object} [options]
   * @param {boolean} [options.createdOffline=false] - True se l'entità è nata offline
   */
  enqueue(type, entityKey, payload, { createdOffline = false } = {}) {
    if (!VALID_OPERATIONS.has(type)) {
      throw new Error(`Tipo operazione offline non valido: "${type}".`);
    }
    if (!entityKey || typeof entityKey !== 'string') {
      throw new Error('OfflineQueue.enqueue richiede una entityKey valida.');
    }

    const existingIndex = this.items.findIndex((item) => item.entityKey === entityKey);
    const now = Date.now();

    if (existingIndex !== -1) {
      const existing = this.items[existingIndex];
      const isNewDelete =
        type === OFFLINE_OPERATIONS.DELETE_BLOCK ||
        type === OFFLINE_OPERATIONS.DELETE_NOTE ||
        type === OFFLINE_OPERATIONS.DELETE_TEMPLATE;
      const isExistingUpsert =
        existing.type === OFFLINE_OPERATIONS.UPSERT_BLOCK ||
        existing.type === OFFLINE_OPERATIONS.UPSERT_NOTE ||
        existing.type === OFFLINE_OPERATIONS.UPSERT_TEMPLATE;

      // Caso 1: entità creata offline e poi eliminata prima di sincronizzare -> annulla tutto!
      if (isExistingUpsert && isNewDelete && existing.createdOffline) {
        this.items.splice(existingIndex, 1);
        this.save();
        return null;
      }

      // Caso 2: più modifiche consecutive (o upsert seguito da delete di entità già nel cloud)
      // Manteniamo l'operazione più recente aggiornando payload e timestamp.
      const updatedItem = {
        id: existing.id,
        type,
        entityKey,
        timestamp: now,
        retryCount: 0,
        payload,
        createdOffline: isNewDelete ? false : Boolean(existing.createdOffline || createdOffline),
      };

      // Spostiamo l'operazione aggiornata in fondo per rispettare l'ordine cronologico
      this.items.splice(existingIndex, 1);
      this.items.push(updatedItem);
      this.save();
      return updatedItem;
    }

    const newItem = {
      id: TaskBlock.generateId(),
      type,
      entityKey,
      timestamp: now,
      retryCount: 0,
      payload,
      createdOffline: Boolean(createdOffline),
    };

    this.items.push(newItem);
    this.save();
    return newItem;
  }

  // ===========================================================================
  // INVIO IN ORDINE FIFO VERSO SUPABASE
  // ===========================================================================

  /**
   * Svuota la coda inviando le operazioni in ordine FIFO (First-In, First-Out).
   * Se una richiesta fallisce (es. la rete cade di nuovo a metà), incrementa
   * `retryCount`, salva lo stato e si ferma preservando l'ordine delle modifiche.
   *
   * @param {import('./CloudStorageService.js').CloudStorageService} cloudStorageService
   * @returns {Promise<{ flushedCount: number, remainingCount: number, error: Error|null }>}
   */
  async flush(cloudStorageService) {
    if (this.isFlushing || this.items.length === 0) {
      return {
        flushedCount: 0,
        remainingCount: this.items.length,
        error: null,
      };
    }

    this.isFlushing = true;
    let flushedCount = 0;

    try {
      while (this.items.length > 0) {
        const current = this.items[0];
        try {
          await this.executeOperation(current, cloudStorageService);
          // Operazione riuscita: rimuoviamo dalla testa della coda e persistiamo subito
          this.items.shift();
          flushedCount += 1;
          this.save();
        } catch (error) {
          // Errore di rete o server: incrementiamo retryCount e interrompiamo il flush FIFO
          current.retryCount = (current.retryCount ?? 0) + 1;
          this.save();
          return {
            flushedCount,
            remainingCount: this.items.length,
            error,
          };
        }
      }

      return {
        flushedCount,
        remainingCount: 0,
        error: null,
      };
    } finally {
      this.isFlushing = false;
    }
  }

  /**
   * Esegue una singola operazione traducendo il payload JSON nelle nostre Classi OOP
   * prima di chiamare `CloudStorageService`.
   */
  async executeOperation(item, cloudStorageService) {
    switch (item.type) {
      case OFFLINE_OPERATIONS.UPSERT_BLOCK: {
        const block = TaskBlock.fromJSON(item.payload.block);
        await cloudStorageService.saveBlock(item.payload.agendaDate, block);
        return;
      }
      case OFFLINE_OPERATIONS.DELETE_BLOCK: {
        await cloudStorageService.deleteBlock(item.payload.blockId);
        return;
      }
      case OFFLINE_OPERATIONS.UPSERT_NOTE: {
        const note = QuickNote.fromJSON(item.payload.note);
        await cloudStorageService.saveQuickNote(note);
        return;
      }
      case OFFLINE_OPERATIONS.DELETE_NOTE: {
        await cloudStorageService.deleteQuickNote(item.payload.noteId);
        return;
      }
      case OFFLINE_OPERATIONS.UPSERT_TEMPLATE: {
        const tpl = DayTemplate.fromJSON(item.payload.template);
        await cloudStorageService.saveCustomTemplate(tpl);
        return;
      }
      case OFFLINE_OPERATIONS.DELETE_TEMPLATE: {
        await cloudStorageService.deleteCustomTemplate(item.payload.templateId);
        return;
      }
      case OFFLINE_OPERATIONS.UPSERT_REVIEW: {
        const review = DailyReview.fromJSON(item.payload.review);
        await cloudStorageService.saveDailyReview(review);
        return;
      }
      default:
        throw new Error(`Operazione offline sconosciuta: "${item.type}".`);
    }
  }

  // ===========================================================================
  // UTILITY DI ISPEZIONE E PULIZIA
  // ===========================================================================

  /** Numero di operazioni ancora in attesa di sincronizzazione. */
  getPendingCount() {
    return this.items.length;
  }

  /** Svuota completamente la coda (es. al logout dell'utente). */
  clear() {
    this.items = [];
    this.save();
  }

  /** Restituisce una copia serializzabile della coda (utile per debug in Console). */
  toJSON() {
    return this.items.map((item) => ({
      id: item.id,
      type: item.type,
      entityKey: item.entityKey,
      timestamp: item.timestamp,
      retryCount: item.retryCount,
      payload: item.payload,
    }));
  }
}
