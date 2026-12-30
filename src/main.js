/**
 * main.js
 * -----------------------------------------------------------------------------
 * Il "Direttore d'orchestra" (Controller) dell'applicazione.
 *
 * Collega tutti i pilastri dell'architettura OOP:
 * 1. Modelli OOP (`DayAgenda`, `TaskBlock`, `QuickNote`, `DayTemplate`,
 *    `WeeklyStats`, `DailyReview`, `FocusTimer`)
 * 2. Interfaccia (`AgendaUI`)
 * 3. Infrastruttura (`CloudStorageService`, `OfflineQueue`, `PwaService`, `ExportService`)
 *
 * Pattern applicati:
 * - OPTIMISTIC UI: risposta immediata (0 ms) sui tap da iPhone.
 * - OFFLINE-FIRST QUEUE: accoda le modifiche su localStorage con coalescing e flush FIFO.
 * - REALTIME SYNC: canale WebSocket Supabase per aggiornamenti live iPhone <-> PC.
 */

import { DayAgenda } from './models/DayAgenda.js';
import { TaskBlock, TASK_CATEGORIES, TASK_STATUSES } from './models/TaskBlock.js';
import { QuickNote } from './models/QuickNote.js';
import { DayTemplate, DEFAULT_TEMPLATES } from './models/DayTemplate.js';
import { WeeklyStats } from './models/WeeklyStats.js';
import { DailyReview } from './models/DailyReview.js';
import { FocusTimer } from './models/FocusTimer.js';
import { AgendaUI } from './ui/AgendaUI.js';
import { CloudStorageService } from './services/CloudStorageService.js';
import { OfflineQueue, OFFLINE_OPERATIONS } from './services/OfflineQueue.js';
import { PwaService } from './services/PwaService.js';
import { ExportService } from './services/ExportService.js';
import { HealthController } from './controllers/HealthController.js';
import { KakeboController } from './controllers/KakeboController.js';
import { PlanningController } from './controllers/PlanningController.js';
import { CoachController } from './controllers/CoachController.js';

class AgendaApp {
  constructor() {
    this.currentDate = DayAgenda.getTodayISO();
    this.agendasByDate = new Map();
    this.reviewsByDate = new Map();
    this.quickNotes = [];
    this.customTemplates = [];
    this.searchQuery = '';

    // Servizi infrastrutturali
    this.storage = new CloudStorageService();
    this.offlineQueue = new OfflineQueue();
    this.exporter = new ExportService();
    this.unsubscribeRealtime = null;
    this.realtimeDebounceTimer = null;

    this.pwa = new PwaService({
      offlineQueue: this.offlineQueue,
      onOnline: async ({ pendingCount }) => {
        if (!this.currentUser) return;
        if (pendingCount > 0) {
          this.ui.showToast(`Connessione tornata: invio ${pendingCount} modifiche...`);
          await this.flushOfflineQueue();
        } else {
          this.ui.showToast('Connessione tornata — sincronizzazione in corso');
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

    // Focus Timer live (usa timestamp reali così resta preciso anche in background su iPhone)
    this.focusTimer = new FocusTimer({
      onTick: (snapshot) => {
        if (this.ui) this.ui.renderFocusBanner(snapshot);
      },
      onComplete: ({ blockTitle }) => {
        this.ui.showToast(`Focus completato: "${blockTitle}"`);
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
      onSearchChange: (query) => this.setSearchQuery(query),
      onToggleBlockDone: (id) => this.toggleBlockDone(id),
      onCycleStatus: (id) => this.cycleStatus(id),
      onTogglePriority: (id) => this.togglePriority(id),
      onRequestEditBlock: (id) => this.openEditBlock(id),
      onSaveBlock: (payload) => this.saveBlock(payload),
      onDeleteBlock: (id) => this.deleteBlock(id),
      onShiftBlock: (id, deltaMin) => this.shiftBlock(id, deltaMin),
      onResizeBlock: (id, deltaMin) => this.resizeBlock(id, deltaMin),
      onMoveBlockToTomorrow: (id) => this.moveBlockToTomorrow(id),
      onStartFocus: (id) => this.startFocus(id),
      onFocusToggle: () => this.toggleFocus(),
      onFocusComplete: () => this.completeFocus(),
      onFocusStop: () => this.stopFocus(),
      onAddQuickNote: (text) => this.addQuickNote(text),
      onDeleteQuickNote: (id) => this.deleteQuickNote(id),
      onApplyTemplate: (templateId) => this.applyTemplate(templateId),
      onSaveCurrentDayAsTemplate: (meta) => this.saveCurrentDayAsTemplate(meta),
      onDeleteCustomTemplate: (id) => this.deleteCustomTemplate(id),
      onSaveDailyReview: (data) => this.saveDailyReview(data),
      onExportJSON: () => this.exportJSON(),
      onExportCSV: () => this.exportCSV(),
      onOpenScanner: () => this.health.openScanner(),
      onOpenNewFinanceEntry: () => this.kakebo.openNewEntryModal(),
      onOpenNewPlan: () => this.planning.openNewPlanModal(),
      onOpenCoach: () => this.coach.render(),
    });

    // Modulo Salute (Idratazione + Macros + Scanner Barcode + Open Food Facts)
    this.health = new HealthController({
      getCurrentDate: () => this.currentDate,
      formatDate: (iso) => this.ui.formatItalianDate(iso),
      isOnline: () => this.pwa.isOnline,
      showToast: (msg) => this.ui.showToast(msg),
      onShiftDate: (delta) => this.shiftDate(delta),
      onSelectToday: () => this.selectDate(DayAgenda.getTodayISO()),
    });

    // Modulo Finanze (Kakebo + Abbonamenti + Piano di Accumulo PAC)
    this.kakebo = new KakeboController({
      getCurrentDate: () => this.currentDate,
      isOnline: () => this.pwa.isOnline,
      showToast: (msg) => this.ui.showToast(msg),
    });

    // Modulo Pianificazione Multi-Orizzonte (Settimanale · Mensile · Trimestrale · Annuale)
    this.planning = new PlanningController({
      isOnline: () => this.pwa.isOnline,
      showToast: (msg) => this.ui.showToast(msg),
      onSendGoalToTimeline: (proposal) => {
        const agenda = this.getAgenda();
        const freeSlot = agenda.findFirstFreeSlot(60, proposal.startTime);
        this.ui.setWorkspace('agenda');
        this.ui.setAgendaSubtab('day');
        this.ui.openCreateModal({
          title: proposal.title,
          category: proposal.category,
          startTime: freeSlot ? freeSlot.startTime : proposal.startTime,
          endTime: freeSlot ? freeSlot.endTime : proposal.endTime,
        });
      },
    });

    // Modulo Sensei AI Coach (師): analisi storica 365gg + chat + azioni 1-tap
    this.coach = new CoachController({
      getCurrentDate: () => this.currentDate,
      isOnline: () => this.pwa.isOnline,
      showToast: (msg) => this.ui.showToast(msg),
      loadHistoricalBlocks: (start, end) => this.storage.loadBlocksForRange(start, end),
      loadHistoricalReviews: (start, end) => this.storage.loadReviewsForRange(start, end),
      getLifeSnapshot: () => {
        const agendasBlocksMap = new Map();
        for (const [date, ag] of this.agendasByDate.entries()) {
          agendasBlocksMap.set(date, ag.blocks);
        }
        return {
          currentDate: this.currentDate,
          currentDayBlocks: this.getAgenda().blocks,
          agendasBlocksMap,
          reviewsByDate: this.reviewsByDate,
          plans: this.planning.plans,
          kakeboYearMonth: this.kakebo.currentYearMonth,
          kakeboEntries: this.kakebo.getEntriesForCurrentMonth(),
          kakeboEntriesByMonth: this.kakebo.entriesByMonth,
          kakeboCategories: this.kakebo.categories,
          kakeboSubscriptions: this.kakebo.subscriptions,
          kakeboSavingsGoals: this.kakebo.savingsGoals,
        };
      },
      applyProposedDayBlocks: async (newBlocks) => {
        const agenda = this.getAgenda();
        const previousBlocks = [...agenda.blocks];
        agenda.blocks = [];
        for (const blk of newBlocks) {
          try {
            agenda.addBlock(blk);
          } catch (err) {
            console.warn('[Sensei] Blocco saltato per conflitto orario:', err.message);
          }
        }
        this.ui.setWorkspace('agenda');
        this.ui.setAgendaSubtab('day');
        this.render();

        await this.pushToCloud(
          () => this.storage.replaceDayBlocks(agenda.date, agenda.blocks),
          () => {
            for (const oldB of previousBlocks) {
              this.offlineQueue.enqueue(
                OFFLINE_OPERATIONS.DELETE_BLOCK,
                `block:${oldB.id}`,
                { blockId: oldB.id }
              );
            }
            for (const newB of agenda.blocks) {
              this.offlineQueue.enqueue(
                OFFLINE_OPERATIONS.UPSERT_BLOCK,
                `block:${newB.id}`,
                { agendaDate: agenda.date, block: newB.toJSON() },
                { createdOffline: true }
              );
            }
          }
        );
      },
      applyProposedKakeboBudgets: async (updatedCategories, recommendedPacCents) => {
        for (const cat of updatedCategories) {
          await this.kakebo.saveCategory(cat);
        }
        // Aggiorna anche la rata mensile del primo obiettivo PAC se presente
        if (recommendedPacCents > 0 && this.kakebo.savingsGoals.length > 0) {
          const primaryGoal = this.kakebo.savingsGoals[0];
          primaryGoal.monthlyContributionCents = recommendedPacCents;
          if (this.currentUser && this.pwa.isOnline) {
            try {
              await this.kakebo.cloud.saveSavingsGoal(primaryGoal);
            } catch {
              // Ignora se tabella non ancora migrata
            }
          }
          this.kakebo.render();
        }
      },
    });

    // Avvio PWA (Service Worker + monitor rete) e avvio asincrono Cloud
    this.pwa.init();
    this.init();

    // Aggiorna la linea rossa "Adesso" ogni 60 secondi
    setInterval(() => {
      this.ui.refreshNowIndicator(this.currentDate);
    }, 60_000);

    // Al ritorno sull'app (iPhone o PC), aggiorna timer e sincronizza dati freschi
    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState === 'visible') {
        if (this.focusTimer.isRunning && !this.focusTimer.isPaused) {
          this.focusTimer.syncRemainingFromClock();
          this.focusTimer.emitTick();
        }
        if (this.currentUser && this.pwa.isOnline) {
          if (this.offlineQueue.getPendingCount() > 0) {
            await this.flushOfflineQueue();
          } else {
            await this.syncFromCloud({ silent: true });
          }
        }
      }
    });
  }

  /**
   * Inizializzazione asincrona: verifica sessione Supabase, svuota eventuale coda
   * offline, attiva il canale Realtime e carica la settimana corrente.
   */
  async init() {
    if (!this.storage.isConfigured) {
      this.seedDemoData();
      this.setCloudStatus('local', 'Modalità demo locale');
      this.render();
      return;
    }

    if (!this.pwa.isOnline) {
      this.updateOfflineBadge();
      this.render();
    } else {
      this.setCloudStatus('syncing', 'Connessione al cloud...');
    }

    this.currentUser = await this.storage.getCurrentUser();

    if (this.currentUser) {
      this.startRealtime();
      this.health.setUser(this.currentUser);
      this.kakebo.setUser(this.currentUser);
      this.planning.setUser(this.currentUser);
      this.coach.setUser(this.currentUser);
      if (this.pwa.isOnline) {
        if (this.offlineQueue.getPendingCount() > 0) {
          await this.flushOfflineQueue();
        } else {
          await this.syncFromCloud();
        }
      } else {
        this.updateOfflineBadge();
        this.render();
      }
    } else {
      this.seedDemoData();
      this.setCloudStatus('local', 'Non connesso (demo)');
      this.render();
    }

    // Ascolta login / logout futuri
    this.storage.onAuthStateChange(async (user) => {
      const previousId = this.currentUser?.id ?? null;
      const nextId = user?.id ?? null;
      if (previousId === nextId) return;

      this.currentUser = user;
      this.health.setUser(user);
      this.kakebo.setUser(user);
      this.planning.setUser(user);
      this.coach.setUser(user);
      if (user) {
        this.startRealtime();
        if (this.offlineQueue.getPendingCount() > 0) {
          await this.flushOfflineQueue();
        } else {
          await this.syncFromCloud();
        }
      } else {
        this.stopRealtime();
        this.focusTimer.stop();
        this.offlineQueue.clear();
        this.agendasByDate.clear();
        this.reviewsByDate.clear();
        this.customTemplates = [];
        this.quickNotes = [];
        this.seedDemoData();
        this.setCloudStatus('local', 'Disconnesso (demo)');
        this.render();
      }
    });
  }

  // ===========================================================================
  // REALTIME WEBSOCKET, AUTENTICAZIONE, CLOUD SYNC & CODA OFFLINE
  // ===========================================================================

  startRealtime() {
    this.stopRealtime();
    if (!this.currentUser) return;

    this.unsubscribeRealtime = this.storage.subscribeToRealtimeChanges(
      this.currentUser.id,
      () => {
        // Debounce: raggruppa eventuali raffiche di modifiche (es. applicazione template)
        clearTimeout(this.realtimeDebounceTimer);
        this.realtimeDebounceTimer = setTimeout(() => {
          if (this.currentUser && this.pwa.isOnline && this.offlineQueue.getPendingCount() === 0) {
            this.syncFromCloud({ silent: true });
          }
        }, 350);
      }
    );
  }

  stopRealtime() {
    clearTimeout(this.realtimeDebounceTimer);
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
  }

  async handleAuthButtonClick() {
    if (this.currentUser) {
      const ok = window.confirm('Vuoi scollegare il tuo account da questo dispositivo?');
      if (!ok) return;
      this.stopRealtime();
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
      this.startRealtime();
      await this.syncFromCloud();
      this.ui.showToast('Account creato e connesso');
      return { needsEmailConfirmation: false };
    }

    this.currentUser = await this.storage.signIn(email, password);
    this.startRealtime();
    this.health.setUser(this.currentUser);
    this.kakebo.setUser(this.currentUser);
    if (this.offlineQueue.getPendingCount() > 0) {
      await this.flushOfflineQueue();
    } else {
      await this.syncFromCloud();
    }
    this.ui.showToast('Bentornato — dati sincronizzati');
    return { needsEmailConfirmation: false };
  }

  /**
   * Scarica in parallelo da Supabase i blocchi della settimana, gli appunti,
   * i template personalizzati e le Daily Review della settimana.
   */
  async syncFromCloud({ silent = false } = {}) {
    if (!this.currentUser) return;

    if (!this.pwa.isOnline) {
      this.updateOfflineBadge();
      this.render();
      return;
    }

    if (!silent) {
      this.setCloudStatus('syncing', 'Sincronizzazione...');
    }

    try {
      const { startDate, endDate } = this.getWeekBounds(this.currentDate);

      const [blocksByDate, notes, customTemplates, reviewsByDate] = await Promise.all([
        this.storage.loadBlocksForRange(startDate, endDate),
        this.storage.loadQuickNotes(),
        this.storage.loadCustomTemplates(),
        this.storage.loadReviewsForRange(startDate, endDate),
      ]);

      for (const dayInfo of this.buildWeekDays()) {
        const dayBlocks = blocksByDate.get(dayInfo.date) ?? [];
        this.agendasByDate.set(dayInfo.date, new DayAgenda(dayInfo.date, dayBlocks));

        if (reviewsByDate.has(dayInfo.date)) {
          this.reviewsByDate.set(dayInfo.date, reviewsByDate.get(dayInfo.date));
        } else {
          this.reviewsByDate.delete(dayInfo.date);
        }
      }

      this.quickNotes = notes;
      this.customTemplates = customTemplates;
      this.setCloudStatus('synced', 'Cloud Live');
      this.render();
    } catch (error) {
      console.error('Errore syncFromCloud:', error);
      const pending = this.offlineQueue.getPendingCount();
      if (pending > 0 || !this.pwa.isOnline) {
        this.updateOfflineBadge();
      } else {
        this.setCloudStatus('error', 'Errore di rete');
        if (!silent) this.ui.showToast(error.message);
      }
      this.render();
    }
  }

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
        this.ui.showToast(`Sincronizzate ${result.flushedCount} modifiche offline`);
      }
      await this.syncFromCloud({ silent: true });
      return true;
    }

    console.warn('Flush coda offline interrotto:', result.error);
    this.updateOfflineBadge();
    return false;
  }

  async pushToCloud(cloudAction, enqueueFallback) {
    if (!this.currentUser) return;

    if (!this.pwa.isOnline || this.offlineQueue.getPendingCount() > 0) {
      enqueueFallback();
      this.updateOfflineBadge();
      if (this.pwa.isOnline) {
        await this.flushOfflineQueue();
      }
      return;
    }

    this.setCloudStatus('syncing', 'Salvataggio...');
    try {
      await cloudAction();
      this.setCloudStatus('synced', 'Cloud Live');
    } catch (error) {
      console.warn('Salvataggio cloud fallito, accodo offline:', error);
      enqueueFallback();
      this.updateOfflineBadge();
      this.ui.showToast(`Salvato offline (${this.offlineQueue.getPendingCount()} in coda)`);
    }
  }

  updateOfflineBadge() {
    const pending = this.offlineQueue.getPendingCount();
    if (pending > 0) {
      this.setCloudStatus('offline', `Offline (${pending} in coda)`);
    } else if (!this.pwa.isOnline) {
      this.setCloudStatus('offline', 'Offline (modalità cache)');
    } else if (this.currentUser) {
      this.setCloudStatus('synced', 'Cloud Live');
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

  getAllTemplates() {
    return [...this.customTemplates, ...DEFAULT_TEMPLATES];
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

  addDaysISO(isoDate, deltaDays) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const d = new Date(year, month - 1, day + deltaDays);
    return this.toISODate(d);
  }

  shiftDate(deltaDays) {
    this.selectDate(this.addDaysISO(this.currentDate, deltaDays));
  }

  shiftWeek(deltaWeeks) {
    this.shiftDate(deltaWeeks * 7);
  }

  setSearchQuery(query) {
    this.searchQuery = query;
    this.ui.renderTimeline(this.getAgenda(), this.searchQuery);
  }

  async selectDate(isoDate) {
    const previousWeek = this.getWeekBounds(this.currentDate).startDate;
    this.currentDate = isoDate;
    this.render();
    this.health.onDateChanged();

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
    if (this.focusTimer.blockId === id) {
      this.focusTimer.stop();
    }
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

  // --- AZIONI RAPIDE IPHONE (±15m, Durata, Rimanda a domani) -----------------

  shiftBlock(id, deltaMinutes) {
    const agenda = this.getAgenda();
    const updated = agenda.shiftBlock(id, deltaMinutes);
    this.render();
    this.ui.showToast(`Spostato a ${updated.startTime}–${updated.endTime}`);
    this.pushToCloud(
      () => this.storage.saveBlock(agenda.date, updated),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${updated.id}`,
          { agendaDate: agenda.date, block: updated.toJSON() }
        )
    );
    return updated;
  }

  resizeBlock(id, deltaMinutes) {
    const agenda = this.getAgenda();
    const updated = agenda.resizeBlock(id, deltaMinutes);
    this.render();
    this.ui.showToast(`Durata: ${updated.formattedDuration} (${updated.startTime}–${updated.endTime})`);
    this.pushToCloud(
      () => this.storage.saveBlock(agenda.date, updated),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${updated.id}`,
          { agendaDate: agenda.date, block: updated.toJSON() }
        )
    );
    return updated;
  }

  /**
   * Sposta un blocco al primo slot libero di domani (mantenendo stesso UUID,
   * così su Supabase basta un singolo upsert atomico!).
   */
  moveBlockToTomorrow(id) {
    const todayAgenda = this.getAgenda();
    const block = todayAgenda.getBlockById(id);
    if (!block) return;

    const tomorrowISO = this.addDaysISO(todayAgenda.date, 1);
    const tomorrowAgenda = this.getAgenda(tomorrowISO);

    const freeSlot = tomorrowAgenda.findFirstFreeSlot(block.durationMinutes, block.startTime);
    if (!freeSlot) {
      throw new Error('Domani non ha slot liberi sufficienti per questo blocco.');
    }

    // Se domani ha già 3 priorità, spostiamo il blocco togliendo la stella per rispettare il limite
    const keepPriority = block.isPriority && tomorrowAgenda.getTopPriorities().length < 3;

    const movedBlock = new TaskBlock({
      ...block.toJSON(),
      startTime: freeSlot.startTime,
      endTime: freeSlot.endTime,
      status: TASK_STATUSES.TODO,
      isPriority: keepPriority,
    });

    tomorrowAgenda.addBlock(movedBlock);
    todayAgenda.removeBlock(id);

    if (this.focusTimer.blockId === id) {
      this.focusTimer.stop();
    }

    this.render();
    this.ui.showToast(`Rimandato a domani (${freeSlot.startTime}–${freeSlot.endTime}) ↷`);

    this.pushToCloud(
      () => this.storage.saveBlock(tomorrowISO, movedBlock),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.UPSERT_BLOCK,
          `block:${movedBlock.id}`,
          { agendaDate: tomorrowISO, block: movedBlock.toJSON() }
        )
    );
  }

  // --- FOCUS TIMER LIVE ------------------------------------------------------

  startFocus(blockId) {
    const agenda = this.getAgenda();
    const block = agenda.getBlockById(blockId);
    if (!block) return;

    // Porta automaticamente il blocco su "In corso" se era ancora "Da fare"
    if (block.status === TASK_STATUSES.TODO) {
      block.setStatus(TASK_STATUSES.IN_PROGRESS);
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

    this.focusTimer.start(block);
    this.render();
    this.ui.showToast(`Focus avviato su "${block.title}" ▶`);
  }

  toggleFocus() {
    if (this.focusTimer.isPaused) {
      this.focusTimer.resume();
    } else {
      this.focusTimer.pause();
    }
  }

  completeFocus() {
    const activeId = this.focusTimer.blockId;
    if (!activeId) return;

    // Cerca il blocco nella giornata corrente (o in quelle caricate in memoria)
    for (const agenda of this.agendasByDate.values()) {
      const block = agenda.getBlockById(activeId);
      if (block) {
        block.setStatus(TASK_STATUSES.DONE);
        this.pushToCloud(
          () => this.storage.saveBlock(agenda.date, block),
          () =>
            this.offlineQueue.enqueue(
              OFFLINE_OPERATIONS.UPSERT_BLOCK,
              `block:${block.id}`,
              { agendaDate: agenda.date, block: block.toJSON() }
            )
        );
        break;
      }
    }

    this.focusTimer.stop();
    this.render();
    this.ui.showToast('Blocco completato! Ottimo focus ✓');
  }

  stopFocus() {
    this.focusTimer.stop();
    this.ui.renderFocusBanner(this.focusTimer.getSnapshot());
  }

  // --- QUICK CAPTURE ---------------------------------------------------------

  addQuickNote(text) {
    try {
      const note = new QuickNote({ text });
      this.quickNotes.unshift(note);
      this.render();
      this.ui.showToast('Appunto catturato');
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

  // --- TEMPLATE (PREDEFINITI + PERSONALIZZATI NEL CLOUD) ---------------------

  applyTemplate(templateId) {
    const template = this.getAllTemplates().find((t) => t.id === templateId);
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

  saveCurrentDayAsTemplate({ name, description }) {
    try {
      const agenda = this.getAgenda();
      const newTemplate = DayTemplate.fromDayAgenda(agenda, { name, description });
      this.customTemplates.unshift(newTemplate);
      this.render();
      this.ui.showToast(`Template "${newTemplate.name}" salvato!`);

      this.pushToCloud(
        () => this.storage.saveCustomTemplate(newTemplate),
        () =>
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.UPSERT_TEMPLATE,
            `template:${newTemplate.id}`,
            { template: newTemplate.toJSON() },
            { createdOffline: true }
          )
      );
      return true;
    } catch (error) {
      this.ui.showToast(error.message);
      return false;
    }
  }

  deleteCustomTemplate(templateId) {
    const target = this.customTemplates.find((t) => t.id === templateId);
    if (!target) return;
    if (!window.confirm(`Vuoi eliminare il template personalizzato "${target.name}"?`)) return;

    this.customTemplates = this.customTemplates.filter((t) => t.id !== templateId);
    this.render();
    this.ui.showToast(`Template "${target.name}" eliminato`);

    this.pushToCloud(
      () => this.storage.deleteCustomTemplate(templateId),
      () =>
        this.offlineQueue.enqueue(
          OFFLINE_OPERATIONS.DELETE_TEMPLATE,
          `template:${templateId}`,
          { templateId }
        )
    );
  }

  // --- DAILY REVIEW SERALE ---------------------------------------------------

  saveDailyReview({ energyScore, reflection }) {
    try {
      const existing = this.reviewsByDate.get(this.currentDate);
      const review = new DailyReview({
        id: existing?.id ?? null,
        agendaDate: this.currentDate,
        energyScore,
        reflection,
      });

      this.reviewsByDate.set(this.currentDate, review);
      this.render();
      this.ui.showToast(`Daily Review salvata (${review.energyScore}/5 · ${review.energyLabel})`);

      this.pushToCloud(
        () => this.storage.saveDailyReview(review),
        () =>
          this.offlineQueue.enqueue(
            OFFLINE_OPERATIONS.UPSERT_REVIEW,
            `review:${review.agendaDate}`,
            { review: review.toJSON() }
          )
      );
    } catch (error) {
      this.ui.showToast(error.message);
    }
  }

  // --- EXPORT BACKUP JSON / CSV ----------------------------------------------

  buildExportPayload() {
    const { startDate, endDate } = this.getWeekBounds(this.currentDate);
    const weekDays = this.buildWeekDays();
    const agendas = weekDays.map((d) => this.getAgenda(d.date));
    const reviews = weekDays
      .map((d) => this.reviewsByDate.get(d.date))
      .filter(Boolean);

    return {
      startDate,
      endDate,
      agendas,
      quickNotes: this.quickNotes,
      customTemplates: this.customTemplates,
      reviews,
      weeklyStats: this.buildWeeklyStats(),
    };
  }

  exportJSON() {
    this.exporter.exportWeekAsJSON(this.buildExportPayload());
    this.ui.showToast('Backup JSON scaricato');
  }

  exportCSV() {
    this.exporter.exportWeekAsCSV(this.buildExportPayload());
    this.ui.showToast('File CSV settimanale scaricato');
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
      templates: this.getAllTemplates(),
      dailyReview: this.reviewsByDate.get(this.currentDate) ?? null,
      focusSnapshot: this.focusTimer.getSnapshot(),
      searchQuery: this.searchQuery,
    });
    if (this.health) {
      this.health.render();
    }
    if (this.kakebo) {
      this.kakebo.render();
    }
    if (this.planning) {
      this.planning.render();
    }
    if (this.coach) {
      this.coach.render();
    }
  }
}

const app = new AgendaApp();
window.agendaApp = app;
