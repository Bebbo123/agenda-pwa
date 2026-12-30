/**
 * SenseiEngine.js
 * -----------------------------------------------------------------------------
 * Motore analitico locale OOP di riserva (funziona 100% offline e senza API key):
 * - Interpreta le preferenze espresse in chat dall'utente (es. "inizio alle 08:00",
 *   "finisco alle 19:00", "palestra alle 18:00", "energia bassa", "risparmio spinto")
 * - Studia i dati storici elaborati da `LifeContextAnalyzer`
 * - Genera piani giornalieri (`day_plan`) e piani budget Kakebo (`kakebo_budget_plan`)
 *   strutturati, identici nel formato a quelli prodotti da Gemini API!
 */

import { TASK_CATEGORIES, TaskBlock } from './TaskBlock.js';
import { FinanceEntry, KAKEBO_PILLARS } from './FinanceEntry.js';

export class SenseiEngine {
  /**
   * Risponde in modo contestuale a un messaggio utente usando i dati reali di
   * Agenda e Kakebo, restituendo `{ message, proposal }`.
   */
  static respond({ userMessage, agendaAnalysis, kakeboAnalysis, strategy = 'balanced' }) {
    const text = String(userMessage ?? '').toLowerCase();

    const asksKakebo =
      /kakebo|risparm|spes|budget|soldi|stipend|abbonament|pac|entrat|econom/.test(text);
    const asksAnalysis =
      /andament|analisi|statist|storico|come sto andando|report/.test(text) && !asksKakebo;

    if (asksKakebo) {
      return SenseiEngine.buildKakeboOptimization(kakeboAnalysis, text, strategy);
    }

    if (asksAnalysis) {
      return SenseiEngine.buildDiagnosticReply(agendaAnalysis, kakeboAnalysis);
    }

    return SenseiEngine.buildDayPlanReply(agendaAnalysis, userMessage);
  }

  // ===========================================================================
  // 1. PIANIFICAZIONE GIORNATA PERSONALIZZATA
  // ===========================================================================

  static buildDayPlanReply(analysis, rawPrompt = '') {
    const lower = String(rawPrompt).toLowerCase();

    // Estrae eventuali orari indicati dall'utente (es. "inizio alle 07:30", "fino alle 20:00")
    const startMatch = lower.match(/(?:inizi[oa]|sveglia|dalle|parto)\s*(?:alle\s*)?(\d{1,2})(?::(\d{2}))?/);
    const endMatch = lower.match(/(?:finisc[oa]|chiudo|fino alle|stop)\s*(?:alle\s*)?(\d{1,2})(?::(\d{2}))?/);
    const lowEnergy = /stanc|poca energia|energia bassa|legger|tranquill/.test(lower);
    const wantsSport = /palestra|corsa|allenament|sport|gym/.test(lower);
    const wantsStudy = /studio|coding|programm|legger|corso/.test(lower);

    const startHour = startMatch ? Math.max(5, Math.min(11, Number(startMatch[1]))) : 7;
    const endHour = endMatch ? Math.max(startHour + 6, Math.min(23, Number(endMatch[1]))) : 21;

    // Usa la fascia migliore storica (es. Mattina se l'utente rende di più al mattino)
    const peakIsMorning = !analysis.bestSlot || analysis.bestSlot.slot === 'morning';
    const topGoal = analysis.openPlans[0];
    const secondGoal = analysis.openPlans[1];

    const blocks = [];
    const pad = (h, m = 0) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    // Blocco 1: Routine mattutina leggera
    blocks.push({
      title: 'Routine mattutina & Pianificazione',
      startTime: pad(startHour, 0),
      endTime: pad(startHour, 45),
      category: TASK_CATEGORIES.HEALTH,
      isPriority: false,
      notes: 'Idratazione, revisione Top 3 e zero distrazioni.',
    });

    // Blocco 2: Deep Work #1 nella fascia d'oro
    const dwStart = startHour + 1;
    const dwDuration = lowEnergy ? 90 : 120;
    const dwEndMin = dwStart * 60 + dwDuration;
    blocks.push({
      title: topGoal
        ? `Deep Work: ${topGoal.title.slice(0, 42)}`
        : wantsStudy
          ? 'Deep Work: Studio & Progetto'
          : 'Deep Work — Priorità #1',
      startTime: pad(dwStart, 0),
      endTime: TaskBlock.minutesToTime(dwEndMin),
      category: topGoal?.category || TASK_CATEGORIES.FOCUS,
      isPriority: true,
      notes: peakIsMorning
        ? 'Posizionato nella tua fascia storica a più alto completamento.'
        : 'Blocco focus protetto senza notifiche.',
    });

    // Blocco 3: Operatività / Email prima di pranzo
    const opsStartMin = dwEndMin + 15;
    const opsEndMin = Math.min(12 * 60 + 45, opsStartMin + 75);
    if (opsEndMin - opsStartMin >= 30) {
      blocks.push({
        title: 'Email, messaggi & Admin veloce',
        startTime: TaskBlock.minutesToTime(opsStartMin),
        endTime: TaskBlock.minutesToTime(opsEndMin),
        category: TASK_CATEGORIES.ADMIN,
        isPriority: false,
        notes: 'Raggruppato prima di pranzo per evitare di saltarlo a fine giornata.',
      });
    }

    // Blocco 4: Pranzo e stacco
    blocks.push({
      title: 'Pranzo + Pausa rigenerante',
      startTime: '13:00',
      endTime: '14:00',
      category: TASK_CATEGORIES.HEALTH,
      isPriority: false,
      notes: 'Registra i macros e bevi 500 ml di acqua.',
    });

    // Blocco 5: Lavoro operativo / Secondo obiettivo
    const pmEnd = lowEnergy ? 16 : 17;
    blocks.push({
      title: secondGoal
        ? `Avanzamento: ${secondGoal.title.slice(0, 40)}`
        : 'Lavoro operativo / Progetti',
      startTime: '14:30',
      endTime: pad(pmEnd, 0),
      category: secondGoal?.category || TASK_CATEGORIES.WORK,
      isPriority: true,
      notes: 'Sessione pomeridiana focalizzata su output concreto.',
    });

    // Blocco 6: Movimento / Sport
    const sportStart = Math.max(pmEnd + 1, 17);
    if (sportStart + 1 <= endHour) {
      blocks.push({
        title: wantsSport ? 'Allenamento / Palestra' : 'Movimento / Allenamento',
        startTime: pad(sportStart, 30),
        endTime: pad(sportStart + 1, 30),
        category: TASK_CATEGORIES.HEALTH,
        isPriority: true,
        notes: 'Scarico mentale e continuità fisica.',
      });
    }

    // Blocco 7: Chiusura & Daily Review
    const closeHour = Math.min(22, Math.max(sportStart + 2, endHour - 1));
    if (closeHour * 60 + 30 <= 23 * 60) {
      blocks.push({
        title: 'Chiusura Kakebo, Daily Review & Lettura',
        startTime: pad(closeHour, 0),
        endTime: pad(closeHour, 45),
        category: TASK_CATEGORIES.PERSONAL,
        isPriority: false,
        notes: 'Annota spese del giorno, punteggio energia e prepara domani.',
      });
    }

    const insights = [];
    if (analysis.trackedDays > 0) {
      insights.push(
        `Ho analizzato ${analysis.trackedDays} giorni storici (completamento medio ${analysis.overallCompletionRate}%).`
      );
      if (analysis.bestSlot?.total > 0) {
        insights.push(
          `La tua fascia più efficace è **${analysis.bestSlot.label}** (${analysis.bestSlot.completionRate}% completati).`
        );
      }
      if (analysis.mostSkippedCategory) {
        insights.push(
          `Ho spostato prima le attività **${analysis.mostSkippedCategory.category}** che tendi a saltare a fine giornata.`
        );
      }
    } else {
      insights.push(
        'Non hai ancora abbastanza storico: ho costruito una struttura equilibrata ad alto focus che si affinerà man mano che completi i giorni.'
      );
    }

    const message = [
      insights.join(' '),
      `Ho preparato una proposta da **${blocks.length} blocchi** (${pad(startHour)}–${pad(closeHour, 45)})${lowEnergy ? ' tarata su energia leggera' : ''}.`,
      'Vuoi personalizzarla? Dimmi se hai **impegni fissi**, un diverso **orario di inizio/fine** o un focus particolare — oppure tocca **Applica alla giornata** qui sotto.',
    ].join('\n\n');

    return {
      message,
      proposal: {
        type: 'day_plan',
        title: `Piano consigliato per il ${analysis.targetDate}`,
        blocks,
      },
    };
  }

  // ===========================================================================
  // 2. OTTIMIZZAZIONE KAKEBO, BUDGET CAP & RISPARMI PAC
  // ===========================================================================

  static buildKakeboOptimization(kakebo, lowerPrompt = '', defaultStrategy = 'balanced') {
    const aggressive = /massim|spint|aggressiv|più possibile|risparmiare molto/.test(lowerPrompt)
      || defaultStrategy === 'aggressive';
    const conservative = /morbido|tranquill|prudente/.test(lowerPrompt)
      || defaultStrategy === 'conservative';

    const targetSavingsRatio = aggressive ? 0.35 : conservative ? 0.20 : 0.28;
    const income = kakebo.referenceIncomeCents;

    if (income <= 0) {
      return {
        message:
          'Nel Kakebo non trovo ancora nessuna **Entrata** (es. Stipendio) su cui calcolare i limiti di spesa. Aggiungi almeno la tua entrata mensile nella scheda **Kakebo → + Voce → Entrata**, poi chiedimi di nuovo di ottimizzare i budget!',
        proposal: null,
      };
    }

    const fixedMandatory = kakebo.mandatoryFixedCents;
    const disposable = Math.max(0, income - fixedMandatory);
    const desiredSavingsCents = Math.min(
      Math.round(disposable * 0.78),
      Math.round(income * targetSavingsRatio)
    );
    const spendableDiscretionaryCents = Math.max(0, disposable - desiredSavingsCents);

    // Pesi intelligenti per distribuire il budget discrezionale tra categorie non-survival
    const discretionaryCats = kakebo.categoryDetails.filter(
      (c) => c.kakeboPillar !== KAKEBO_PILLARS.SURVIVAL
    );
    const survivalCats = kakebo.categoryDetails.filter(
      (c) => c.kakeboPillar === KAKEBO_PILLARS.SURVIVAL
    );

    const recommendedBudgets = [];

    // 1. Categorie Necessità: manteniamo il budget realistico (o leggero taglio -5% se aggressivo)
    for (const cat of survivalCats) {
      const base = Math.max(cat.currentBudgetCents, cat.spentCents, 10000);
      const suggested = aggressive ? Math.round((base * 0.95) / 500) * 500 : Math.round(base / 500) * 500;
      recommendedBudgets.push({
        categoryId: cat.id,
        name: cat.name,
        kakeboPillar: cat.kakeboPillar,
        previousBudgetCents: cat.currentBudgetCents,
        recommendedBudgetCents: Math.max(5000, suggested),
      });
    }

    // 2. Categorie Discrezionali (Desideri, Spettacoli, Cultura, Imprevisti): tetti rigorosi dentro il margine!
    const pillarWeights = {
      [KAKEBO_PILLARS.CULTURE]: 1.15,
      [KAKEBO_PILLARS.EXTRA]: 1.0,
      [KAKEBO_PILLARS.OPTIONAL]: aggressive ? 0.75 : 1.0,
    };
    const totalWeight =
      discretionaryCats.reduce((s, c) => s + (pillarWeights[c.kakeboPillar] ?? 1), 0) || 1;

    for (const cat of discretionaryCats) {
      const share = (pillarWeights[cat.kakeboPillar] ?? 1) / totalWeight;
      // Arrotonda a multipli puliti di 5 €
      const suggested = Math.max(
        2000,
        Math.round((spendableDiscretionaryCents * share) / 500) * 500
      );
      recommendedBudgets.push({
        categoryId: cat.id,
        name: cat.name,
        kakeboPillar: cat.kakeboPillar,
        previousBudgetCents: cat.currentBudgetCents,
        recommendedBudgetCents: suggested,
      });
    }

    // Consigli pratici personalizzati basati sui dati reali
    const tips = [];
    const overspent = kakebo.categoryDetails.filter((c) => c.isOver);
    if (overspent.length > 0) {
      tips.push(
        `Hai sforato il limite su: ${overspent.map((c) => c.name).join(', ')}. Applica la regola delle 48 ore prima di ogni spesa extra.`
      );
    }
    if (kakebo.optionalSubsCents > 0) {
      tips.push(
        `Spendi ${FinanceEntry.formatCurrency(kakebo.optionalSubsCents)}/mese in abbonamenti non essenziali (${FinanceEntry.formatCurrency(kakebo.optionalSubsCents * 12)}/anno): valuta di metterne in pausa almeno uno.`
      );
    }
    tips.push(
      `Automatizza il bonifico PAC di ${FinanceEntry.formatCurrency(desiredSavingsCents)} il giorno dopo lo stipendio ("paga prima te stesso").`
    );

    const savingsRatePct = Math.round((desiredSavingsCents / income) * 100);

    const message = [
      `Su entrate di **${FinanceEntry.formatCurrency(income)}** e uscite fisse/obbligatorie stimate di **${FinanceEntry.formatCurrency(fixedMandatory)}**, hai un margine reale di **${FinanceEntry.formatCurrency(disposable)}/mese**.`,
      `Con strategia **${aggressive ? 'Risparmio Massimo' : conservative ? 'Prudente' : 'Equilibrata'}** puoi mettere da parte **${FinanceEntry.formatCurrency(desiredSavingsCents)}/mese (${savingsRatePct}%)** nel PAC, assegnando un tetto chiaro a ogni categoria di spesa.`,
      `Consigli chiave:\n• ${tips.join('\n• ')}`,
    ].join('\n\n');

    return {
      message,
      proposal: {
        type: 'kakebo_budget_plan',
        title: `Piano Risparmio ${savingsRatePct}% (${FinanceEntry.formatCurrency(desiredSavingsCents)}/mese)`,
        recommendedMonthlyPacCents: desiredSavingsCents,
        tips,
        budgets: recommendedBudgets,
      },
    };
  }

  // ===========================================================================
  // 3. DIAGNOSTICA STORICA COMPLETA
  // ===========================================================================

  static buildDiagnosticReply(agenda, kakebo) {
    const lines = [];
    lines.push(
      `**Agenda (${agenda.trackedDays} giorni analizzati):** tasso di completamento medio **${agenda.overallCompletionRate}%**, media pianificata **${agenda.avgPlannedHours}h/giorno** vs completata **${agenda.avgCompletedHours}h/giorno**.`
    );
    if (agenda.bestSlot?.total > 0) {
      lines.push(
        `• Picco di resa: **${agenda.bestSlot.label}** (${agenda.bestSlot.completionRate}%).`
      );
    }
    if (agenda.avgEnergy !== null) {
      lines.push(`• Energia media dalle Daily Review: **${agenda.avgEnergy}/5**.`);
    }
    if (kakebo.referenceIncomeCents > 0) {
      lines.push(
        `**Kakebo:** entrate **${FinanceEntry.formatCurrency(kakebo.referenceIncomeCents)}**, spese fisse/obbligatorie **${FinanceEntry.formatCurrency(kakebo.mandatoryFixedCents)}**, abbonamenti attivi **${FinanceEntry.formatCurrency(kakebo.subsMonthlyCents)}/mese**, tasso di risparmio attuale **${kakebo.currentSavingsRate}%**.`
      );
    }
    lines.push(
      'Chiedimi **"Organizza la mia giornata"** oppure **"Ottimizza Kakebo & Risparmi"** per generare subito un piano applicabile con 1 tap!'
    );

    return { message: lines.join('\n\n'), proposal: null };
  }
}
