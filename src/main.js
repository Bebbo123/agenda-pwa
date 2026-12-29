/**
 * main.js
 * -----------------------------------------------------------------------------
 * Il "Direttore d'orchestra" (Controller) dell'applicazione.
 *
 * Collega tutti i pilastri dell'architettura OOP:
 * 1. Modelli OOP (`DayAgenda`, `TaskBlock`, `QuickNote`, `DayTemplate`, `WeeklyStats`)
 * 2. Interfaccia (`AgendaUI`)
 * 3. Infrastruttura (`CloudStorageService`, `OfflineQueue`, `PwaService`)
 *
 * Pattern usati:
 * - OPTIMISTIC UI: aggiorniamo subito i modelli e lo schermo (0 ms di attesa).
 * - OFFLINE-FIRST QUEUE: se manca la rete o Supabase fallisce temporaneamente,
 *   la modifica finisce in `OfflineQueue` (persistita su localStorage) e viene
 *   inviata in ordine FIFO non appena torna la connessione.
 */

import { DayAgenda } from './models/DayAgenda.js';
import { TASK_CATEGORIES, TASK_STATUSES } from './models/TaskBlock.js';
import { QuickNote } from './models/QuickNote.js';
import { DEFAULT_TEMPLATES } from './models/DayTemplate.js';
import { WeeklyStats } from './models/WeeklyStats.js';
import { AgendaUI } from './ui/AgendaUI.js';
import { CloudStorageService } from './services/CloudStorageService.js';
import { OfflineQueue, OFFLINE_OPERATIONS } from './services/OfflineQueue.js';
import { PwaService } from './services/PwaService.js';

class AgendaApp {
  constructor() {
    this.currentDate = DayAgenda.getTodayISO();
    this.agendasByDate = new Map();
    this.quickNotes = [];
    this.templates = DEFAULT_TEMPLATES;

    // Servizi Cloud, Coda Offline e PWA
    this.storage = new CloudStorageService();
    this.offlineQueue = new OfflineQueue();
    this.pwa = new PwaService({
      offlineQueue: this.offlineQueue,
      onOnline: async ({ pendingCount }) => {
        if (!this.currentUser) return;
        if (pendingCount > 0) {
          this.ui.showToast(`Connessione tornata: invio ${pendingCount} modifiche...`);
          await this.flushOfflineQueue();
        } else {
          this.ui.showToast('Connessione tornata — sincronizzo ☁️');
          await this.syncFromCloud();
        }
      },
      onOffline: ({ pendingCount }) => {
        const label =
          pendingCount > 0 ? `Offline (${pendingCount} in coda)` : 'Offline (modalità cache)';
        this.setCloudStatus('offline', label);
        this.ui.showToast('Sei offline: le modifiche verranno accodate localmente');
      },
    });

    this.currentUser = null;
    this.syncState = 'local'; // 'local' | 'syncing' | 'synced' | 'offline' | 'error'

    // Inizializziamo la UI passando tutte le callback delle azioni utente
    this.ui = new AgendaUI({
      onAuthButtonClick: () => this.handleAuthButtonClick(),
      onAuthSubmit: (creds) => this.handleAuthSubmit(creds),
      onShiftDate: (deltaDays) => this.shiftDate(deltaDays),
      onSelectDate: (isoDate) => this.selectDate(isoDate),
      onShiftWeek: (deltaWeeks) => this.shiftWeek(deltaWeeks),
      onSelectCurrentWeek: () => this.selectDate(DayAgenda.getTodayISO()),
      onToggleBlockDone: (id) => this.toggleBlockDone(id),
      onCycleStatus: (id) => this.cycleStatus(id),
      onTogglePriority: (id) => this.togglePriority(id),
      onRequestEditBlock: (id) => this.openEditBlock(id),
      onSaveBlock: (payload) => this.saveBlock(payload),
      onDeleteBlock: (id) => this.deleteBlock(id),
      onAddQuickNote: (text) => this.addQuickNote(text),
      onDeleteQuickNote: (id) => this.deleteQuickNote(id),
      onApplyTemplate: (templateId) => this.applyTemplate(templateId),
    });

    // Avvio PWA (Service Worker + monitor rete) e avvio asincrono Cloud
    this.pwa.init();
    this.init();

    // Aggiorna la linea rossa "Adesso" ogni 60 secondi
    setInterval(() => {
      this.ui.refreshNowIndicator(this.currentDate);
    }, 60_000);

    // Quando riapri l'app su iPhone o torni sulla scheda del PC, svuota eventuale coda e risincronizza
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible' && this.currentUser && this.pwa.isOnline) {
        if (this.offlineQueue.getPendingCount() > 0) {
          await this.flushOfflineQueue();
        } else {
          await this.syncFromCloud();
        }
      }
    });
  }

  /**
   * Inizializzazione asincrona: controlla sessione Supabase, eventuale coda offline
   * rimasta pendente da una sessione precedente e carica la settimana corrente.
   */
  async init() {
    if (!this.storage.isConfigured) {
      this.seedDemoData();
      this.setCloudStatus('local', 'Modalità demo locale');
      this.render();
      return;
    }

    if (!this.pwa.isOnline) {
      const pending = this.offlineQueue.getPendingCount();
      this.setCloudStatus(
        'offline',
        pending > 0 ? `Offline (${pending} in coda)` : 'Offline (modalità cache)'
      );
      this.render();
    } else {
      this.setCloudStatus('syncing', 'Connessione al cloud...');
    }

    this.currentUser = await this.storage.getCurrentUser();

    if (this.currentUser) {
      if (this.pwa.isOnline) {
        // Se ci sono operazioni salvate offline prima della chiusura, le inviamo PRIMA di scaricare
        if (this.offlineQueue.getPendingCount() > 0) {
          await this.flushOfflineQueue();
        } else {
          await this.syncFromCloud();
        }
      } else {
        const pending = this.offlineQueue.getPendingCount();
        this.setCloudStatus(
          'offline',
          pending > 0 ? `Offline (${pending} in coda)` : 'Offline (modalità cache)'
        );
        this.render();
      }
    } else {
      this.seedDemoData();
      this.setCloudStatus('local', 'Non connesso (demo)');
      this.render();
    }

    // Resta in ascolto di eventuali login/logout futuri
    this.storage.onAuthStateChange(async (user) => {
      const previousId = this.currentUser?.id ?? null;
      const nextId = user?.id ?? null;
      if (previousId === nextId) return;

      this.currentUser = user;
      if (user) {
        if (this.offlineQueue.getPendingCount() > 0) {
          await this.flushOfflineQueue();
        } else {
          await this.syncFromCloud();
        }
      } else {
        this.offlineQueue.clear();
        this.agendasByDate.clear();
        this.quickNotes = [];
        this.seedDemoData();
        this.setCloudStatus('local', 'Disconnesso (demo)');
        this.render();
      }
    });
  }

  // ===========================================================================
  // AUTENTICAZIONE, CLOUD SYNC & CODA OFFLINE
  // ===========================================================================

  async handleAuthButtonClick() {
    if (this.currentUser) {
      const ok = window.confirm('Vuoi scollegare il tuo account da questo dispositivo?');
      if (!ok) return;
      this.offlineQueue.clear();
      await this.storage.signOut();
      this.ui.showToast('Account disconnesso');
      return;
    }

    if (!this.storage.isConfigured) {
      this.ui.openAuthModal(
        'Configura prima URL e Anon Key di Supabase dentro src/services/supabaseClient.js.'
      );
      return;
    }

    this.ui.openAuthModal();
  }

  async handleAuthSubmit({ mode, email, password }) {
    if (mode === 'signup') {
      const data = await this.storage.signUp(email, password);
      if (!data.session) {
        return { needsEmailConfirmation: true };
      }
      this.currentUser = data.user;
      await this.syncFromCloud();
      this.ui.showToast('Account creato e connesso! ☁️');
      return { needsEmailConfirmation: false };
    }

    this.currentUser = await this.storage.signIn(email, password);
    if (this.offlineQueue.getPendingCount() > 0) {
      await this.flushOfflineQueue();
    } else {
      await this.syncFromCloud();
    }
    this.ui.showToast('Bentornato! Dati sincronizzati ☁️');
    return { needsEmailConfirmation: false };
  }

  /**
   * Scarica da Supabase i blocchi dell'intera settimana corrente + tutti gli appunti.
   */
  async syncFromCloud() {
    if (!this.currentUser) return;

    if (!this.pwa.isOnline) {
      this.updateOfflineBadge();
      this.render();
      return;
    }

    this.setCloudStatus('syncing', 'Sincronizzazione...');

    try {
      const { startDate, endDate } = this.getWeekBounds(this.currentDate);

      // Promise.all esegue le 2 richieste di rete in parallelo
      const [blocksByDate, notes] = await Promise.all([
        this.storage.loadBlocksForRange(startDate, endDate),
        this.storage.loadQuickNotes(),
      ]);

      for (const dayInfo of this.buildWeekDays()) {
        const dayBlocks = blocksByDate.get(dayInfo.date) ?? [];
        this.agendasByDate.set(dayInfo.date, new DayAgenda(dayInfo.date, dayBlocks));
      }

      this.quickNotes = notes;
      this.setCloudStatus('synced', 'Cloud sincronizzato');
      this.render();
    } catch (error) {
      console.error('Errore syncFromCloud:', error);
      const pending = this.offlineQueue.getPendingCount();
      if (pending > 0 || !this.pwa.isOnline) {
        this.updateOfflineBadge();
      } else {
        this.setCloudStatus('error', 'Errore di rete');
        this.ui.showToast(error.message);
      }
      this.render();
    }
  }

  /**
   * Svuota la OfflineQueue inviando le operazioni in ordine FIFO a Supabase,
   * poi riallinea lo stato locale con `syncFromCloud()`.
   */
  async flushOfflineQueue() {
    if (!this.currentUser || !this.pwa.isOnline) {
      this.updateOfflineBadge();
      return false;
    }

    if (this.offlineQueue.getPendingCount() === 0) {
      return true;
    }

    this.setCloudStatus('syncing', 'Sincronizzazione coda...');
    const result = await this.offlineQueue.flush(this.storage);

    if (result.remainingCount === 0) {
      if (result.flushedCount > 0) {
        this.ui.showToast(
          `Sincronizzate ${result.flushedCount} modifiche offline ☁️`
        );
      }
      await this.syncFromCloud();
      return true;
    }

    console.warn('Flush coda offline interrotto:', result.error);
    this.updateOfflineBadge();
    return false;
  }

  /**
   * Invia un'operazione al Cloud; se siamo offline, se la coda ha già elementi
   * (per preservare l'ordine FIFO) o se la chiamata fallisce per errore di rete,
   * salva l'operazione in `OfflineQueue` senza perdere nulla!
   *
   * @param {Function} cloudAction - Funzione async da eseguire subito quando online
   * @param {Function} enqueueFallback - Funzione che accoda le operazioni in `this.offlineQueue`
   */
  async pushToCloud(cloudAction, enqueueFallback) {
    if (!this.currentUser) return;

    // Se siamo già offline o abbiamo operazioni precedenti in coda, accodiamo per rispettare l'ordine FIFO
    if (!this.pwa.isOnline || this.offlineQueue.getPendingCount() > 0) {
      enqueueFallback();
      this.updateOfflineBadge();

      // Se siamo tornati online nel frattempo, proviamo subito a svuotare la coda
      if (this.pwa.isOnline) {
        await this.flushOfflineQueue();
      }
      return;
    }

    this.setCloudStatus('syncing', 'Salvataggio...');
    try {
      await cloudAction();
      this.setCloudStatus('synced', 'Cloud sincronizzato');
    } catch (error) {
      console.warn('Salvataggio cloud fallito, accodo offline:', error);
      enqueueFallback();
      this.updateOfflineBadge();
      this.ui.showToast(
        `Salvato offline (${this.offlineQueue.getPendingCount()} in coda)`
      );
    }
  }

  updateOfflineBadge() {
    const pending = this.offlineQueue.getPendingCount();
    if (pending > 0) {
      this.setCloudStatus('offline', `Offline (${pending} in coda)`);
    } else if (!this.pwa.isOnline) {
      this.setCloudStatus('offline', 'Offline (modalità cache)');
    } else if (this.currentUser) {
      this.setCloudStatus('synced', 'Cloud sincronizzato');
    }
  }

  setCloudStatus(state, label) {
    this.syncState = state;
    this.ui.renderCloudStatus({ state, label, user: this.currentUser });
  }

  // ===========================================================================
  // DATI & AZIONI DELL'AGENDA
  // ===========================================================================

  getAgenda(isoDate = this.currentDate) {
    if (!this.agendasByDate.has(isoDate)) {
      this.agendasByDate.set(isoDate, new DayAgenda(isoDate));
    }
    return this.agendasByDate.get(isoDate);
  }

  seedDemoData() {
    const todayAgenda = this.getAgenda(this.currentDate);
    if (todayAgenda.blocks.length > 0) return;

    todayAgenda.addBlock({
      title: 'Corsa mattutina + Mobilità',
      startTime: '07:00',
      endTime: '08:00',
      category: TASK_CATEGORIES.HEALTH,
      status: TASK_STATUSES.DONE,
      isPriority: true,
    });
    todayAgenda.addBlock({
      title: 'Deep Work: Studio OOP & Architettura',
      startTime: '09:00',
      endTime: '11:00',
      category: TASK_CATEGORIES.FOCUS,
      status: TASK_STATUSES.DONE,
      isPriority: true,
    });
    todayAgenda.addBlock({
      title: 'Lavoro operativo / Riunione',
      startTime: '14:30',
      endTime: '16:30',
      category: TASK_CATEGORIES.WORK,
      status: TASK_STATUSES.IN_PROGRESS,
      isPriority: true,
    });
    todayAgenda.addBlock({
      title: 'Riordino email & Admin',
      startTime: '17:30',
      endTime: '18:15',
      category: TASK_CATEGORIES.ADMIN,
      status: TASK_STATUSES.SKIPPED,
    });

    this.quickNotes = [
      new QuickNote({ text: 'Prenotare visita dentistica' }),
      new QuickNote({ text: 'Rivedere appunti su Promise e async/await' }),
    ];
  }

  shiftDate(deltaDays) {
    const [year, month, day] = this.currentDate.split('-').map(Number);
    const d = new Date(year, month - 1, day + deltaDays);
    this.selectDate(this.toISODate(d));
  }

  shiftWeek(deltaWeeks) {
    this.shiftDate(deltaWeeks * 7);
  }

  async selectDate(isoDate) {
    const previousWeek = this.getWeekBounds(this.currentDate).startDate;
    this.currentDate = isoDate;
    this.render();

    // Se abbiamo cambiato settimana e siamo loggati online, scarichiamo i blocchi della nuova settimana
    const nextWeek = this.getWeekBounds(isoDate).startDate;
    if (this.currentUser && previousWeek !== nextWeek && this.pwa.isOnline) {
      await this.syncFromCloud();
    }
  }

  toggleBlockDone(id) {
    const agenda = this.getAgenda();
    agenda.toggleBlockDone(id);
    const block = agenda.getBlockById(id);
    this.render();
    this.pushToCloud(
      () => this.storage.saveBlock(agenda.date, block),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${block.id}`,
          { agendaDate: agenda.date, block: block.toJSON() }
        )
    );
  }

  cycleStatus(id) {
    const agenda = this.getAgenda();
    agenda.cycleBlockStatus(id);
    const block = agenda.getBlockById(id);
    this.render();
    this.pushToCloud(
      () => this.storage.saveBlock(agenda.date, block),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${block.id}`,
          { agendaDate: agenda.date, block: block.toJSON() }
        )
    );
  }

  togglePriority(id) {
    try {
      const agenda = this.getAgenda();
      const active = agenda.togglePriority(id);
      const block = agenda.getBlockById(id);
      this.render();
      this.ui.showToast(active ? 'Aggiunto alle Top 3 Priorità ★' : 'Rimosso dalle priorità');
      this.pushToCloud(
        () => this.storage.saveBlock(agenda.date, block),
        () =>
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.UPSERT_BLOCK,
            `block:${block.id}`,
            { agendaDate: agenda.date, block: block.toJSON() }
          )
      );
    } catch (error) {
      this.ui.showToast(error.message);
    }
  }

  openEditBlock(id) {
    const block = this.getAgenda().getBlockById(id);
    if (!block) return;
    this.ui.openEditModal(block);
  }

  saveBlock(payload) {
    const agenda = this.getAgenda();
    const isNewBlock = !payload.id;
    let savedBlock;

    if (payload.id) {
      savedBlock = agenda.updateBlock(payload.id, payload);
      this.ui.showToast('Blocco aggiornato');
    } else {
      savedBlock = agenda.addBlock(payload);
      if (payload.fromNoteId) {
        this.quickNotes = this.quickNotes.filter((n) => n.id !== payload.fromNoteId);
      }
      this.ui.showToast('Blocco aggiunto alla timeline');
    }

    this.render();
    this.pushToCloud(
      async () => {
        await this.storage.saveBlock(agenda.date, savedBlock);
        if (isNewBlock && payload.fromNoteId) {
          await this.storage.deleteQuickNote(payload.fromNoteId);
        }
      },
      () => {
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${savedBlock.id}`,
          { agendaDate: agenda.date, block: savedBlock.toJSON() },
          { createdOffline: isNewBlock }
        );
        if (isNewBlock && payload.fromNoteId) {
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.DELETE_NOTE,
            `note:${payload.fromNoteId}`,
            { noteId: payload.fromNoteId }
          );
        }
      }
    );
  }

  deleteBlock(id) {
    this.getAgenda().removeBlock(id);
    this.render();
    this.ui.showToast('Blocco eliminato');
    this.pushToCloud(
      () => this.storage.deleteBlock(id),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.DELETE_BLOCK,
          `block:${id}`,
          { blockId: id }
        )
    );
  }

  addQuickNote(text) {
    try {
      const note = new QuickNote({ text });
      this.quickNotes.unshift(note);
      this.render();
      this.ui.showToast('Appunto catturato ⚡');
      this.pushToCloud(
        () => this.storage.saveQuickNote(note),
        () =>
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.UPSERT_NOTE,
            `note:${note.id}`,
            { note: note.toJSON() },
            { createdOffline: true }
          )
      );
    } catch (error) {
      this.ui.showToast(error.message);
    }
  }

  deleteQuickNote(id) {
    this.quickNotes = this.quickNotes.filter((n) => n.id !== id);
    this.render();
    this.pushToCloud(
      () => this.storage.deleteQuickNote(id),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.DELETE_NOTE,
          `note:${id}`,
          { noteId: id }
        )
    );
  }

  applyTemplate(templateId) {
    const template = this.templates.find((t) => t.id === templateId);
    if (!template) return;

    const agenda = this.getAgenda();
    const previousBlocks = [...agenda.blocks];

    if (previousBlocks.length > 0) {
      const ok = window.confirm(
        `Vuoi sostituire i ${previousBlocks.length} blocchi di oggi con il template "${template.name}"?`
      );
      if (!ok) return;
    }

    const createdBlocks = template.applyTo(agenda, { replaceExisting: true });
    this.ui.setMobileTab('day');
    this.render();
    this.ui.showToast(`Template "${template.name}" applicato!`);

    this.pushToCloud(
      () => this.storage.replaceDayBlocks(agenda.date, createdBlocks),
      () => {
        // Scomponiamo il template nelle operazioni atomiche supportate da OfflineQueue
        for (const oldBlock of previousBlocks) {
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.DELETE_BLOCK,
            `block:${oldBlock.id}`,
            { blockId: oldBlock.id }
          );
        }
        for (const newBlock of createdBlocks) {
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.UPSERT_BLOCK,
            `block:${newBlock.id}`,
            { agendaDate: agenda.date, block: newBlock.toJSON() },
            { createdOffline: true }
          );
        }
      }
    );
  }

  // ===========================================================================
  // UTILITY SETTIMANA, STATISTICHE OOP & RENDER
  // ===========================================================================

  toISODate(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  getWeekBounds(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const current = new Date(year, month - 1, day);
    const offsetToMonday = (current.getDay() + 6) % 7;
    const monday = new Date(year, month - 1, day - offsetToMonday);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return {
      monday,
      startDate: this.toISODate(monday),
      endDate: this.toISODate(sunday),
    };
  }

  buildWeekDays() {
    const { monday } = this.getWeekBounds(this.currentDate);
    const shortNames = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
    const days = [];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const iso = this.toISODate(d);
      const agenda = this.agendasByDate.get(iso);

      days.push({
        date: iso,
        shortName: shortNames[i],
        dayNumber: d.getDate(),
        hasBlocks: Boolean(agenda && agenda.blocks.length > 0),
      });
    }

    return days;
  }

  /** Raccoglie tutti i blocchi della settimana corrente e istanzia `WeeklyStats`. */
  buildWeeklyStats() {
    const { startDate, endDate } = this.getWeekBounds(this.currentDate);
    const weekDays = this.buildWeekDays();
    const weekBlocks = [];

    for (const day of weekDays) {
      const agenda = this.agendasByDate.get(day.date);
      if (agenda) {
        weekBlocks.push(...agenda.blocks);
      }
    }

    return new WeeklyStats({ startDate, endDate, blocks: weekBlocks });
  }

  render() {
    this.ui.render({
      agenda: this.getAgenda(),
      weekDays: this.buildWeekDays(),
      weeklyStats: this.buildWeeklyStats(),
      quickNotes: this.quickNotes,
      templates: this.templates,
    });
  }
}

const app = new AgendaApp();
window.agendaApp = app;
