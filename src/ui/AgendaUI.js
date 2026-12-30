/**
 * AgendaUI.js
 * -----------------------------------------------------------------------------
 * Si occupa ESCLUSIVAMENTE di disegnare l'interfaccia (DOM) e ascoltare
 * le interazioni dell'utente (click, tap, invio form).
 *
 * Principio OOP applicato: SEPARATION OF CONCERNS.
 * AgendaUI NON modifica mai direttamente i dati di DayAgenda e NON parla con
 * Supabase: quando l'utente fa un'azione, invoca una callback (`this.handlers`)
 * fornita dal controller (main.js).
 */

import { DayAgenda } from '../models/DayAgenda.js';
import { TASK_STATUSES } from '../models/TaskBlock.js';
import { ENERGY_LABELS } from '../models/DailyReview.js';

const TIMELINE_START_HOUR = 5;   // 05:00
const TIMELINE_END_HOUR = 23;    // 23:00
const HOUR_HEIGHT_PX = 68;       // Deve coincidere con --hour-height in tokens.css

const STATUS_LABELS = Object.freeze({
  [TASK_STATUSES.TODO]: 'Da fare',
  [TASK_STATUSES.IN_PROGRESS]: 'In corso',
  [TASK_STATUSES.DONE]: 'Fatto',
  [TASK_STATUSES.SKIPPED]: 'Saltato',
});

export class AgendaUI {
  /**
   * @param {Object} handlers - Funzioni di callback passate dal controller (main.js)
   */
  constructor(handlers) {
    this.handlers = handlers;
    this.activeMobileTab = 'agenda';
    this.activeAgendaSubtab = 'day';
    this.authMode = 'signin'; // 'signin' | 'signup'
    this.selectedEnergy = 3;
    this.searchQuery = '';
    this.toastTimer = null;

    // Raccogliamo tutti i riferimenti agli elementi HTML una sola volta (cache DOM)
    this.el = {
      syncStatus: document.getElementById('sync-status'),
      syncLabel: document.getElementById('sync-label'),
      userEmail: document.getElementById('user-email'),
      btnAuth: document.getElementById('btn-auth'),

      dateKicker: document.getElementById('date-kicker'),
      dateTitle: document.getElementById('date-title'),
      btnPrevDay: document.getElementById('btn-prev-day'),
      btnToday: document.getElementById('btn-today'),
      btnNextDay: document.getElementById('btn-next-day'),

      progressSummary: document.getElementById('progress-summary'),
      progressPercent: document.getElementById('progress-percent'),
      progressBarRole: document.getElementById('progress-bar-role'),
      progressFill: document.getElementById('progress-fill'),
      statsPills: document.getElementById('stats-pills'),

      prioritiesCount: document.getElementById('priorities-count'),
      prioritiesList: document.getElementById('priorities-list'),

      timelineHours: document.getElementById('timeline-hours'),
      timelineTrack: document.getElementById('timeline-track'),
      timelineSearch: document.getElementById('timeline-search'),
      btnNewBlockDesktop: document.getElementById('btn-new-block-desktop'),

      // Focus Timer Banner
      focusBanner: document.getElementById('focus-banner'),
      focusBlockTitle: document.getElementById('focus-block-title'),
      focusCountdown: document.getElementById('focus-countdown'),
      focusProgressFill: document.getElementById('focus-progress-fill'),
      btnFocusToggle: document.getElementById('btn-focus-toggle'),
      btnFocusComplete: document.getElementById('btn-focus-complete'),
      btnFocusStop: document.getElementById('btn-focus-stop'),

      weekStrip: document.getElementById('week-strip'),
      plannedTotal: document.getElementById('planned-total'),

      statsWeekRange: document.getElementById('stats-week-range'),
      statsKpiGrid: document.getElementById('stats-kpi-grid'),
      statsCategories: document.getElementById('stats-categories'),
      btnPrevWeek: document.getElementById('btn-prev-week'),
      btnCurrWeek: document.getElementById('btn-curr-week'),
      btnExportJson: document.getElementById('btn-export-json'),
      btnExportCsv: document.getElementById('btn-export-csv'),

      // Daily Review
      reviewForm: document.getElementById('review-form'),
      reviewEnergyGroup: document.getElementById('review-energy-group'),
      reviewEnergyLabel: document.getElementById('review-energy-label'),
      reviewReflection: document.getElementById('review-reflection'),

      quickCount: document.getElementById('quick-count'),
      quickForm: document.getElementById('quick-form'),
      quickInput: document.getElementById('quick-input'),
      quickList: document.getElementById('quick-list'),

      templateList: document.getElementById('template-list'),
      btnToggleSaveTpl: document.getElementById('btn-toggle-save-tpl'),
      btnCancelSaveTpl: document.getElementById('btn-cancel-save-tpl'),
      saveTemplateForm: document.getElementById('save-template-form'),
      tplNameInput: document.getElementById('tpl-name-input'),
      tplDescInput: document.getElementById('tpl-desc-input'),

      mobileNav: document.getElementById('mobile-nav'),

      // Modale
      modal: document.getElementById('block-modal'),
      modalTitle: document.getElementById('modal-title'),
      blockForm: document.getElementById('block-form'),
      blockQuickActions: document.getElementById('block-quick-actions'),
      fieldId: document.getElementById('field-id'),
      fieldNoteId: document.getElementById('field-note-id'),
      fieldTitle: document.getElementById('field-title'),
      fieldStart: document.getElementById('field-start'),
      fieldEnd: document.getElementById('field-end'),
      fieldCategory: document.getElementById('field-category'),
      fieldStatus: document.getElementById('field-status'),
      fieldPriority: document.getElementById('field-priority'),
      fieldNotes: document.getElementById('field-notes'),
      formError: document.getElementById('form-error'),
      btnCloseModal: document.getElementById('btn-close-modal'),
      btnCancelModal: document.getElementById('btn-cancel-modal'),
      btnDeleteBlock: document.getElementById('btn-delete-block'),

      // Modale Auth Cloud
      authModal: document.getElementById('auth-modal'),
      authModalTitle: document.getElementById('auth-modal-title'),
      authForm: document.getElementById('auth-form'),
      authEmail: document.getElementById('auth-email'),
      authPassword: document.getElementById('auth-password'),
      authError: document.getElementById('auth-error'),
      authInfo: document.getElementById('auth-info'),
      btnCloseAuth: document.getElementById('btn-close-auth'),
      btnCancelAuth: document.getElementById('btn-cancel-auth'),
      btnSubmitAuth: document.getElementById('btn-submit-auth'),

      toast: document.getElementById('toast'),
    };

    this.buildStaticTimelineHours();
    this.bindEvents();
  }

  /**
   * Disegna una volta sola la colonna delle ore (05:00 -> 23:00) a sinistra.
   */
  buildStaticTimelineHours() {
    const labels = [];
    for (let hour = TIMELINE_START_HOUR; hour < TIMELINE_END_HOUR; hour++) {
      const formatted = `${String(hour).padStart(2, '0')}:00`;
      labels.push(`<div class="hour-label">${formatted}</div>`);
    }
    this.el.timelineHours.innerHTML = labels.join('');
  }

  /**
   * Collega tutti gli eventi dell'interfaccia usando la tecnica dell'Event Delegation:
   * invece di attaccare decine di listener a ogni singolo blocco (che viene ridisegnato),
   * ascoltiamo un solo click sul contenitore padre e scopriamo chi è stato toccato!
   */
  bindEvents() {
    // Eventi Barra Cloud & Modale Auth
    this.el.btnAuth.addEventListener('click', () => this.handlers.onAuthButtonClick());
    this.el.btnCloseAuth.addEventListener('click', () => this.closeAuthModal());
    this.el.btnCancelAuth.addEventListener('click', () => this.closeAuthModal());
    this.el.authModal.addEventListener('click', (event) => {
      if (event.target === this.el.authModal) this.closeAuthModal();
    });

    this.el.authModal.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      btn.addEventListener('click', () => this.setAuthMode(btn.dataset.authMode));
    });

    this.el.authForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      await this.handleAuthSubmit();
    });

    // Navigazione date
    this.el.btnPrevDay.addEventListener('click', () => this.handlers.onShiftDate(-1));
    this.el.btnToday.addEventListener('click', () => this.handlers.onSelectDate(DayAgenda.getTodayISO()));
    this.el.btnNextDay.addEventListener('click', () => this.handlers.onShiftDate(1));

    // Nuovo blocco (bottone desktop) + ricerca live timeline
    this.el.btnNewBlockDesktop.addEventListener('click', () => this.openCreateModal());
    this.el.timelineSearch.addEventListener('input', (event) => {
      this.searchQuery = event.target.value;
      this.handlers.onSearchChange(this.searchQuery);
    });

    // Eventi Focus Timer Banner
    this.el.btnFocusToggle.addEventListener('click', () => this.handlers.onFocusToggle());
    this.el.btnFocusComplete.addEventListener('click', () => this.handlers.onFocusComplete());
    this.el.btnFocusStop.addEventListener('click', () => this.handlers.onFocusStop());

    // Event Delegation sulle Top 3 Priorità
    this.el.prioritiesList.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-priority-toggle]');
      if (!btn) return;
      this.handlers.onToggleBlockDone(btn.dataset.priorityToggle);
    });

    // Event Delegation sulla Timeline (slot vuoti + pulsanti nei blocchi + blocco stesso)
    this.el.timelineTrack.addEventListener('click', (event) => {
      const statusBtn = event.target.closest('[data-action="cycle-status"]');
      if (statusBtn) {
        event.stopPropagation();
        this.handlers.onCycleStatus(statusBtn.dataset.id);
        return;
      }

      const priorityBtn = event.target.closest('[data-action="toggle-priority"]');
      if (priorityBtn) {
        event.stopPropagation();
        this.handlers.onTogglePriority(priorityBtn.dataset.id);
        return;
      }

      const focusBtn = event.target.closest('[data-action="start-focus"]');
      if (focusBtn) {
        event.stopPropagation();
        this.handlers.onStartFocus(focusBtn.dataset.id);
        return;
      }

      const blockEl = event.target.closest('[data-block-id]');
      if (blockEl) {
        this.handlers.onRequestEditBlock(blockEl.dataset.blockId);
        return;
      }

      const slotBtn = event.target.closest('[data-slot-hour]');
      if (slotBtn) {
        const hour = Number(slotBtn.dataset.slotHour);
        const start = `${String(hour).padStart(2, '0')}:00`;
        const end = `${String(Math.min(hour + 1, TIMELINE_END_HOUR)).padStart(2, '0')}:00`;
        this.openCreateModal({ startTime: start, endTime: end });
      }
    });

    // Vista settimanale
    this.el.weekStrip.addEventListener('click', (event) => {
      const dayBtn = event.target.closest('[data-date]');
      if (!dayBtn) return;
      this.handlers.onSelectDate(dayBtn.dataset.date);
    });

    // Switcher Statistiche Settimanali + Export JSON/CSV
    this.el.btnPrevWeek.addEventListener('click', () => this.handlers.onShiftWeek(-1));
    this.el.btnCurrWeek.addEventListener('click', () => this.handlers.onSelectCurrentWeek());
    this.el.btnExportJson.addEventListener('click', () => this.handlers.onExportJSON());
    this.el.btnExportCsv.addEventListener('click', () => this.handlers.onExportCSV());

    // Daily Review Serale
    this.el.reviewEnergyGroup.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-energy]');
      if (!btn) return;
      this.setEnergySelection(Number(btn.dataset.energy));
    });

    this.el.reviewForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handlers.onSaveDailyReview({
        energyScore: this.selectedEnergy,
        reflection: this.el.reviewReflection.value,
      });
    });

    // Quick Capture: aggiunta e azioni sugli appunti
    this.el.quickForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.el.quickInput.value.trim();
      if (!text) return;
      this.handlers.onAddQuickNote(text);
      this.el.quickInput.value = '';
    });

    this.el.quickList.addEventListener('click', (event) => {
      const convertBtn = event.target.closest('[data-action="convert-note"]');
      if (convertBtn) {
        this.openCreateModal({
          title: convertBtn.dataset.noteText,
          fromNoteId: convertBtn.dataset.noteId,
        });
        return;
      }

      const deleteBtn = event.target.closest('[data-action="delete-note"]');
      if (deleteBtn) {
        this.handlers.onDeleteQuickNote(deleteBtn.dataset.noteId);
      }
    });

    // Template giornalieri (applica + elimina personalizzato + salva giornata come template)
    this.el.templateList.addEventListener('click', (event) => {
      const deleteBtn = event.target.closest('[data-delete-template-id]');
      if (deleteBtn) {
        this.handlers.onDeleteCustomTemplate(deleteBtn.dataset.deleteTemplateId);
        return;
      }
      const applyBtn = event.target.closest('[data-template-id]');
      if (!applyBtn) return;
      this.handlers.onApplyTemplate(applyBtn.dataset.templateId);
    });

    this.el.btnToggleSaveTpl.addEventListener('click', () => {
      this.el.saveTemplateForm.hidden = !this.el.saveTemplateForm.hidden;
      if (!this.el.saveTemplateForm.hidden) {
        this.el.tplNameInput.focus();
      }
    });

    this.el.btnCancelSaveTpl.addEventListener('click', () => {
      this.el.saveTemplateForm.hidden = true;
      this.el.saveTemplateForm.reset();
    });

    this.el.saveTemplateForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = this.el.tplNameInput.value.trim();
      const description = this.el.tplDescInput.value.trim();
      if (!name) return;
      const saved = this.handlers.onSaveCurrentDayAsTemplate({ name, description });
      if (saved) {
        this.el.saveTemplateForm.reset();
        this.el.saveTemplateForm.hidden = true;
      }
    });

    // Azioni rapide dentro il modale blocco (±15m, Durata, Focus, Rimanda a domani)
    this.el.blockQuickActions.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-quick-action]');
      const id = this.el.fieldId.value;
      if (!btn || !id) return;

      const action = btn.dataset.quickAction;
      this.hideFormError();

      try {
        if (action === 'shift-back') {
          const updated = this.handlers.onShiftBlock(id, -15);
          if (updated) this.syncModalTimes(updated);
        } else if (action === 'shift-forward') {
          const updated = this.handlers.onShiftBlock(id, 15);
          if (updated) this.syncModalTimes(updated);
        } else if (action === 'shrink') {
          const updated = this.handlers.onResizeBlock(id, -15);
          if (updated) this.syncModalTimes(updated);
        } else if (action === 'extend') {
          const updated = this.handlers.onResizeBlock(id, 15);
          if (updated) this.syncModalTimes(updated);
        } else if (action === 'start-focus') {
          this.handlers.onStartFocus(id);
          this.closeModal();
        } else if (action === 'move-tomorrow') {
          this.handlers.onMoveBlockToTomorrow(id);
          this.closeModal();
        }
      } catch (error) {
        this.showFormError(error.message);
      }
    });

    // Navigazione inferiore mobile (4 pilastri + CTA contestuale) + Sub-tab Agenda + Switcher PC
    this.el.mobileNav.addEventListener('click', (event) => {
      const ctaBtn = event.target.closest('[data-action="open-primary-cta"]');
      if (ctaBtn) {
        if (this.activeMobileTab === 'health') {
          this.handlers.onOpenScanner();
        } else if (this.activeMobileTab === 'kakebo') {
          this.handlers.onOpenNewFinanceEntry();
        } else if (this.activeMobileTab === 'planning') {
          this.handlers.onOpenNewPlan();
        } else {
          this.openCreateModal();
        }
        return;
      }

      const tabBtn = event.target.closest('[data-tab]');
      if (tabBtn) {
        this.setMobileTab(tabBtn.dataset.tab);
      }
    });

    const agendaSubtabs = document.getElementById('agenda-subtabs');
    if (agendaSubtabs) {
      agendaSubtabs.addEventListener('click', (event) => {
        const subBtn = event.target.closest('[data-agenda-subtab]');
        if (!subBtn) return;
        this.setAgendaSubtab(subBtn.dataset.agendaSubtab);
      });
    }

    const workspaceBar = document.getElementById('workspace-bar');
    if (workspaceBar) {
      workspaceBar.addEventListener('click', (event) => {
        const wsBtn = event.target.closest('[data-workspace-tab]');
        if (!wsBtn) return;
        this.setWorkspace(wsBtn.dataset.workspaceTab);
      });
    }

    // Pulsanti rapidi "師 Sensei" presenti nell'Header Agenda e Kakebo (1 tap su iPhone!)
    document.querySelectorAll('[data-open-sensei]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.setWorkspace('coach');
        if (this.handlers.onOpenCoach) this.handlers.onOpenCoach();
      });
    });

    // Eventi del Bottom Sheet / Modale
    this.el.btnCloseModal.addEventListener('click', () => this.closeModal());
    this.el.btnCancelModal.addEventListener('click', () => this.closeModal());
    this.el.modal.addEventListener('click', (event) => {
      if (event.target === this.el.modal) this.closeModal();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (!this.el.modal.hidden) this.closeModal();
        if (!this.el.authModal.hidden) this.closeAuthModal();
      }
    });

    this.el.blockForm.addEventListener('submit', (event) => {
      event.preventDefault();
      this.handleFormSubmit();
    });

    this.el.btnDeleteBlock.addEventListener('click', () => {
      const id = this.el.fieldId.value;
      if (!id) return;
      this.handlers.onDeleteBlock(id);
      this.closeModal();
    });
  }

  // --- RENDER COMPLETO -------------------------------------------------------

  /**
   * Metodo principale chiamato dal controller ogni volta che lo stato cambia.
   */
  render({ agenda, weekDays, weeklyStats, quickNotes, templates, dailyReview, focusSnapshot, searchQuery = '' }) {
    this.renderHeader(agenda);
    this.renderPriorities(agenda);
    this.renderFocusBanner(focusSnapshot);
    this.renderTimeline(agenda, searchQuery);
    this.renderWeekStrip(weekDays, agenda.date, agenda.getTotalPlannedMinutes());
    this.renderWeeklyStats(weeklyStats);
    this.renderDailyReview(dailyReview);
    this.renderQuickNotes(quickNotes);
    this.renderTemplates(templates);
  }

  /** Aggiorna il banner live del Focus Timer e il titolo della scheda browser. */
  renderFocusBanner(snapshot) {
    if (!snapshot || !snapshot.active) {
      this.el.focusBanner.hidden = true;
      document.title = 'Techo — Agenda & Kakebo';
      return;
    }

    this.el.focusBanner.hidden = false;
    this.el.focusBlockTitle.textContent = snapshot.blockTitle;
    this.el.focusCountdown.textContent = snapshot.formattedRemaining;
    this.el.focusProgressFill.style.width = `${snapshot.progressPercent}%`;
    this.el.btnFocusToggle.textContent = snapshot.isPaused ? 'Riprendi' : 'Pausa';

    document.title = `${snapshot.formattedRemaining} — ${snapshot.blockTitle}`;
  }

  renderHeader(agenda) {
    const todayISO = DayAgenda.getTodayISO();
    this.el.dateKicker.textContent = agenda.date === todayISO ? 'OGGI' : agenda.date;
    this.el.dateTitle.textContent = this.formatItalianDate(agenda.date);

    const stats = agenda.getStats();
    this.el.progressSummary.textContent = stats.summaryLabel;
    this.el.progressPercent.textContent = `${stats.completionPercent}%`;
    this.el.progressFill.style.width = `${stats.completionPercent}%`;
    this.el.progressBarRole.setAttribute('aria-valuenow', String(stats.completionPercent));

    // I contatori separati che hai richiesto: attive vs completate / saltate
    this.el.statsPills.innerHTML = `
      <span class="stat-pill">
        <span class="stat-dot stat-dot--active"></span>
        Attive: <strong>${stats.active}</strong>
      </span>
      <span class="stat-pill">
        <span class="stat-dot stat-dot--done"></span>
        Completate: <strong>${stats.done}</strong>
      </span>
      <span class="stat-pill">
        <span class="stat-dot stat-dot--skipped"></span>
        Saltate: <strong>${stats.skipped}</strong>
      </span>
    `;
  }

  renderPriorities(agenda) {
    const priorities = agenda.getTopPriorities();
    this.el.prioritiesCount.textContent = `${priorities.length} / 3`;

    if (priorities.length === 0) {
      this.el.prioritiesList.innerHTML =
        '<p class="empty-hint">Tocca la stella ★ su un blocco per metterlo tra le Top 3 Priorità.</p>';
      return;
    }

    this.el.prioritiesList.innerHTML = priorities
      .map(
        (block) => `
        <button
          type="button"
          class="priority-item ${block.isDone ? 'priority-item--done' : ''}"
          data-priority-toggle="${block.id}"
        >
          <span class="priority-check" aria-hidden="true">${block.isDone ? '✓' : ''}</span>
          <span class="priority-title">${this.escapeHtml(block.title)}</span>
          <span class="priority-time tabular">${block.startTime}</span>
        </button>
      `
      )
      .join('');
  }

  renderTimeline(agenda, searchQuery = '') {
    const startMinutesBase = TIMELINE_START_HOUR * 60;
    const endMinutesBase = TIMELINE_END_HOUR * 60;

    // 1. Griglia di sfondo cliccabile (18 slot da 05:00 a 22:00)
    const slotsHtml = [];
    for (let hour = TIMELINE_START_HOUR; hour < TIMELINE_END_HOUR; hour++) {
      slotsHtml.push(
        `<button type="button" class="hour-slot" data-slot-hour="${hour}" aria-label="Crea blocco alle ${String(hour).padStart(2, '0')}:00"></button>`
      );
    }

    // 2. Blocchi filtrati (se ricerca attiva) e posizionati matematicamente
    const visibleBlocks = searchQuery ? agenda.searchBlocks(searchQuery) : agenda.blocks;

    const blocksHtml = visibleBlocks
      .filter((b) => b.endMinutes > startMinutesBase && b.startMinutes < endMinutesBase)
      .map((block) => {
        const clampedStart = Math.max(block.startMinutes, startMinutesBase);
        const clampedEnd = Math.min(block.endMinutes, endMinutesBase);

        const topPx = ((clampedStart - startMinutesBase) / 60) * HOUR_HEIGHT_PX;
        const heightPx = Math.max(40, ((clampedEnd - clampedStart) / 60) * HOUR_HEIGHT_PX - 4);

        const focusTrigger =
          block.status === TASK_STATUSES.IN_PROGRESS
            ? `<button type="button" class="block-icon-btn" data-action="start-focus" data-id="${block.id}" aria-label="Avvia Focus Timer" title="Avvia Focus Timer">▶</button>`
            : '';

        return `
          <article
            class="task-block"
            data-block-id="${block.id}"
            data-category="${block.category}"
            data-status="${block.status}"
            style="top: ${topPx}px; height: ${heightPx}px;"
          >
            <div class="task-block-main">
              <div class="task-block-title">${this.escapeHtml(block.title)}</div>
              <div class="task-block-meta tabular">
                <span>${block.startTime}–${block.endTime}</span>
                <span>·</span>
                <span>${block.formattedDuration}</span>
              </div>
            </div>
            <div class="task-block-actions">
              ${focusTrigger}
              <button
                type="button"
                class="block-icon-btn ${block.isPriority ? 'block-icon-btn--priority' : ''}"
                data-action="toggle-priority"
                data-id="${block.id}"
                aria-label="Priorità"
                title="Top 3 Priorità"
              >${block.isPriority ? '★' : '☆'}</button>
              <button
                type="button"
                class="status-chip"
                data-action="cycle-status"
                data-id="${block.id}"
                data-status="${block.status}"
                title="Tocca per cambiare stato"
              >${STATUS_LABELS[block.status]}</button>
            </div>
          </article>
        `;
      })
      .join('');

    // 3. Linea temporale "Adesso" (solo se stiamo guardando la data odierna)
    const nowLineHtml = this.buildNowIndicatorHtml(agenda.date);

    this.el.timelineTrack.innerHTML = slotsHtml.join('') + blocksHtml + nowLineHtml;
  }

  /**
   * Calcola la posizione esatta della linea rossa "Adesso".
   * Restituisce stringa vuota se non è oggi oppure se siamo fuori fascia 05:00-23:00.
   */
  buildNowIndicatorHtml(agendaDate) {
    if (agendaDate !== DayAgenda.getTodayISO()) return '';

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const minMinutes = TIMELINE_START_HOUR * 60;
    const maxMinutes = TIMELINE_END_HOUR * 60;

    if (nowMinutes < minMinutes || nowMinutes > maxMinutes) return '';

    const topPx = ((nowMinutes - minMinutes) / 60) * HOUR_HEIGHT_PX;
    const label = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    return `
      <div class="now-indicator" id="now-indicator" style="top: ${topPx}px;">
        <span class="now-dot"></span>
        <span class="now-line"></span>
        <span class="now-badge tabular">${label}</span>
      </div>
    `;
  }

  /** Aggiorna solo la linea "Adesso" ogni minuto senza dover ridisegnare tutto. */
  refreshNowIndicator(agendaDate) {
    const existing = document.getElementById('now-indicator');
    if (existing) existing.remove();
    const html = this.buildNowIndicatorHtml(agendaDate);
    if (html) {
      this.el.timelineTrack.insertAdjacentHTML('beforeend', html);
    }
  }

  renderWeekStrip(weekDays, selectedDate, totalPlannedMinutes) {
    const hours = Math.floor(totalPlannedMinutes / 60);
    const mins = totalPlannedMinutes % 60;
    const plannedLabel = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    this.el.plannedTotal.textContent = `${plannedLabel} pianificate`;

    this.el.weekStrip.innerHTML = weekDays
      .map(
        (day) => `
        <button
          type="button"
          class="week-day-btn ${day.date === selectedDate ? 'week-day-btn--active' : ''}"
          data-date="${day.date}"
        >
          <span class="week-day-name">${day.shortName}</span>
          <span class="week-day-num tabular">${day.dayNumber}</span>
          <span class="week-day-dot ${day.hasBlocks ? 'week-day-dot--visible' : ''}"></span>
        </button>
      `
      )
      .join('');
  }

  /**
   * Disegna il pannello delle Statistiche Settimanali usando i dati pre-calcolati
   * dal modello OOP `WeeklyStats` (zero logica di calcolo dentro la UI!).
   */
  renderWeeklyStats(weeklyStats) {
    if (!weeklyStats) return;

    this.el.statsWeekRange.textContent =
      `${this.formatShortDayMonth(weeklyStats.startDate)} – ${this.formatShortDayMonth(weeklyStats.endDate)}`;

    this.el.statsKpiGrid.innerHTML = `
      <div class="kpi-box">
        <span class="kpi-label">Pianificate</span>
        <span class="kpi-value">${weeklyStats.formattedTotalPlanned}</span>
        <span class="kpi-sub">${weeklyStats.totalBlocks} blocchi</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-label">Completate</span>
        <span class="kpi-value">${weeklyStats.formattedTotalCompleted}</span>
        <span class="kpi-sub">${weeklyStats.completedBlocks} fatti</span>
      </div>
      <div class="kpi-box">
        <span class="kpi-label">Tasso</span>
        <span class="kpi-value">${weeklyStats.totalCompletionRate}%</span>
        <span class="kpi-sub">${weeklyStats.skippedBlocks} saltati</span>
      </div>
    `;

    if (weeklyStats.categories.length === 0) {
      this.el.statsCategories.innerHTML =
        '<p class="empty-hint">Nessun blocco pianificato in questa settimana.</p>';
      return;
    }

    // Scaliamo la barra "pianificato" rispetto alla categoria con più minuti della settimana,
    // così a colpo d'occhio vedi sia il peso relativo della categoria sia quanto hai completato!
    const maxPlanned = Math.max(...weeklyStats.categories.map((c) => c.plannedMinutes), 1);

    this.el.statsCategories.innerHTML = weeklyStats.categories
      .map((cat) => {
        const plannedWidthPct = Math.round((cat.plannedMinutes / maxPlanned) * 100);
        const completedWidthPct = Math.round((cat.completedMinutes / maxPlanned) * 100);
        const skippedMeta =
          cat.skippedMinutes > 0
            ? `<span class="cat-stat-skipped tabular">Saltati: ${cat.formattedSkipped}</span>`
            : '';

        return `
          <div class="cat-stat-row" data-category="${cat.category}">
            <div class="cat-stat-top">
              <span class="cat-stat-name">
                <span class="cat-stat-dot" aria-hidden="true"></span>
                ${this.escapeHtml(cat.label)}
              </span>
              <span class="cat-stat-values tabular">
                ${cat.formattedCompleted} / ${cat.formattedPlanned} · <strong>${cat.completionRate}%</strong>
              </span>
            </div>
            <div class="cat-bar-track" aria-label="${this.escapeHtml(cat.label)}: ${cat.completionRate}% completato">
              <div class="cat-bar-planned" style="width: ${plannedWidthPct}%"></div>
              <div class="cat-bar-completed" style="width: ${completedWidthPct}%"></div>
            </div>
            ${skippedMeta}
          </div>
        `;
      })
      .join('');
  }

  renderQuickNotes(notes) {
    this.el.quickCount.textContent = String(notes.length);

    if (notes.length === 0) {
      this.el.quickList.innerHTML =
        '<p class="empty-hint">Nessun appunto in sospeso. Scrivi qui sopra per liberare la mente.</p>';
      return;
    }

    this.el.quickList.innerHTML = notes
      .map(
        (note) => `
        <div class="quick-item">
          <span class="quick-item-text">${this.escapeHtml(note.text)}</span>
          <div class="quick-item-actions">
            <button
              type="button"
              class="btn"
              data-action="convert-note"
              data-note-id="${note.id}"
              data-note-text="${this.escapeHtml(note.text)}"
              title="Trasforma in blocco orario"
            >→ Blocca</button>
            <button
              type="button"
              class="btn btn-ghost"
              data-action="delete-note"
              data-note-id="${note.id}"
              aria-label="Elimina appunto"
            >✕</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  renderDailyReview(review) {
    const score = review ? review.energyScore : 3;
    const reflection = review ? review.reflection : '';
    this.setEnergySelection(score);
    // Evita di sovrascrivere il campo mentre l'utente ci sta digitando dentro
    if (document.activeElement !== this.el.reviewReflection) {
      this.el.reviewReflection.value = reflection;
    }
  }

  setEnergySelection(score) {
    this.selectedEnergy = score;
    const label = ENERGY_LABELS[score] ?? 'Stabile';
    this.el.reviewEnergyLabel.textContent = `Energia: ${score}/5 · ${label}`;
    this.el.reviewEnergyGroup.querySelectorAll('[data-energy]').forEach((btn) => {
      btn.classList.toggle('energy-btn--active', Number(btn.dataset.energy) === score);
    });
  }

  renderTemplates(templates) {
    this.el.templateList.innerHTML = templates
      .map(
        (tpl) => `
        <div class="template-card">
          <div class="template-info">
            <span class="template-name">
              ${this.escapeHtml(tpl.name)}
              ${tpl.isCustom ? '<span class="template-badge">Cloud</span>' : ''}
            </span>
            <span class="template-desc">${this.escapeHtml(tpl.description)} (${tpl.blocks.length} blocchi)</span>
          </div>
          <div class="template-card-actions">
            <button type="button" class="btn btn-compact" data-template-id="${tpl.id}">Applica</button>
            ${
              tpl.isCustom
                ? `<button type="button" class="btn btn-ghost btn-compact" data-delete-template-id="${tpl.id}" aria-label="Elimina template">✕</button>`
                : ''
            }
          </div>
        </div>
      `
      )
      .join('');
  }

  // --- MODALE CREAZIONE / MODIFICA -------------------------------------------

  openCreateModal({ title = '', startTime = '09:00', endTime = '10:00', category = 'focus', fromNoteId = '' } = {}) {
    this.el.modalTitle.textContent = fromNoteId ? 'Trasforma in blocco' : 'Nuovo blocco';
    this.el.fieldId.value = '';
    this.el.fieldNoteId.value = fromNoteId;
    this.el.fieldTitle.value = title;
    this.el.fieldStart.value = startTime;
    this.el.fieldEnd.value = endTime;
    this.el.fieldCategory.value = category;
    this.el.fieldStatus.value = TASK_STATUSES.TODO;
    this.el.fieldPriority.checked = false;
    this.el.fieldNotes.value = '';
    this.el.blockQuickActions.hidden = true;
    this.el.btnDeleteBlock.hidden = true;
    this.hideFormError();

    this.el.modal.hidden = false;
    setTimeout(() => this.el.fieldTitle.focus(), 40);
  }

  openEditModal(block) {
    this.el.modalTitle.textContent = 'Modifica blocco';
    this.el.fieldId.value = block.id;
    this.el.fieldNoteId.value = '';
    this.el.fieldTitle.value = block.title;
    this.el.fieldStart.value = block.startTime;
    this.el.fieldEnd.value = block.endTime;
    this.el.fieldCategory.value = block.category;
    this.el.fieldStatus.value = block.status;
    this.el.fieldPriority.checked = block.isPriority;
    this.el.fieldNotes.value = block.notes;
    this.el.blockQuickActions.hidden = false;
    this.el.btnDeleteBlock.hidden = false;
    this.hideFormError();

    this.el.modal.hidden = false;
  }

  syncModalTimes(block) {
    this.el.fieldStart.value = block.startTime;
    this.el.fieldEnd.value = block.endTime;
  }

  closeModal() {
    this.el.modal.hidden = true;
    this.hideFormError();
  }

  handleFormSubmit() {
    const payload = {
      id: this.el.fieldId.value || null,
      fromNoteId: this.el.fieldNoteId.value || null,
      title: this.el.fieldTitle.value,
      startTime: this.el.fieldStart.value,
      endTime: this.el.fieldEnd.value,
      category: this.el.fieldCategory.value,
      status: this.el.fieldStatus.value,
      isPriority: this.el.fieldPriority.checked,
      notes: this.el.fieldNotes.value,
    };

    try {
      this.handlers.onSaveBlock(payload);
      this.closeModal();
    } catch (error) {
      // Gli errori di validazione arrivano direttamente da TaskBlock / DayAgenda!
      this.showFormError(error.message);
    }
  }

  showFormError(message) {
    this.el.formError.textContent = message;
    this.el.formError.hidden = false;
  }

  hideFormError() {
    this.el.formError.textContent = '';
    this.el.formError.hidden = true;
  }

  // --- STATO CLOUD & MODALE AUTENTICAZIONE (Step 3) --------------------------

  /** Aggiorna l'indicatore in alto (es. "Cloud sincronizzato", "Salvataggio...", "Locale"). */
  renderCloudStatus({ state, label, user }) {
    this.el.syncStatus.dataset.state = state;
    this.el.syncLabel.textContent = label;

    if (user) {
      this.el.userEmail.textContent = user.email;
      this.el.userEmail.hidden = false;
      this.el.btnAuth.textContent = 'Esci';
    } else {
      this.el.userEmail.textContent = '';
      this.el.userEmail.hidden = true;
      this.el.btnAuth.textContent = 'Accedi Cloud';
    }
  }

  openAuthModal(initialError = '') {
    this.setAuthMode('signin');
    this.el.authEmail.value = '';
    this.el.authPassword.value = '';
    this.clearAuthMessages();
    if (initialError) this.showAuthError(initialError);
    this.el.authModal.hidden = false;
    setTimeout(() => this.el.authEmail.focus(), 40);
  }

  closeAuthModal() {
    this.el.authModal.hidden = true;
    this.clearAuthMessages();
  }

  setAuthMode(mode) {
    this.authMode = mode;
    const isSignIn = mode === 'signin';
    this.el.authModalTitle.textContent = isSignIn ? 'Accedi al Cloud' : 'Crea il tuo account';
    this.el.btnSubmitAuth.textContent = isSignIn ? 'Accedi' : 'Registrati';
    this.el.authPassword.autocomplete = isSignIn ? 'current-password' : 'new-password';

    this.el.authModal.querySelectorAll('[data-auth-mode]').forEach((btn) => {
      btn.classList.toggle('auth-mode-btn--active', btn.dataset.authMode === mode);
    });
    this.clearAuthMessages();
  }

  async handleAuthSubmit() {
    const email = this.el.authEmail.value.trim();
    const password = this.el.authPassword.value;
    this.clearAuthMessages();

    if (!email || password.length < 6) {
      this.showAuthError('Inserisci una email valida e una password di almeno 6 caratteri.');
      return;
    }

    this.el.btnSubmitAuth.disabled = true;
    this.el.btnSubmitAuth.textContent = 'Attendere...';

    try {
      const result = await this.handlers.onAuthSubmit({
        mode: this.authMode,
        email,
        password,
      });

      if (result?.needsEmailConfirmation) {
        this.showAuthInfo(
          'Account creato! Controlla la tua email per cliccare il link di conferma, poi accedi.'
        );
      } else {
        this.closeAuthModal();
      }
    } catch (error) {
      this.showAuthError(error.message);
    } finally {
      this.el.btnSubmitAuth.disabled = false;
      this.el.btnSubmitAuth.textContent = this.authMode === 'signin' ? 'Accedi' : 'Registrati';
    }
  }

  showAuthError(msg) {
    this.el.authError.textContent = msg;
    this.el.authError.hidden = false;
  }

  showAuthInfo(msg) {
    this.el.authInfo.textContent = msg;
    this.el.authInfo.hidden = false;
  }

  clearAuthMessages() {
    this.el.authError.hidden = true;
    this.el.authError.textContent = '';
    this.el.authInfo.hidden = true;
    this.el.authInfo.textContent = '';
  }

  // --- NAVIGAZIONE MOBILE & FEEDBACK -----------------------------------------

  setWorkspace(workspaceName) {
    this.activeMobileTab = workspaceName;

    document.querySelectorAll('.workspace-view').forEach((view) => {
      view.hidden = view.dataset.workspace !== workspaceName;
    });

    document.querySelectorAll('[data-workspace-tab]').forEach((btn) => {
      btn.classList.toggle('workspace-tab-btn--active', btn.dataset.workspaceTab === workspaceName);
    });

    this.el.mobileNav.querySelectorAll('[data-tab]').forEach((btn) => {
      btn.classList.toggle('nav-tab-btn--active', btn.dataset.tab === workspaceName);
    });
  }

  setMobileTab(tabName) {
    if (tabName === 'day') {
      this.setWorkspace('agenda');
      this.setAgendaSubtab('day');
      return;
    }
    this.setWorkspace(tabName);
  }

  setAgendaSubtab(subtab) {
    this.activeAgendaSubtab = subtab;
    document.querySelectorAll('[data-agenda-subtab]').forEach((btn) => {
      btn.classList.toggle('agenda-subtab-btn--active', btn.dataset.agendaSubtab === subtab);
    });

    const panels = document.querySelectorAll('[data-panel]');
    panels.forEach((panel) => {
      const pName = panel.dataset.panel;
      const isVisible =
        subtab === 'tools'
          ? pName === 'quick' || pName === 'templates'
          : pName === subtab;
      panel.classList.toggle('mobile-hidden', !isVisible);
    });
  }

  showToast(message) {
    this.el.toast.textContent = message;
    this.el.toast.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.el.toast.hidden = true;
    }, 2600);
  }

  // --- HELPER DI FORMATTAZIONE E SICUREZZA -----------------------------------

  formatItalianDate(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('it-IT', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(dateObj);
  }

  formatShortDayMonth(isoDate) {
    const [year, month, day] = isoDate.split('-').map(Number);
    const dateObj = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat('it-IT', {
      day: 'numeric',
      month: 'short',
    }).format(dateObj);
  }

  /**
   * Converte caratteri speciali HTML (<, >, ", &) in entità sicure.
   * Impedisce che un titolo come "<script>..." venga eseguito dal browser (protezione XSS).
   */
  escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
