/**
 * PlanningController.js
 * -----------------------------------------------------------------------------
 * Controller OOP dedicato al modulo PIANIFICAZIONE MULTI-ORIZZONTE
 * (Settimanale · Mensile · Trimestrale · Annuale).
 *
 * Coordina `GoalPlan`, `HorizonSummary`, `PlanningCloudService` e `PlanningUI`,
 * offrendo anche il ponte diretto `sendPlanToTimeline()` per pianificare subito
 * un obiettivo strategico come blocco orario nella giornata odierna!
 */

import { DayAgenda } from '../models/DayAgenda.js';
import { TASK_CATEGORIES } from '../models/TaskBlock.js';
import { GoalPlan, PLAN_HORIZONS, HORIZON_ORDER } from '../models/GoalPlan.js';
import { HorizonSummary } from '../models/HorizonSummary.js';
import { PlanningCloudService } from '../services/PlanningCloudService.js';
import { PlanningUI } from '../ui/PlanningUI.js';

export class PlanningController {
  constructor(bridge) {
    this.bridge = bridge;
    this.cloud = new PlanningCloudService();

    this.currentUser = null;
    this.unsubscribeRealtime = null;
    this.realtimeTimer = null;

    this.activeHorizon = PLAN_HORIZONS.WEEKLY;
    this.selectedPeriodByHorizon = this.buildDefaultPeriods();
    this.plans = [];

    this.ui = new PlanningUI({
      onSelectHorizon: (horizon) => this.selectHorizon(horizon),
      onShiftPeriod: (delta) => this.shiftPeriod(delta),
      onResetPeriod: () => this.resetPeriod(),
      onAddPlan: (plan) => this.addPlan(plan),
      onTogglePlanCompleted: (id) => this.togglePlanCompleted(id),
      onAdjustProgress: (id, deltaPct) => this.adjustProgress(id, deltaPct),
      onAddKeyResult: (planId, text) => this.addKeyResult(planId, text),
      onToggleKeyResult: (planId, krId) => this.toggleKeyResult(planId, krId),
      onRemoveKeyResult: (planId, krId) => this.removeKeyResult(planId, krId),
      onSendToTimeline: (planId) => this.sendPlanToTimeline(planId),
      onDeletePlan: (id) => this.deletePlan(id),
    });

    this.seedDemoData();
  }

  buildDefaultPeriods() {
    const today = DayAgenda.getTodayISO();
    const map = {};
    for (const h of HORIZON_ORDER) {
      map[h] = GoalPlan.getPeriodKeyForDate(h, today);
    }
    return map;
  }

  seedDemoData() {
    if (this.plans.length > 0) return;
    const periods = this.selectedPeriodByHorizon;

    this.plans = [
      new GoalPlan({
        horizon: PLAN_HORIZONS.WEEKLY,
        periodKey: periods.weekly,
        title: 'Completare 4 sessioni di allenamento + 2,5L acqua/giorno',
        category: TASK_CATEGORIES.HEALTH,
        keyResults: [
          { text: 'Allenamento #1', done: true },
          { text: 'Allenamento #2', done: true },
          { text: 'Allenamento #3', done: false },
          { text: 'Allenamento #4', done: false },
        ],
      }),
      new GoalPlan({
        horizon: PLAN_HORIZONS.MONTHLY,
        periodKey: periods.monthly,
        title: 'Raggiungere tasso di risparmio >= 25% sul Kakebo',
        category: TASK_CATEGORIES.ADMIN,
        keyResults: [
          { text: 'Tagliare abbonamenti superflui', done: true },
          { text: 'Versare rata PAC mensile', done: true },
          { text: 'Revisione spese a fine mese', done: false },
        ],
      }),
      new GoalPlan({
        horizon: PLAN_HORIZONS.QUARTERLY,
        periodKey: periods.quarterly,
        title: 'Costruire e padroneggiare app Web OOP + Supabase',
        category: TASK_CATEGORIES.FOCUS,
        keyResults: [
          { text: 'Architettura modulare OOP', done: true },
          { text: 'PWA installata su iPhone con Cloud', done: true },
          { text: 'Usarla ogni giorno per 30 giorni di fila', done: false },
        ],
      }),
      new GoalPlan({
        horizon: PLAN_HORIZONS.YEARLY,
        periodKey: periods.yearly,
        title: 'Costruire Fondo Emergenza completo & forma fisica top',
        category: TASK_CATEGORIES.PERSONAL,
        progress: 45,
        notes: 'Allineamento annuale tra Salute, Finanze e Deep Work.',
      }),
    ];
  }

  // ===========================================================================
  // CICLO DI VITA UTENTE & SYNC CLOUD
  // ===========================================================================

  async setUser(user) {
    const prevId = this.currentUser?.id ?? null;
    const nextId = user?.id ?? null;
    this.currentUser = user;

    if (prevId !== nextId) {
      this.stopRealtime();
      if (user) {
        this.startRealtime(user.id);
        await this.syncAll();
      } else {
        this.plans = [];
        this.seedDemoData();
        this.render();
      }
    }
  }

  async syncAll() {
    if (!this.currentUser || !this.bridge.isOnline()) {
      this.render();
      return;
    }

    try {
      this.plans = await this.cloud.loadAllPlans();
      this.render();
    } catch (error) {
      console.warn('[PlanningController] Errore sync:', error);
      this.render();
    }
  }

  startRealtime(userId) {
    this.stopRealtime();
    this.unsubscribeRealtime = this.cloud.subscribeToPlanningChanges(userId, () => {
      clearTimeout(this.realtimeTimer);
      this.realtimeTimer = setTimeout(() => {
        if (this.currentUser && this.bridge.isOnline()) {
          this.syncAll();
        }
      }, 350);
    });
  }

  stopRealtime() {
    clearTimeout(this.realtimeTimer);
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
  }

  // ===========================================================================
  // NAVIGAZIONE ORIZZONTI & PERIODI
  // ===========================================================================

  selectHorizon(horizon) {
    this.activeHorizon = horizon;
    this.render();
  }

  shiftPeriod(delta) {
    const currentKey = this.selectedPeriodByHorizon[this.activeHorizon];
    this.selectedPeriodByHorizon[this.activeHorizon] = GoalPlan.shiftPeriodKey(
      this.activeHorizon,
      currentKey,
      delta
    );
    this.render();
  }

  resetPeriod() {
    const today = DayAgenda.getTodayISO();
    this.selectedPeriodByHorizon[this.activeHorizon] = GoalPlan.getPeriodKeyForDate(
      this.activeHorizon,
      today
    );
    this.render();
  }

  openNewPlanModal() {
    this.ui.openPlanModal({
      horizon: this.activeHorizon,
      periodKey: this.selectedPeriodByHorizon[this.activeHorizon],
    });
  }

  // ===========================================================================
  // AZIONI SUGLI OBIETTIVI & MILESTONE
  // ===========================================================================

  async persistPlan(plan) {
    if (!this.currentUser || !this.bridge.isOnline()) return;
    try {
      await this.cloud.savePlan(plan);
    } catch (error) {
      this.bridge.showToast(error.message);
    }
  }

  async addPlan(plan) {
    this.plans.unshift(plan);
    this.activeHorizon = plan.horizon;
    this.selectedPeriodByHorizon[plan.horizon] = plan.periodKey;
    this.render();
    this.bridge.showToast(`Obiettivo "${plan.title}" aggiunto ◎`);
    await this.persistPlan(plan);
  }

  async togglePlanCompleted(planId) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    plan.toggleCompleted();
    this.render();
    await this.persistPlan(plan);
  }

  async adjustProgress(planId, deltaPct) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    plan.setProgress(plan.progress + deltaPct);
    this.render();
    await this.persistPlan(plan);
  }

  async addKeyResult(planId, text) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    try {
      plan.addKeyResult(text);
      this.render();
      await this.persistPlan(plan);
    } catch (error) {
      this.bridge.showToast(error.message);
    }
  }

  async toggleKeyResult(planId, krId) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    plan.toggleKeyResult(krId);
    this.render();
    await this.persistPlan(plan);
  }

  async removeKeyResult(planId, krId) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    plan.removeKeyResult(krId);
    this.render();
    await this.persistPlan(plan);
  }

  sendPlanToTimeline(planId) {
    const plan = this.plans.find((p) => p.id === planId);
    if (!plan) return;
    this.bridge.onSendGoalToTimeline(plan.toTaskBlockProposal('09:00', '10:00'));
  }

  async deletePlan(planId) {
    const target = this.plans.find((p) => p.id === planId);
    if (!target) return;
    if (!window.confirm(`Vuoi eliminare l'obiettivo "${target.title}"?`)) return;

    this.plans = this.plans.filter((p) => p.id !== planId);
    this.render();
    this.bridge.showToast('Obiettivo eliminato');

    if (this.currentUser && this.bridge.isOnline()) {
      try {
        await this.cloud.deletePlan(planId);
      } catch (error) {
        this.bridge.showToast(error.message);
      }
    }
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render() {
    const activePeriodKey = this.selectedPeriodByHorizon[this.activeHorizon];
    const activePlans = this.plans.filter(
      (p) => p.horizon === this.activeHorizon && p.periodKey === activePeriodKey
    );

    const summary = new HorizonSummary({
      allPlans: this.plans,
      selectedPeriodByHorizon: this.selectedPeriodByHorizon,
    });

    this.ui.render({
      activeHorizon: this.activeHorizon,
      activePeriodKey,
      periodLabel: GoalPlan.formatPeriodLabel(this.activeHorizon, activePeriodKey),
      summary,
      plans: activePlans,
    });
  }
}
