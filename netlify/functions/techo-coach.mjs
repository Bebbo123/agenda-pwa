/**
 * netlify/functions/techo-coach.mjs
 * -----------------------------------------------------------------------------
 * Serverless Function Netlify per l'AI Coach "Sensei" (Multi-utente sicuro).
 *
 * Politica chiavi API multi-utente:
 * 1. Se l'utente invia la propria chiave personale (`x-user-gemini-key`), la
 *    funzione usa SEMPRE quella chiave (così ogni utente iscritto usa la propria
 *    quota gratuita di Google AI Studio).
 * 2. In assenza di chiave personale, la variabile server `GEMINI_API_KEY` viene
 *    usata SOLO se `OWNER_EMAIL` coincide con l'utente loggato (o se hai attivato
 *    esplicitamente `ALLOW_SHARED_GEMINI_KEY=true` su Netlify).
 * 3. Altrimenti risponde 401 `USER_API_KEY_REQUIRED` così l'app invita il nuovo
 *    utente a inserire la propria chiave gratuita (o usa il motore locale).
 */

const SYSTEM_INSTRUCTION = `Sei "Sensei" (師), il mentore personale integrato in Techo (taccuino minimalista giapponese per Time-Blocking, Piani Multi-Orizzonte e Kakebo).
Parli SEMPRE in italiano sobrio, concreto, diretto e incoraggiante (niente emoji eccessive).

Ricevi il contesto reale dell'utente in JSON (storico Agenda fino a 365 giorni, fasce orarie migliori, categorie saltate, Piani aperti, Kakebo con Entrate, Uscite fisse obbligatorie, Categorie Budget e PAC).

Regole fondamentali:
1. Per l'AGENDA:
   - Analizza davvero i dati storici (fasce con più completamenti, categorie saltate, energia media, piani aperti).
   - Se mancano dettagli per personalizzare la giornata (es. orario inizio/fine, impegni fissi, livello energia oggi), fai 1-2 domande brevi MA proponi già una bozza concreta modificabile oppure aggiorna la proposta appena l'utente risponde!
   - Non sovrapporre MAI due blocchi orari; orari sempre in formato "HH:MM" tra "05:00" e "23:00", massimo 3 blocchi con isPriority=true.
   - Categorie consentite: "focus", "work", "health", "personal", "admin".
2. Per il KAKEBO & RISPARMI:
   - Parti sempre da Entrate meno Uscite fisse obbligatorie.
   - Proponi limiti mensili realistici in centesimi interi (recommendedBudgetCents, multipli di 500 = 5€) per le categorie di spesa esistenti, calcola il risparmio mensile massimo sostenibile (recommendedMonthlyPacCents) e dai consigli concreti e pratici su come risparmiare il più possibile (taglio abbonamenti, sfizi, automatizzazione PAC).

Devi rispondere ESCLUSIVAMENTE con un oggetto JSON valido con questa struttura esatta:
{
  "message": "Testo della risposta in italiano (puoi usare **grassetto** ed elenchi con •).",
  "proposal": null
}
Quando proponi un piano giornaliero, imposta "proposal" così:
{
  "type": "day_plan",
  "title": "Titolo breve del piano",
  "blocks": [
    { "title": "...", "startTime": "08:00", "endTime": "10:00", "category": "focus", "isPriority": true, "notes": "..." }
  ]
}
Quando proponi una ottimizzazione budget Kakebo & PAC, imposta "proposal" così:
{
  "type": "kakebo_budget_plan",
  "title": "Piano Risparmio ...",
  "recommendedMonthlyPacCents": 45000,
  "tips": ["Consiglio 1", "Consiglio 2"],
  "budgets": [
    { "categoryId": "id-esistente-dal-contesto", "name": "Nome", "kakeboPillar": "optional", "previousBudgetCents": 15000, "recommendedBudgetCents": 10000 }
  ]
}`;

export default async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: 'JSON body non valido.' }, 400);
  }

  const userKey = (request.headers.get('x-user-gemini-key') || '').trim();
  const userEmail = String(body.userEmail || '').trim().toLowerCase();
  const ownerEmail = String(process.env.OWNER_EMAIL || '').trim().toLowerCase();
  const allowShared = process.env.ALLOW_SHARED_GEMINI_KEY === 'true';

  let apiKey = '';
  let keySource = 'none';

  if (userKey) {
    apiKey = userKey;
    keySource = 'user';
  } else if (
    process.env.GEMINI_API_KEY &&
    (allowShared || (ownerEmail && userEmail && userEmail === ownerEmail))
  ) {
    apiKey = process.env.GEMINI_API_KEY;
    keySource = 'server';
  }

  if (!apiKey) {
    return jsonResponse(
      {
        code: 'USER_API_KEY_REQUIRED',
        error: 'Inserisci la tua chiave personale gratuita di Google Gemini nelle impostazioni di Sensei.',
      },
      401
    );
  }

  const allowedModels = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
  const model = allowedModels.includes(body.model) ? body.model : 'gemini-2.5-flash';

  const history = Array.isArray(body.messages) ? body.messages.slice(-12) : [];
  const contents = [
    {
      role: 'user',
      parts: [
        {
          text: `CONTESTO REALE UTENTE (JSON):\n${JSON.stringify(body.context || {})}`,
        },
      ],
    },
    {
      role: 'model',
      parts: [
        {
          text: '{"message":"Contesto analizzato. Dimmi come posso aiutarti con Agenda o Kakebo.","proposal":null}',
        },
      ],
    },
    ...history.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: String(m.content || '') }],
    })),
  ];

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents,
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return jsonResponse(
        {
          error: `Gemini API ha risposto ${geminiRes.status}. Controlla che la tua chiave API sia valida.`,
          details: errText.slice(0, 300),
        },
        geminiRes.status === 400 || geminiRes.status === 403 ? 401 : 502
      );
    }

    const data = await geminiRes.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = safeParseJson(rawText);

    return jsonResponse({
      message: parsed.message || 'Ecco la mia analisi.',
      proposal: parsed.proposal ?? null,
      engine: `gemini:${model}`,
      keySource,
    });
  } catch (error) {
    return jsonResponse({ error: `Errore di connessione a Gemini: ${error.message}` }, 502);
  }
};

function safeParseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = String(text).match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return JSON.parse(match[0]);
      } catch {
        // fallback testo semplice
      }
    }
    return { message: String(text || 'Risposta ricevuta.'), proposal: null };
  }
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
