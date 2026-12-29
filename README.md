# Agenda Time-Blocking PWA

Web App / PWA personale di agenda e time-blocking ad alto contrasto (dark mode), sincronizzata nel cloud con Supabase, dotata di coda offline persistente, statistiche settimanali e architettura modulare orientata agli oggetti (OOP).

## Stack Tecnologico

- **Frontend:** HTML5 + CSS3 (Mobile-First, Design Tokens) + JavaScript ES6+ (`type="module"`, Classi reali, zero build step)
- **PWA & Resilienza Offline:** `manifest.json` + Service Worker (`sw.js`, v3) + `PwaService.js` + `OfflineQueue.js` (`localStorage` + coalescing + flush FIFO)
- **Produttività Avanzata:** `FocusTimer.js` (countdown preciso in background + avviso Web Audio), azioni rapide (`±15m`, `Rimanda a domani`), ricerca live, `DayTemplate.js` personalizzati nel Cloud, `DailyReview.js` serale, `WeeklyStats.js` e `ExportService.js` (JSON/CSV)
- **Backend & Cloud Sync:** Supabase (Auth + PostgreSQL con Row Level Security + **Realtime WebSocket** live iPhone ↔ PC)
- **Deploy Continuo:** GitHub + Netlify (`netlify.toml`, HTTPS automatico gratuito)

## Mappa delle Cartelle

```text
agenda-pwa/
├── index.html                      # Scheletro HTML + meta tag PWA/iOS
├── manifest.json                   # Identità PWA (nome, icone, colori, display standalone)
├── sw.js                           # Service Worker (cache App Shell v2, bypass Supabase)
├── netlify.toml                    # Configurazione hosting e header PWA per Netlify
├── .gitignore                      # File esclusi dal repository Git
├── assets/
│   └── icons/                      # Icone PNG (180px iPhone, 192px e 512px PWA)
├── styles/
│   ├── tokens.css                  # Palette dark (#0B0C0E / #121418), bordi (#242830), safe-area
│   ├── base.css                    # Reset CSS, tipografia, tabular-nums
│   └── layout.css                  # Layout mobile-first, touch target >= 44px, vista PC
├── src/
│   ├── main.js                     # Orchestratore: collega UI, Modelli, Cloud, Coda Offline e PWA
│   ├── models/                     # Logica di dominio pura (nessun DOM, nessun database)
│   │   ├── TaskBlock.js            # Singolo blocco orario (dati, validazione, stato)
│   │   ├── DayAgenda.js            # Intera giornata (blocchi, Top 3 Priorità, calcolo %)
│   │   ├── QuickNote.js            # Appunto lampo convertibile in TaskBlock
│   │   ├── DayTemplate.js          # Template giornalieri (Feriale, Weekend)
│   │   └── WeeklyStats.js          # Statistiche settimanali OOP per categoria e totali
│   ├── services/                   # Infrastruttura (Cloud, Coda Offline, Browser API)
│   │   ├── supabaseClient.js       # Configurazione SDK Supabase
│   │   ├── CloudStorageService.js  # Auth + CRUD su PostgreSQL
│   │   ├── OfflineQueue.js         # Coda persistente su localStorage con coalescing e flush FIFO
│   │   └── PwaService.js           # Service Worker + monitoraggio online/offline
│   └── ui/                         # Presentazione e interazione utente (solo DOM)
│       └── AgendaUI.js             # Disegna timeline, header, statistiche e ascolta eventi
└── supabase/
    └── schema.sql                  # Tabelle PostgreSQL e policy RLS
```

## GitHub + Deploy Continuo su Netlify

Ogni volta che fai `git push` su GitHub, Netlify ripubblica automaticamente la nuova versione in pochi secondi.

### 1. Collega il repository locale a GitHub
Crea un repository vuoto su https://github.com/new (es. `agenda-pwa`, senza README) e poi esegui nella cartella del progetto:

```bash
git remote add origin https://github.com/<TUO-UTENTE>/agenda-pwa.git
git branch -M main
git push -u origin main
```

### 2. Attiva il Deploy Continuo su Netlify
1. Accedi a https://app.netlify.com → **Add new site → Import an existing project**.
2. Scegli **GitHub** e seleziona il repository `agenda-pwa`.
3. Netlify leggerà automaticamente `netlify.toml` (publish `.`, nessun build command) → clicca **Deploy site**.

### 3. Aggiorna l'URL su Supabase
In **Supabase → Authentication → URL Configuration**, imposta **Site URL** e **Redirect URLs** sul tuo URL definitivo `https://<tuo-sito>.netlify.app`.

### 4. Regola d'oro per gli aggiornamenti futuri della PWA
Ogni volta che modifichi file HTML, CSS o JS e fai `git push`:
- Incrementa `CACHE_NAME` in `sw.js` (es. da `agenda-pwa-v2` a `agenda-pwa-v3`) così iPhone e PC scaricano subito la nuova versione e puliscono la vecchia cache!

### Installazione su iPhone
1. Apri il tuo link `https://...` in **Safari** su iPhone.
2. Tocca **Condividi → Aggiungi alla schermata Home**.
3. Apri **Agenda** dalla Home: si avvia a schermo intero e funziona anche offline con sincronizzazione automatica al rientro in rete.
