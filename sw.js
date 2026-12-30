/**
 * sw.js — Service Worker della PWA
 * -----------------------------------------------------------------------------
 * Un Service Worker è uno script che il browser esegue in background, separato
 * dalla pagina web. Ha due superpoteri fondamentali:
 * 1. Mette in cache i file statici dell'app (App Shell) così si avvia subito
 *    anche con connessione scarsa o assente (es. in metro sull'iPhone).
 * 2. Rende il sito riconoscibile come vera PWA installabile su iOS e desktop.
 *
 * REGOLA D'ORO:
 * - I file statici (HTML, CSS, JS, icone) usano strategia "Network-First con
 *   fallback a Cache": se sei online ottieni sempre l'ultima versione; se sei
 *   offline il Service Worker risponde dalla cache locale!
 * - Le chiamate API verso Supabase NON vanno MAI in cache: i dati devono
 *   arrivare sempre freschi dal database PostgreSQL.
 */

const CACHE_NAME = 'agenda-pwa-v9';

// Tutti i file essenziali dell'App Shell (percorsi relativi: funziona sia su Netlify sia su GitHub Pages!)
const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/tokens.css',
  './styles/base.css',
  './styles/layout.css',
  './styles/health.css',
  './styles/kakebo.css',
  './styles/planning.css',
  './styles/coach.css',
  './src/main.js',
  './src/controllers/HealthController.js',
  './src/controllers/KakeboController.js',
  './src/controllers/PlanningController.js',
  './src/controllers/CoachController.js',
  './src/models/TaskBlock.js',
  './src/models/DayAgenda.js',
  './src/models/QuickNote.js',
  './src/models/DayTemplate.js',
  './src/models/WeeklyStats.js',
  './src/models/DailyReview.js',
  './src/models/FocusTimer.js',
  './src/models/HydrationLog.js',
  './src/models/FoodProduct.js',
  './src/models/MealEntry.js',
  './src/models/HealthTrend.js',
  './src/models/FinanceEntry.js',
  './src/models/FinanceCategory.js',
  './src/models/Subscription.js',
  './src/models/SavingsGoal.js',
  './src/models/KakeboSummary.js',
  './src/models/GoalPlan.js',
  './src/models/HorizonSummary.js',
  './src/models/LifeContextAnalyzer.js',
  './src/models/SenseiEngine.js',
  './src/services/supabaseClient.js',
  './src/services/CloudStorageService.js',
  './src/services/OfflineQueue.js',
  './src/services/PwaService.js',
  './src/services/ExportService.js',
  './src/services/HealthCloudService.js',
  './src/services/OpenFoodFactsService.js',
  './src/services/BarcodeScannerService.js',
  './src/services/FinanceCloudService.js',
  './src/services/PlanningCloudService.js',
  './src/services/AiCoachService.js',
  './src/ui/AgendaUI.js',
  './src/ui/ChartRenderer.js',
  './src/ui/HealthUI.js',
  './src/ui/KakeboUI.js',
  './src/ui/PlanningUI.js',
  './src/ui/CoachUI.js',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

/**
 * FASE 1 — INSTALL: scarica e salva subito in cache tutti i file dell'App Shell.
 */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  // Attiva subito la nuova versione del Service Worker senza aspettare
  self.skipWaiting();
});

/**
 * FASE 2 — ACTIVATE: elimina le cache vecchie quando aggiorni CACHE_NAME (es. v1 -> v2).
 */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  // Prende subito il controllo di tutte le schede aperte
  self.clients.claim();
});

/**
 * FASE 3 — FETCH: intercetta le richieste di rete.
 */
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Gestiamo solo richieste GET (mai POST/PUT/DELETE verso il database)
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Non mettiamo MAI in cache chiamate a Supabase, Open Food Facts, Gemini o Netlify Functions
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('openfoodfacts.org') ||
    url.hostname.includes('googleapis.com') ||
    url.pathname.startsWith('/.netlify/functions/')
  ) {
    return;
  }

  // Solo per file della nostra stessa origine: Network-First con fallback Cache
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          // Se la risposta è valida, aggiorniamo la cache in background
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(() => caches.match(request))
    );
  }
});
