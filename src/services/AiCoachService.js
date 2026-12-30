/**
 * AiCoachService.js
 * -----------------------------------------------------------------------------
 * Gestisce le impostazioni AI multi-utente (ogni utente registrato ha la PROPRIA
 * chiave Gemini API salvata su Supabase con RLS `auth.uid() = user_id` + cache
 * locale per utente) e instrada le richieste della chat Sensei:
 *
 * 1. In produzione su Netlify -> chiama `/.netlify/functions/techo-coach` passando
 *    la chiave personale dell'utente nell'header `x-user-gemini-key`.
 * 2. In sviluppo locale (`localhost`) con chiave personale -> chiama Gemini REST
 *    direttamente se la Netlify Function non è attiva.
 * 3. Senza chiave API o offline -> usa automaticamente `SenseiEngine` locale!
 */

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { SenseiEngine } from '../models/SenseiEngine.js';

const LOCAL_KEY_PREFIX = 'techo_ai_settings_v1_';

export const DEFAULT_AI_SETTINGS = Object.freeze({
  geminiApiKey: '',
  preferredModel: 'gemini-2.5-flash',
  savingsStrategy: 'balanced',
});

export class AiCoachService {
  constructor() {
    this.client = supabase;
  }

  get isConfigured() {
    return isSupabaseConfigured() && this.client !== null;
  }

  localStorageKey(userId) {
    return `${LOCAL_KEY_PREFIX}${userId || 'guest'}`;
  }

  // ===========================================================================
  // 1. GESTIONE CHIAVE PERSONALE MULTI-UTENTE (Supabase RLS + localStorage)
  // ===========================================================================

  loadLocalSettings(userId) {
    try {
      const raw = window.localStorage.getItem(this.localStorageKey(userId));
      if (!raw) return { ...DEFAULT_AI_SETTINGS };
      return { ...DEFAULT_AI_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_AI_SETTINGS };
    }
  }

  saveLocalSettings(userId, settings) {
    try {
      window.localStorage.setItem(this.localStorageKey(userId), JSON.stringify(settings));
    } catch {
      // Ignora errori quota localStorage
    }
  }

  async loadUserSettings(user) {
    const userId = user?.id ?? null;
    const local = this.loadLocalSettings(userId);
    if (!userId || !this.isConfigured) return local;

    try {
      const { data, error } = await this.client
        .from('user_ai_settings')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        if (this.isMissingTableError(error)) return local;
        throw error;
      }

      if (!data) return local;

      const merged = {
        geminiApiKey: data.gemini_api_key ?? '',
        preferredModel: data.preferred_model || DEFAULT_AI_SETTINGS.preferredModel,
        savingsStrategy: data.savings_strategy || DEFAULT_AI_SETTINGS.savingsStrategy,
      };
      this.saveLocalSettings(userId, merged);
      return merged;
    } catch (err) {
      console.warn('[AiCoachService] Fallback impostazioni locali:', err);
      return local;
    }
  }

  async saveUserSettings(user, settings) {
    const clean = {
      geminiApiKey: String(settings.geminiApiKey ?? '').trim(),
      preferredModel: settings.preferredModel || DEFAULT_AI_SETTINGS.preferredModel,
      savingsStrategy: settings.savingsStrategy || DEFAULT_AI_SETTINGS.savingsStrategy,
    };

    const userId = user?.id ?? null;
    this.saveLocalSettings(userId, clean);

    if (!userId || !this.isConfigured) return clean;

    const { error } = await this.client.from('user_ai_settings').upsert(
      {
        user_id: userId,
        gemini_api_key: clean.geminiApiKey,
        preferred_model: clean.preferredModel,
        savings_strategy: clean.savingsStrategy,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error && !this.isMissingTableError(error)) {
      throw new Error(`Errore salvataggio impostazioni AI: ${error.message}`);
    }

    return clean;
  }

  // ===========================================================================
  // 2. INVIO CONVERSAZIONE A SENSEI (Gemini Proxy -> Direct -> Local Engine)
  // ===========================================================================

  async sendChat({
    messages,
    agendaAnalysis,
    kakeboAnalysis,
    settings,
    user,
    isOnline = true,
  }) {
    const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
    const userApiKey = String(settings?.geminiApiKey ?? '').trim();
    const model = settings?.preferredModel || DEFAULT_AI_SETTINGS.preferredModel;
    const strategy = settings?.savingsStrategy || DEFAULT_AI_SETTINGS.savingsStrategy;

    const contextPayload = {
      agenda: agendaAnalysis,
      kakebo: kakeboAnalysis,
      savingsStrategy: strategy,
    };

    // Se offline: usa subito il motore analitico locale senza errori
    if (!isOnline) {
      const local = SenseiEngine.respond({
        userMessage: lastUserMessage,
        agendaAnalysis,
        kakeboAnalysis,
        strategy,
      });
      return { ...local, engine: 'local-offline' };
    }

    // 1. Tentativo tramite Netlify Function sicura (usa la chiave personale dell'utente se presente)
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (userApiKey) {
        headers['x-user-gemini-key'] = userApiKey;
      }

      const res = await fetch('/.netlify/functions/techo-coach', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          messages,
          context: contextPayload,
          model,
          userEmail: user?.email || '',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        return {
          message: data.message,
          proposal: data.proposal ?? null,
          engine: data.engine || `gemini:${model}`,
        };
      }

      // 404 significa che siamo su `localhost` (python3 http.server) senza Netlify Functions:
      // se l'utente ha inserito la propria chiave personale, proviamo chiamata diretta!
      if (res.status === 404 && userApiKey) {
        return await this.callGeminiDirect({
          apiKey: userApiKey,
          model,
          messages,
          contextPayload,
        });
      }

      // 401 USER_API_KEY_REQUIRED: l'utente non ha ancora inserito la propria chiave ->
      // rispondiamo comunque con il motore locale Sensei + nota gentile per attivare Gemini!
      if (res.status === 401) {
        const local = SenseiEngine.respond({
          userMessage: lastUserMessage,
          agendaAnalysis,
          kakeboAnalysis,
          strategy,
        });
        return {
          ...local,
          engine: 'local-sensei',
          needsPersonalKeyHint: !userApiKey,
        };
      }
    } catch {
      // Se in locale o errore rete temporaneo -> fallback pulito
      if (userApiKey) {
        try {
          return await this.callGeminiDirect({
            apiKey: userApiKey,
            model,
            messages,
            contextPayload,
          });
        } catch {
          // Prosegue verso il motore locale
        }
      }
    }

    // 2. Fallback garantito: motore analitico locale Sensei (sempre operativo!)
    const local = SenseiEngine.respond({
      userMessage: lastUserMessage,
      agendaAnalysis,
      kakeboAnalysis,
      strategy,
    });
    return {
      ...local,
      engine: 'local-sensei',
      needsPersonalKeyHint: !userApiKey,
    };
  }

  /**
   * Chiamata diretta a Gemini usata solo su `localhost` (quando Netlify Functions
   * non è attivo) usando la chiave personale inserita dall'utente.
   */
  async callGeminiDirect({ apiKey, model, messages, contextPayload }) {
    const systemText =
      'Sei Sensei (師), mentore personale di Techo in italiano sobrio. Analizza il JSON reale di Agenda e Kakebo e rispondi SOLO in JSON valido: {"message":"...","proposal":null | {"type":"day_plan","title":"...","blocks":[...]} | {"type":"kakebo_budget_plan","title":"...","recommendedMonthlyPacCents":0,"tips":[...],"budgets":[...]}}.';

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemText }] },
        contents: [
          { role: 'user', parts: [{ text: `CONTESTO:\n${JSON.stringify(contextPayload)}` }] },
          { role: 'model', parts: [{ text: '{"message":"Pronto.","proposal":null}' }] },
          ...messages.slice(-10).map((m) => ({
            role: m.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: m.content }],
          })),
        ],
        generationConfig: { temperature: 0.4, responseMimeType: 'application/json' },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini API errore ${res.status}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(text);
    return {
      message: parsed.message || 'Analisi completata.',
      proposal: parsed.proposal ?? null,
      engine: `gemini:${model}`,
    };
  }

  isMissingTableError(error) {
    const code = error?.code ?? '';
    const msg = String(error?.message ?? '').toLowerCase();
    return (
      code === '42P01' ||
      code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table')
    );
  }
}
