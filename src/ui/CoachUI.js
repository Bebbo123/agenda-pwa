/**
 * CoachUI.js
 * -----------------------------------------------------------------------------
 * Interfaccia OOP minimalista giapponese per l'AI Coach "Sensei" (師):
 * - Header con stato motore attivo (`Gemini Personale` vs `Sensei Locale`) + tasto `Chiave API`
 * - Striscia sintetica del contesto reale analizzato (giorni storici, fascia top, margine Kakebo)
 * - Prompt rapidi 1-tap per Agenda, Kakebo & Analisi storica
 * - Chat conversazionale con **Proposte modificabili** (`Applica alla giornata` / `Applica Budget`)
 * - Modale Impostazioni Chiave Gemini Personale (BYOK multi-utente)
 */

import { FinanceEntry } from '../models/FinanceEntry.js';

export class CoachUI {
  constructor(handlers) {
    this.handlers = handlers;

    this.el = {
      engineBadge: document.getElementById('coach-engine-badge'),
      contextStrip: document.getElementById('coach-context-strip'),
      quickPrompts: document.getElementById('coach-quick-prompts'),
      chatThread: document.getElementById('coach-chat-thread'),
      chatForm: document.getElementById('coach-chat-form'),
      chatInput: document.getElementById('coach-chat-input'),
      btnSend: document.getElementById('btn-coach-send'),
      btnClear: document.getElementById('btn-coach-clear'),
      btnSettings: document.getElementById('btn-coach-settings'),

      // Modale Chiave API Personale (multi-utente)
      settingsModal: document.getElementById('coach-settings-modal'),
      settingsForm: document.getElementById('coach-settings-form'),
      fieldApiKey: document.getElementById('coach-api-key'),
      fieldModel: document.getElementById('coach-model'),
      fieldStrategy: document.getElementById('coach-strategy'),
      btnRemoveKey: document.getElementById('btn-coach-remove-key'),
      btnCloseSettings: document.getElementById('btn-close-coach-settings'),
      btnCancelSettings: document.getElementById('btn-cancel-coach-settings'),
    };

    this.bindEvents();
  }

  bindEvents() {
    this.el.btnSettings.addEventListener('click', () => this.handlers.onOpenSettings());
    this.el.btnClear.addEventListener('click', () => this.handlers.onClearChat());

    // Prompt guidati 1-tap
    this.el.quickPrompts.addEventListener('click', (event) => {
      const btn = event.target.closest('[data-coach-prompt]');
      if (!btn) return;
      this.handlers.onSendMessage(btn.dataset.coachPrompt);
    });

    // Invio messaggio chat
    this.el.chatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = this.el.chatInput.value.trim();
      if (!text) return;
      this.el.chatInput.value = '';
      this.handlers.onSendMessage(text);
    });

    // Event Delegation sulle proposte interattive dentro la chat
    this.el.chatThread.addEventListener('click', (event) => {
      const removeBlk = event.target.closest('[data-remove-proposed-block]');
      if (removeBlk) {
        this.handlers.onRemoveProposedBlock(
          removeBlk.dataset.msgId,
          Number(removeBlk.dataset.removeProposedBlock)
        );
        return;
      }

      const applyDay = event.target.closest('[data-apply-day-plan]');
      if (applyDay) {
        this.handlers.onApplyDayPlan(applyDay.dataset.applyDayPlan);
        return;
      }

      const applyBudget = event.target.closest('[data-apply-budget-plan]');
      if (applyBudget) {
        this.handlers.onApplyBudgetPlan(applyBudget.dataset.applyBudgetPlan);
        return;
      }

      const openKey = event.target.closest('[data-open-ai-settings]');
      if (openKey) {
        this.handlers.onOpenSettings();
      }
    });

    // Modifica inline dei limiti budget proposti dall'AI prima di applicarli
    this.el.chatThread.addEventListener('change', (event) => {
      const input = event.target.closest('[data-proposed-budget-idx]');
      if (!input) return;
      const cents = FinanceEntry.eurosToCents(input.value);
      if (Number.isFinite(cents)) {
        this.handlers.onUpdateProposedBudget(
          input.dataset.msgId,
          Number(input.dataset.proposedBudgetIdx),
          cents
        );
      }
    });

    // Modale Impostazioni AI personali
    this.el.btnCloseSettings.addEventListener('click', () => (this.el.settingsModal.hidden = true));
    this.el.btnCancelSettings.addEventListener('click', () => (this.el.settingsModal.hidden = true));
    this.el.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.el.settingsModal) this.el.settingsModal.hidden = true;
    });

    this.el.settingsForm.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handlers.onSaveSettings({
        geminiApiKey: this.el.fieldApiKey.value.trim(),
        preferredModel: this.el.fieldModel.value,
        savingsStrategy: this.el.fieldStrategy.value,
      });
      this.el.settingsModal.hidden = true;
    });

    this.el.btnRemoveKey.addEventListener('click', () => {
      this.el.fieldApiKey.value = '';
      this.handlers.onRemoveApiKey();
      this.el.settingsModal.hidden = true;
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.el.settingsModal.hidden) {
        this.el.settingsModal.hidden = true;
      }
    });
  }

  // ===========================================================================
  // RENDER
  // ===========================================================================

  render({ messages, isSending, hasPersonalKey, settings, agendaAnalysis, kakeboAnalysis }) {
    this.el.engineBadge.textContent = hasPersonalKey
      ? `Gemini Personale (${settings.preferredModel})`
      : 'Sensei Locale · Configura Chiave Gemini';
    this.el.engineBadge.dataset.active = hasPersonalKey ? 'gemini' : 'local';

    this.el.contextStrip.innerHTML = `
      <div class="trend-avg-pill">
        <span>Storico Agenda</span>
        <strong>${agendaAnalysis.trackedDays} gg · ${agendaAnalysis.overallCompletionRate}%</strong>
      </div>
      <div class="trend-avg-pill">
        <span>Fascia Top</span>
        <strong>${agendaAnalysis.bestSlot?.label?.split(' ')[0] || 'Mattina'}</strong>
      </div>
      <div class="trend-avg-pill">
        <span>Margine Kakebo</span>
        <strong>${FinanceEntry.formatCurrency(kakeboAnalysis.disposableCents)}</strong>
      </div>
      <div class="trend-avg-pill">
        <span>Fissi &amp; Abbon.</span>
        <strong>${FinanceEntry.formatCurrency(kakeboAnalysis.mandatoryFixedCents)}</strong>
      </div>
    `;

    const msgHtml = messages.map((m) => this.renderMessage(m)).join('');
    const loadingHtml = isSending
      ? '<div class="coach-msg coach-msg--assistant"><div class="coach-bubble coach-typing">Sensei sta analizzando il tuo storico...</div></div>'
      : '';

    this.el.chatThread.innerHTML = msgHtml + loadingHtml;
    this.el.btnSend.disabled = isSending;
    this.el.chatThread.scrollTop = this.el.chatThread.scrollHeight;
  }

  renderMessage(msg) {
    const isUser = msg.role === 'user';
    const formattedText = this.formatMarkdownLight(msg.content);

    const proposalHtml = msg.proposal ? this.renderProposal(msg) : '';
    const keyHintHtml =
      msg.needsPersonalKeyHint
        ? `<div class="coach-key-hint">Stai usando il motore locale. <button type="button" class="link-btn" data-open-ai-settings>Inserisci la tua chiave Gemini gratuita</button> per risposte conversazionali avanzate.</div>`
        : '';

    return `
      <div class="coach-msg coach-msg--${isUser ? 'user' : 'assistant'}">
        <div class="coach-bubble">
          <div class="coach-text">${formattedText}</div>
          ${proposalHtml}
          ${keyHintHtml}
        </div>
      </div>
    `;
  }

  renderProposal(msg) {
    const p = msg.proposal;

    if (p.type === 'day_plan' && Array.isArray(p.blocks)) {
      const rows = p.blocks
        .map(
          (b, idx) => `
          <div class="proposal-block-row" data-category="${this.escapeHtml(b.category || 'focus')}">
            <div class="proposal-block-info">
              <span class="proposal-block-time tabular">${this.escapeHtml(b.startTime)}–${this.escapeHtml(b.endTime)}</span>
              <span class="proposal-block-title">${this.escapeHtml(b.title)}${b.isPriority ? ' ★' : ''}</span>
            </div>
            ${
              msg.applied
                ? ''
                : `<button type="button" class="btn btn-ghost btn-compact" data-msg-id="${msg.id}" data-remove-proposed-block="${idx}" aria-label="Rimuovi blocco">✕</button>`
            }
          </div>
        `
        )
        .join('');

      return `
        <div class="coach-proposal">
          <div class="coach-proposal-head">
            <span>${this.escapeHtml(p.title || 'Proposta Giornata')}</span>
            <span class="tabular">${p.blocks.length} blocchi</span>
          </div>
          <div class="proposal-list">${rows}</div>
          <div class="coach-proposal-footer">
            <button type="button" class="btn btn-primary" data-apply-day-plan="${msg.id}" ${msg.applied ? 'disabled' : ''}>
              ${msg.applied ? 'Applicato alla Timeline ✓' : 'Applica alla giornata'}
            </button>
          </div>
        </div>
      `;
    }

    if (p.type === 'kakebo_budget_plan' && Array.isArray(p.budgets)) {
      const rows = p.budgets
        .map(
          (b, idx) => `
          <div class="proposal-budget-row">
            <div class="proposal-budget-meta">
              <span class="proposal-block-title">${this.escapeHtml(b.name)}</span>
              <span class="template-desc tabular">Attuale: ${FinanceEntry.formatCurrency(b.previousBudgetCents)}</span>
            </div>
            <div class="proposal-budget-input-wrap">
              <input
                type="number"
                inputmode="decimal"
                step="5"
                min="0"
                class="input input-inline-eur tabular"
                data-msg-id="${msg.id}"
                data-proposed-budget-idx="${idx}"
                value="${(b.recommendedBudgetCents / 100).toFixed(0)}"
                ${msg.applied ? 'disabled' : ''}
              />
              <span class="tabular">€</span>
            </div>
          </div>
        `
        )
        .join('');

      const pacLine =
        p.recommendedMonthlyPacCents > 0
          ? `<div class="proposal-pac-banner tabular">Risparmio PAC consigliato: <strong>${FinanceEntry.formatCurrency(p.recommendedMonthlyPacCents)}/mese</strong></div>`
          : '';

      return `
        <div class="coach-proposal">
          <div class="coach-proposal-head">
            <span>${this.escapeHtml(p.title || 'Proposta Budget Kakebo')}</span>
            <span>Modificabile</span>
          </div>
          ${pacLine}
          <div class="proposal-list">${rows}</div>
          <div class="coach-proposal-footer">
            <button type="button" class="btn btn-primary" data-apply-budget-plan="${msg.id}" ${msg.applied ? 'disabled' : ''}>
              ${msg.applied ? 'Budget applicati ✓' : 'Applica Budget & PAC'}
            </button>
          </div>
        </div>
      `;
    }

    return '';
  }

  openSettingsModal(settings) {
    this.el.fieldApiKey.value = settings.geminiApiKey || '';
    this.el.fieldModel.value = settings.preferredModel || 'gemini-2.5-flash';
    this.el.fieldStrategy.value = settings.savingsStrategy || 'balanced';
    this.el.btnRemoveKey.hidden = !settings.geminiApiKey;
    this.el.settingsModal.hidden = false;
  }

  formatMarkdownLight(raw) {
    const escaped = this.escapeHtml(raw);
    return escaped
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\n\n/g, '</p><p>')
      .replace(/\n/g, '<br />')
      .replace(/^/, '<p>')
      .replace(/$/, '</p>');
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
