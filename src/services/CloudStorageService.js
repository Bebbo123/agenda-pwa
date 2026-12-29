/**
 * CloudStorageService.js
 * -----------------------------------------------------------------------------
 * Isola TUTTA la comunicazione con Supabase (Autenticazione + Database PostgreSQL).
 *
 * Principio OOP applicato: INCAPSULAMENTO DELL'INFRASTRUTTURA (Repository/Service).
 * - I modelli (`TaskBlock`, `DayAgenda`) NON sanno che esiste Supabase.
 * - La UI (`AgendaUI`) NON sa che esiste Supabase.
 * - Questa classe traduce tra il formato delle tabelle SQL (`snake_case`) e
 *   le nostre Classi OOP (`camelCase`), gestendo tutte le chiamate asincrone (`async/await`).
 */

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { TaskBlock } from '../models/TaskBlock.js';
import { QuickNote } from '../models/QuickNote.js';

export class CloudStorageService {
  constructor() {
    this.client = supabase;
  }

  /** Dice all'app se le credenziali di Supabase sono state inserite in supabaseClient.js. */
  get isConfigured() {
    return isSupabaseConfigured() && this.client !== null;
  }

  // ===========================================================================
  // 1. AUTENTICAZIONE (stesso account su iPhone e PC)
  // ===========================================================================

  /** Recupera l'utente attualmente loggato (se c'è una sessione salvata nel browser). */
  async getCurrentUser() {
    if (!this.isConfigured) return null;
    const { data, error } = await this.client.auth.getUser();
    if (error) return null;
    return data.user ?? null;
  }

  /** Registra un nuovo account con email e password. */
  async signUp(email, password) {
    this.ensureConfigured();
    const { data, error } = await this.client.auth.signUp({ email, password });
    if (error) throw new Error(this.translateAuthError(error.message));
    return data;
  }

  /** Effettua il login con email e password. */
  async signIn(email, password) {
    this.ensureConfigured();
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw new Error(this.translateAuthError(error.message));
    return data.user;
  }

  /** Scollega l'account dal dispositivo corrente. */
  async signOut() {
    if (!this.isConfigured) return;
    const { error } = await this.client.auth.signOut();
    if (error) throw new Error(error.message);
  }

  /**
   * Ascolta i cambi di stato login/logout (es. se il token scade o si rinfresca).
   */
  onAuthStateChange(callback) {
    if (!this.isConfigured) return () => {};
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      callback(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }

  // ===========================================================================
  // 2. SINCRONIZZAZIONE BLOCCHI ORARI (CRUD su `task_blocks`)
  // ===========================================================================

  /**
   * Carica tutti i blocchi di un intervallo di date (es. l'intera settimana Lun-Dom)
   * in UNA sola richiesta di rete, restituendo una mappa { "YYYY-MM-DD": TaskBlock[] }.
   */
  async loadBlocksForRange(startDate, endDate) {
    const user = await this.requireUser();

    const { data, error } = await this.client
      .from('task_blocks')
      .select('*')
      .eq('user_id', user.id)
      .gte('agenda_date', startDate)
      .lte('agenda_date', endDate)
      .order('start_time', { ascending: true });

    if (error) throw new Error(`Errore nel caricamento blocchi: ${error.message}`);

    const blocksByDate = new Map();
    for (const row of data) {
      const block = this.rowToTaskBlock(row);
      if (!blocksByDate.has(row.agenda_date)) {
        blocksByDate.set(row.agenda_date, []);
      }
      blocksByDate.get(row.agenda_date).push(block);
    }

    return blocksByDate;
  }

  /**
   * Salva un blocco (creazione O modifica).
   * Usiamo `upsert` (UPdate + inSERT): se quell'id esiste già aggiorna la riga,
   * altrimenti ne inserisce una nuova. Un solo metodo pulito per entrambi i casi!
   */
  async saveBlock(agendaDate, taskBlock) {
    const user = await this.requireUser();
    const row = this.taskBlockToRow(user.id, agendaDate, taskBlock);

    const { error } = await this.client
      .from('task_blocks')
      .upsert(row, { onConflict: 'id' });

    if (error) throw new Error(`Errore nel salvataggio blocco: ${error.message}`);
  }

  /**
   * Sostituisce tutti i blocchi di una specifica giornata (usato dai Template rapidi).
   */
  async replaceDayBlocks(agendaDate, taskBlocks) {
    const user = await this.requireUser();

    // 1. Elimina i vecchi blocchi di quel giorno
    const { error: deleteError } = await this.client
      .from('task_blocks')
      .delete()
      .eq('user_id', user.id)
      .eq('agenda_date', agendaDate);

    if (deleteError) throw new Error(`Errore pulizia giornata: ${deleteError.message}`);

    if (taskBlocks.length === 0) return;

    // 2. Inserisce tutti i nuovi blocchi del template in una sola query
    const rows = taskBlocks.map((block) => this.taskBlockToRow(user.id, agendaDate, block));
    const { error: insertError } = await this.client
      .from('task_blocks')
      .insert(rows);

    if (insertError) throw new Error(`Errore salvataggio template: ${insertError.message}`);
  }

  /** Elimina un singolo blocco dal database cloud. */
  async deleteBlock(blockId) {
    const user = await this.requireUser();

    const { error } = await this.client
      .from('task_blocks')
      .delete()
      .eq('user_id', user.id)
      .eq('id', blockId);

    if (error) throw new Error(`Errore eliminazione blocco: ${error.message}`);
  }

  // ===========================================================================
  // 3. SINCRONIZZAZIONE QUICK CAPTURE (CRUD su `quick_notes`)
  // ===========================================================================

  async loadQuickNotes() {
    const user = await this.requireUser();

    const { data, error } = await this.client
      .from('quick_notes')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) throw new Error(`Errore caricamento appunti: ${error.message}`);

    return data.map(
      (row) =>
        new QuickNote({
          id: row.id,
          text: row.text,
          createdAt: row.created_at,
        })
    );
  }

  async saveQuickNote(quickNote) {
    const user = await this.requireUser();

    const { error } = await this.client.from('quick_notes').upsert(
      {
        id: quickNote.id,
        user_id: user.id,
        text: quickNote.text,
        created_at: quickNote.createdAt,
      },
      { onConflict: 'id' }
    );

    if (error) throw new Error(`Errore salvataggio appunto: ${error.message}`);
  }

  async deleteQuickNote(noteId) {
    const user = await this.requireUser();

    const { error } = await this.client
      .from('quick_notes')
      .delete()
      .eq('user_id', user.id)
      .eq('id', noteId);

    if (error) throw new Error(`Errore eliminazione appunto: ${error.message}`);
  }

  // ===========================================================================
  // 4. TRADUTTORI PRIVATI (Mapping SQL snake_case <-> OOP camelCase)
  // ===========================================================================

  taskBlockToRow(userId, agendaDate, block) {
    return {
      id: block.id,
      user_id: userId,
      agenda_date: agendaDate,
      title: block.title,
      start_time: block.startTime,
      end_time: block.endTime,
      category: block.category,
      status: block.status,
      is_priority: block.isPriority,
      notes: block.notes,
      updated_at: new Date().toISOString(),
    };
  }

  rowToTaskBlock(row) {
    return TaskBlock.fromJSON({
      id: row.id,
      title: row.title,
      startTime: row.start_time,
      endTime: row.end_time,
      category: row.category,
      status: row.status,
      isPriority: row.is_priority,
      notes: row.notes ?? '',
    });
  }

  ensureConfigured() {
    if (!this.isConfigured) {
      throw new Error(
        'Supabase non è ancora configurato. Inserisci URL e Anon Key in src/services/supabaseClient.js.'
      );
    }
  }

  async requireUser() {
    this.ensureConfigured();
    const user = await this.getCurrentUser();
    if (!user) {
      throw new Error('Devi accedere al tuo account per sincronizzare i dati nel cloud.');
    }
    return user;
  }

  translateAuthError(message) {
    if (message.includes('Invalid login credentials')) {
      return 'Email o password non corretti.';
    }
    if (message.includes('Email not confirmed')) {
      return 'Conferma prima la tua email dal link ricevuto da Supabase.';
    }
    if (message.includes('Password should be at least')) {
      return 'La password deve avere almeno 6 caratteri.';
    }
    return message;
  }
}
