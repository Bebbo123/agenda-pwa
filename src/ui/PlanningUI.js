/**
 * PlanningUI.js
 * -----------------------------------------------------------------------------
 * Interfaccia OOP dedicata al modulo PIANIFICAZIONE MULTI-ORIZZONTE
 * (Settimanale · Mensile · Trimestrale · Annuale):
 * - Bussola 4 Orizzonti con % media per periodo
 * - Navigatore periodo (`‹` `Corrente` `›` + `+ Obiettivo`)
 * - Card Obiettivi con milestone spuntabili, aggiunta rapida tappe,
 *   regolazione progresso ±25% e pulsante `→ Timeline` per trasformare un
 *   obiettivo in un blocco orario giornaliero.
 */

import { GoalPlan, HORIZON_LABELS } from '../models/GoalPlan.js';

export class PlanningUI {
  constructor(handlers) {
    this.handlers = handlers;

    this.el = {
      compass: document.getElementById('planning-compass'),
      horizonKicker: document.getElementById('planning-horizon-kicker'),
      periodTitle: document.getElementById('planning-period-title'),
      btnPrevPeriod: document.getElementById('btn-plan-prev'),
      btnCurrPeriod: document.getElementById('btn-plan-curr'),
      btnNextPeriod: document.getElementById('btn-plan-next'),
      btnNewPlan: document.getElementById('btn-plan-new'),
      plansGrid: document.getElementById('planning-grid'),

      // Modale Nuovo Obiettivo
      planModal: document.getElementById('plan-modal'),
      planForm: document.getElementById('plan-form'),
      planHorizon: document.getElementById('plan-horizon'),
      planPeriodKey: document.getElementById('plan-period-key'),
      planTitle: document.getElementById('plan-title'),
      planCategory: document.getElementById('plan-category'),
      planMilestones: document.getElementById('plan-milestones'),
      planNotes: document.getElementById('plan-notes'),
      planError: document.getElementById('plan-error'),
      btnClosePlan: document.getElementById('btn-close-plan'),
      btnCancelPlan: document.getElementById('btn-cancel-plan'),
    };

    this.bindEvents();
  }

  bindEvents() {
    // Bussola 4 Orizzonti
    this.el.compass.addEventListener('click', (event) => {
      const card = event.target.closest('[data-horizon]');
      if (!card) return;
      this.handlers.onSelectHorizon(card.dataset.horizon);
    });

    // Navigazione periodi
    this.el.btnPrevPeriod.addEventListener('click', () => this.handlers.onShiftPeriod(-1));
    this.el.btnCurrPeriod.addEventListener('click', () => this.handlers.onResetPeriod());
    this.el.btnNextPeriod.addEventListener('click', () => this.handlers.onShiftPeriod(1));
    this.el.btnNewPlan.addEventListener('click', () => this.openPlanModal());

    // Event Delegation sulle Card Obiettivi
    this.el.plansGrid.addEventListener('click', (event) => {
      const krToggle = event.target.closest('[data-toggle-kr]');
      if (krToggle) {
        this.handlers.onToggleKeyResult(krToggle.dataset.planId, krToggle.dataset.toggleKr);
        return;
      }

      const krRemove = event.target.closest('[data-remove-kr]');
      if (krRemove) {
        this.handlers.onRemoveKeyResult(krRemove.dataset.planId, krRemove.dataset.removeKr);
        return;
      }

      const progBtn = event.target.closest('[data-adjust-progress]');
      if (progBtn) {
        this.handlers.onAdjustProgress(
          progBtn.dataset.planId,
          Number(progBtn.dataset.adjustProgress)
        );
        return;
      }

      const doneBtn = event.target.closest('[data-toggle-plan-done]');
      if (doneBtn) {
        this.handlers.onTogglePlanCompleted(doneBtn.dataset.togglePlanDone);
        return;
      }

      const timelineBtn = event.target.closest('[data-send-timeline]');
      if (timelineBtn) {
        this.handlers.onSendToTimeline(timelineBtn.dataset.sendTimeline);
        return;
      }

      const delBtn = event.target.closest('[data-delete-plan]');
      if (delBtn) {
        this.handlers.onDeletePlan(delBtn.dataset.deletePlan);
      }
    });

    // Aggiunta rapida tappa (milestone) dentro la card
    this.el.plansGrid.addEventListener('submit', (event) => {
      const form = event.target.closest('[data-kr-form]');
      if (!form) return;
      event.preventDefault();
      const input = form.querySelector('input');
      const text = input?.value.trim() ?? '';
      if (!text) return;
      this.handlers.onAddKeyResult(form.dataset.krForm, text);
    });

    // Modale Nuovo Obiettivo
    this.el.btnClosePlan.addEventListener('click', () => (this.el.planModal.hidden = true));
    this.el.btnCancelPlan.addEventListener('click', () => (this.el.planModal.hidden = true));
    this.el.planModal.addEventListener('click', (e) => {
      if (e.target === this.el.planModal) this.el.planModal.hidden = true;
    });

    this.el.planHorizon.addEventListener('change', () => {
      const h = this.el.planHorizon.value;
      const todayISO = new Date().toISOString().slice(0, 10);
      this.el.planPeriodKey.value = GoalPlan.getPeriodKeyForDate(h, todayISO);
    });

    this.el.planForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handlePlanSubmit();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.el.planModal.hidden) {
        this.el.planModal.hidden = true;
      }
    });
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render({ activeHorizon, activePeriodKey, periodLabel, summary, plans }) {
    this.activeHorizon = activeHorizon;
    this.activePeriodKey = activePeriodKey;

    this.el.horizonKicker.textContent = `PIANIFICAZIONE ${HORIZON_LABELS[activeHorizon].toUpperCase()}`;
    this.el.periodTitle.textContent = periodLabel;

    // 1. Bussola 4 Orizzonti
    this.el.compass.innerHTML = summary.cards
      .map(
        (card) => `
        <button
          type="button"
          class="horizon-card ${card.horizon === activeHorizon ? 'horizon-card--active' : ''}"
          data-horizon="${card.horizon}"
        >
          <div class="horizon-card-top">
            <span class="horizon-card-label">${card.label}</span>
            <span class="horizon-card-pct tabular">${card.avgProgress}%</span>
          </div>
          <span class="horizon-card-meta tabular">${card.completed}/${card.total} completati · ${card.periodKey}</span>
          <div class="progress-track">
            <div class="progress-fill" style="width: ${card.avgProgress}%"></div>
          </div>
        </button>
      `
      )
      .join('');

    // 2. Lista Obiettivi del periodo selezionato
    if (plans.length === 0) {
      this.el.plansGrid.innerHTML = `
        <section class="panel-card">
          <p class="empty-hint">Nessun obiettivo ${HORIZON_LABELS[activeHorizon].toLowerCase()} per <strong>${this.escapeHtml(periodLabel)}</strong>. Tocca <strong>+ Obiettivo</strong> per definire le tue priorità di questo periodo!</p>
        </section>
      `;
      return;
    }

    this.el.plansGrid.innerHTML = plans.map((plan) => this.renderPlanCard(plan)).join('');
  }

  renderPlanCard(plan) {
    const krHtml = plan.keyResults
      .map(
        (kr) => `
        <div class="plan-kr-item ${kr.done ? 'plan-kr-item--done' : ''}">
          <button
            type="button"
            class="plan-kr-toggle"
            data-plan-id="${plan.id}"
            data-toggle-kr="${kr.id}"
          >
            <span class="priority-check" aria-hidden="true">${kr.done ? '✓' : ''}</span>
            <span class="plan-kr-text">${this.escapeHtml(kr.text)}</span>
          </button>
          <button
            type="button"
            class="btn btn-ghost btn-compact"
            data-plan-id="${plan.id}"
            data-remove-kr="${kr.id}"
            aria-label="Rimuovi tappa"
          >✕</button>
        </div>
      `
      )
      .join('');

    const manualControls =
      plan.keyResults.length === 0
        ? `
          <button type="button" class="btn btn-compact tabular" data-plan-id="${plan.id}" data-adjust-progress="-25">−25%</button>
          <button type="button" class="btn btn-compact tabular" data-plan-id="${plan.id}" data-adjust-progress="25">+25%</button>
        `
        : '';

    return `
      <article class="plan-card ${plan.isCompleted ? 'plan-card--completed' : ''}" data-category="${plan.category}">
        <div class="plan-card-head">
          <div>
            <h3 class="plan-title">${this.escapeHtml(plan.title)}</h3>
            ${plan.notes ? `<p class="plan-notes">${this.escapeHtml(plan.notes)}</p>` : ''}
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-compact"
            data-delete-plan="${plan.id}"
            aria-label="Elimina obiettivo"
          >✕</button>
        </div>

        <div class="plan-progress-row tabular">
          <span>Avanzamento</span>
          <strong>${plan.progress}%</strong>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${plan.progress}%"></div>
        </div>

        ${plan.keyResults.length > 0 ? `<div class="plan-kr-list">${krHtml}</div>` : ''}

        <form class="plan-kr-form" data-kr-form="${plan.id}">
          <input type="text" class="input" placeholder="+ Aggiungi tappa / milestone..." autocomplete="off" />
          <button type="submit" class="btn btn-compact">+</button>
        </form>

        <div class="plan-card-footer">
          <div class="plan-footer-group">
            ${manualControls}
            <button type="button" class="btn btn-compact" data-toggle-plan-done="${plan.id}">
              ${plan.isCompleted ? '↺ Riapri' : '✓ Completa'}
            </button>
          </div>
          <button type="button" class="btn btn-primary btn-compact" data-send-timeline="${plan.id}">
            → Timeline
          </button>
        </div>
      </article>
    `;
  }

  // ===========================================================================
  // MODALE NUOVO OBIETTIVO
  // ===========================================================================

  openPlanModal({ horizon = this.activeHorizon || 'weekly', periodKey = this.activePeriodKey } = {}) {
    this.el.planForm.reset();
    this.el.planHorizon.value = horizon;
    this.el.planPeriodKey.value =
      periodKey || GoalPlan.getPeriodKeyForDate(horizon, new Date().toISOString().slice(0, 10));
    this.el.planError.hidden = true;
    this.el.planModal.hidden = false;
    setTimeout(() => this.el.planTitle.focus(), 40);
  }

  handlePlanSubmit() {
    try {
      // Ogni riga del campo milestone diventa una tappa spuntabile!
      const rawLines = this.el.planMilestones.value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const plan = new GoalPlan({
        horizon: this.el.planHorizon.value,
        periodKey: this.el.planPeriodKey.value,
        title: this.el.planTitle.value,
        category: this.el.planCategory.value,
        keyResults: rawLines.map((text) => ({ text, done: false })),
        notes: this.el.planNotes.value,
      });

      this.handlers.onAddPlan(plan);
      this.el.planModal.hidden = true;
    } catch (error) {
      this.el.planError.textContent = error.message;
      this.el.planError.hidden = false;
    }
  }

  escapeHtml(text) {
    return String(text)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }
}
