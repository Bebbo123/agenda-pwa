/**
 * CoachController.js
 * -----------------------------------------------------------------------------
 * Controller OOP dedicato all'AI Coach "Sensei" (師).
 *
 * Responsabilità:
 * 1. Raccoglie lo storico reale dell'utente (fino a 365 giorni di blocchi e
 *    DailyReview + Piani Multi-Orizzonte + 6 mesi Kakebo/Abbonamenti/PAC).
 * 2. Gestisce la chiave Gemini API personale per singolo utente (multi-tenant).
 * 3. Coordina la chat interattiva con anteprime modificabili.
 * 4. Applica con 1 tap (dopo conferma esplicita dell'utente!) i piani giornata
 *    su Agenda e i nuovi Budget Cap / PAC su Kakebo.
 */

import { LifeContextAnalyzer } from '../models/LifeContextAnalyzer.js';
import { TaskBlock, TASK_CATEGORIES } from '../models/TaskBlock.js';
import { FinanceCategory, CATEGORY_KINDS } from '../models/FinanceCategory.js';
import { AiCoachService, DEFAULT_AI_SETTINGS } from '../services/AiCoachService.js';
import { CoachUI } from '../ui/CoachUI.js';

export class CoachController {
  constructor(bridge) {
    this.bridge = bridge;
    this.aiService = new AiCoachService();

    this.currentUser = null;
    this.settings = { ...DEFAULT_AI_SETTINGS };
    this.yearlyBlocksCache = null;
    this.yearlyReviewsCache = null;
    this.isSending = false;

    this.messages = [
      {
        id: 'welcome',
        role: 'assistant',
        content:
          'Benvenuto in **Sensei (師)**. Studio lo storico dei tuoi giorni, i tuoi Piani e il tuo Kakebo per aiutarti a costruire giornate sostenibili e massimizzare i risparmi.\n\nScegli una delle azioni rapide qui sotto oppure scrivimi come vuoi impostare la tua giornata o il tuo bilancio.',
        proposal: null,
        engine: 'ready',
      },
    ];

    this.ui = new CoachUI({
      onSendMessage: (text) => this.sendMessage(text),
      onClearChat: () => this.resetChat(),
      onOpenSettings: () => this.ui.openSettingsModal(this.settings),
      onSaveSettings: (newSettings) => this.saveSettings(newSettings),
      onRemoveApiKey: () => this.removeApiKey(),
      onRemoveProposedBlock: (msgId, blockIndex) => this.removeProposedBlock(msgId, blockIndex),
      onApplyDayPlan: (msgId) => this.applyDayPlan(msgId),
      onUpdateProposedBudget: (msgId, index, cents) =>
        this.updateProposedBudget(msgId, index, cents),
      onApplyBudgetPlan: (msgId) => this.applyBudgetPlan(msgId),
    });
  }

  // ===========================================================================
  // CICLO DI VITA UTENTE & CARICAMENTO STORICO 365 GIORNI
  // ===========================================================================

  async setUser(user) {
    const prevId = this.currentUser?.id ?? null;
    const nextId = user?.id ?? null;
    this.currentUser = user;

    if (prevId !== nextId) {
      this.yearlyBlocksCache = null;
      this.yearlyReviewsCache = null;
      this.settings = await this.aiService.loadUserSettings(user);
      this.resetChat(false);
      this.render();
    }
  }

  /** Carica lo storico dell'ultimo anno una sola volta per sessione (per non sprecare query). */
  async ensureYearlyHistoryLoaded() {
    if (!this.currentUser || !this.bridge.isOnline()) return;
    if (this.yearlyBlocksCache !== null) return;

    try {
      const today = this.bridge.getCurrentDate();
      const [y, m, d] = today.split('-').map(Number);
      const yearAgo = new Date(y - 1, m - 1, d);
      const startISO = `${yearAgo.getFullYear()}-${String(yearAgo.getMonth() + 1).padStart(2, '0')}-${String(yearAgo.getDate()).padStart(2, '0')}`;

      const [blocksByDate, reviewsByDate] = await Promise.all([
        this.bridge.loadHistoricalBlocks(startISO, today),
        this.bridge.loadHistoricalReviews(startISO, today),
      ]);

      this.yearlyBlocksCache = blocksByDate;
      this.yearlyReviewsCache = reviewsByDate;
    } catch (err) {
      console.warn('[CoachController] Storico 365gg non disponibile, uso settimana corrente:', err);
    }
  }

  buildCurrentAnalyses() {
    const snapshot = this.bridge.getLifeSnapshot();
    const blocksMap = this.yearlyBlocksCache ?? snapshot.agendasBlocksMap;
    const reviewsMap = this.yearlyReviewsCache ?? snapshot.reviewsByDate;

    // Assicuriamoci che la data corrente rifletta sempre i blocchi in memoria più freschi
    const mergedBlocks = new Map(blocksMap);
    mergedBlocks.set(snapshot.currentDate, snapshot.currentDayBlocks);

    const agendaAnalysis = LifeContextAnalyzer.analyzeAgendaHistory({
      blocksByDate: mergedBlocks,
      reviewsByDate: reviewsMap,
      activePlans: snapshot.plans,
      targetDate: snapshot.currentDate,
    });

    const kakeboAnalysis = LifeContextAnalyzer.analyzeKakeboFinances({
      yearMonth: snapshot.kakeboYearMonth,
      entries: snapshot.kakeboEntries,
      entriesByMonth: snapshot.kakeboEntriesByMonth,
      categories: snapshot.kakeboCategories,
      subscriptions: snapshot.kakeboSubscriptions,
      savingsGoals: snapshot.kakeboSavingsGoals,
    });

    return { agendaAnalysis, kakeboAnalysis };
  }

  // ===========================================================================
  // CHAT INTERATTIVA CON SENSEI
  // ===========================================================================

  async sendMessage(rawText) {
    const text = String(rawText ?? '').trim();
    if (!text || this.isSending) return;

    this.isSending = true;
    this.messages.push({
      id: TaskBlock.generateId(),
      role: 'user',
      content: text,
      proposal: null,
    });
    this.render();

    try {
      await this.ensureYearlyHistoryLoaded();
      const { agendaAnalysis, kakeboAnalysis } = this.buildCurrentAnalyses();

      const chatHistory = this.messages
        .filter((m) => m.id !== 'welcome')
        .map((m) => ({ role: m.role, content: m.content }));

      const reply = await this.aiService.sendChat({
        messages: chatHistory,
        agendaAnalysis,
        kakeboAnalysis,
        settings: this.settings,
        user: this.currentUser,
        isOnline: this.bridge.isOnline(),
      });

      this.messages.push({
        id: TaskBlock.generateId(),
        role: 'assistant',
        content: reply.message,
        proposal: reply.proposal ?? null,
        engine: reply.engine,
        needsPersonalKeyHint: Boolean(reply.needsPersonalKeyHint),
        applied: false,
      });
    } catch (error) {
      this.messages.push({
        id: TaskBlock.generateId(),
        role: 'assistant',
        content: `Non sono riuscito a completare l'analisi: ${error.message}`,
        proposal: null,
        engine: 'error',
      });
    } finally {
      this.isSending = false;
      this.render();
    }
  }

  resetChat(renderNow = true) {
    this.messages = [this.messages[0]];
    if (renderNow) this.render();
  }

  // ===========================================================================
  // PERSONALIZZAZIONE E APPLICAZIONE DELLE PROPOSTE (1 TAP CON CONFERMA)
  // ===========================================================================

  removeProposedBlock(msgId, blockIndex) {
    const msg = this.messages.find((m) => m.id === msgId);
    if (!msg?.proposal || msg.proposal.type !== 'day_plan') return;
    msg.proposal.blocks.splice(blockIndex, 1);
    this.render();
  }

  async applyDayPlan(msgId) {
    const msg = this.messages.find((m) => m.id === msgId);
    if (!msg?.proposal || msg.proposal.type !== 'day_plan') return;

    const blocksData = msg.proposal.blocks;
    if (!Array.isArray(blocksData) || blocksData.length === 0) {
      this.bridge.showToast('Nessun blocco da applicare');
      return;
    }

    const ok = window.confirm(
      `Vuoi applicare questi ${blocksData.length} blocchi alla giornata del ${this.bridge.getCurrentDate()}?`
    );
    if (!ok) return;

    // Validiamo e costruiamo veri TaskBlock OOP (rispettando il limite max 3 priorità)
    let priorityCount = 0;
    const validBlocks = [];
    for (const raw of blocksData) {
      try {
        const isPriority = Boolean(raw.isPriority) && priorityCount < 3;
        if (isPriority) priorityCount += 1;
        const block = new TaskBlock({
          title: raw.title,
          startTime: raw.startTime,
          endTime: raw.endTime,
          category: Object.values(TASK_CATEGORIES).includes(raw.category)
            ? raw.category
            : TASK_CATEGORIES.FOCUS,
          isPriority,
          notes: raw.notes || '',
        });
        validBlocks.push(block);
      } catch (err) {
        console.warn('[Coach] Blocco proposto ignorato per validazione:', err.message);
      }
    }

    await this.bridge.applyProposedDayBlocks(validBlocks);
    msg.applied = true;
    this.render();
    this.bridge.showToast(`Piano da ${validBlocks.length} blocchi applicato alla Timeline`);
  }

  updateProposedBudget(msgId, index, cents) {
    const msg = this.messages.find((m) => m.id === msgId);
    if (!msg?.proposal || msg.proposal.type !== 'kakebo_budget_plan') return;
    const item = msg.proposal.budgets[index];
    if (!item) return;
    item.recommendedBudgetCents = Math.max(0, Math.round(cents));
  }

  async applyBudgetPlan(msgId) {
    const msg = this.messages.find((m) => m.id === msgId);
    if (!msg?.proposal || msg.proposal.type !== 'kakebo_budget_plan') return;

    const ok = window.confirm(
      'Vuoi aggiornare i limiti mensili delle categorie Kakebo con i valori di questa proposta?'
    );
    if (!ok) return;

    const updates = msg.proposal.budgets.map(
      (b) =>
        new FinanceCategory({
          id: b.categoryId || null,
          kind: CATEGORY_KINDS.EXPENSE,
          name: b.name,
          kakeboPillar: b.kakeboPillar,
          monthlyBudgetCents: b.recommendedBudgetCents,
        })
    );

    await this.bridge.applyProposedKakeboBudgets(
      updates,
      msg.proposal.recommendedMonthlyPacCents || 0
    );
    msg.applied = true;
    this.render();
    this.bridge.showToast('Budget Kakebo aggiornati e sincronizzati');
  }

  // ===========================================================================
  // IMPOSTAZIONI CHIAVE API PERSONALE (MULTI-UTENTE)
  // ===========================================================================

  async saveSettings(newSettings) {
    try {
      this.settings = await this.aiService.saveUserSettings(this.currentUser, newSettings);
      this.render();
      this.bridge.showToast(
        this.settings.geminiApiKey
          ? 'Chiave Gemini personale salvata nel tuo account'
          : 'Impostazioni AI aggiornate (motore locale attivo)'
      );
    } catch (error) {
      this.bridge.showToast(error.message);
    }
  }

  async removeApiKey() {
    await this.saveSettings({ ...this.settings, geminiApiKey: '' });
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render() {
    const { agendaAnalysis, kakeboAnalysis } = this.buildCurrentAnalyses();
    this.ui.render({
      messages: this.messages,
      isSending: this.isSending,
      hasPersonalKey: Boolean(this.settings.geminiApiKey),
      settings: this.settings,
      agendaAnalysis,
      kakeboAnalysis,
    });
  }
}
