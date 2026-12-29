# Agenda Life OS — PWA Modulare OOP

Web App / PWA personale ad alto contrasto (dark mode `#0B0C0E` / `#121418`), progettata con architettura orientata agli oggetti (OOP) e sincronizzata in tempo reale su **Supabase (PostgreSQL + Auth + Realtime)** tra iPhone e PC.

## I 4 Pilastri del Life OS

1. **◷ Agenda & Time-Blocking**
   - Timeline proporzionale `05:00–23:00`, linea `"Adesso"`, Top 3 Priorità, barra `%` e contatori attive/chiuse.
   - **Focus Timer live** (`FocusTimer.js`), azioni rapide `±15m` / `↷ Domani`, ricerca live, Quick Capture, Template personalizzati nel Cloud, Statistiche settimanali (`WeeklyStats.js`), Daily Review serale (`DailyReview.js`) e backup JSON/CSV (`ExportService.js`).
   - Coda offline persistente (`OfflineQueue.js`) su `localStorage` con coalescing e flush FIFO.
2. **◎ Pianificazione Multi-Orizzonte**
   - Bussola strategica **Settimanale · Mensile · Trimestrale · Annuale** (`GoalPlan.js`, `HorizonSummary.js`).
   - Milestone spuntabili con calcolo `%` automatico e pulsante **`→ Timeline`** per trasformare un obiettivo nel primo blocco orario libero di oggi.
3. **€ Kakebo, Abbonamenti & Piano di Accumulo (PAC)**
   - Importi in centesimi interi (`FinanceEntry.js`) nei 4 pilastri Kakebo (*Necessità*, *Desideri*, *Cultura*, *Imprevisti*), Entrate, Tasso di risparmio %.
   - Abbonamenti mensili/annuali (`Subscription.js`) con peso mensile/annuo e registrazione 1-tap nel mese.
   - Piano di Accumulo (`SavingsGoal.js`) con stima automatica dei mesi al traguardo e versamento rapido `+ Versa`.
4. **💧 Salute, Idratazione & Macros + Scanner Barcode**
   - Idratazione giornaliera (`HydrationLog.js`) + widget rapido `+250ml` nell'header Giorno.
   - Diario Macros (`MealEntry.js`, `FoodProduct.js`) con calcolo proporzionale live in base ai grammi.
   - Scanner codice a barre con fotocamera posteriore iPhone HTTPS (`BarcodeScannerService.js`) + catalogo italiano gratuito **Open Food Facts** (`OpenFoodFactsService.js`) + libreria prodotti salvata su Supabase.

## Migrazioni SQL (Supabase SQL Editor)

Esegui in ordine nel tuo progetto Supabase:
1. `supabase/schema.sql` *(base Agenda + Template Cloud + Daily Review + Realtime)*
2. `supabase/schema_v3_health.sql` *(Idratazione, Prodotti, Pasti, Target Salute)*
3. `supabase/schema_v4_kakebo.sql` *(Kakebo, Abbonamenti, PAC)*
4. `supabase/schema_v5_planning.sql` *(Pianificazione Multi-Orizzonte)*

## Deploy Continuo (GitHub + Netlify)

Ogni `git push` su `main` attiva il deploy automatico HTTPS su Netlify tramite `netlify.toml`.
Ricorda di incrementare `CACHE_NAME` in `sw.js` (attualmente `agenda-pwa-v6`) ogni volta che pubblichi modifiche front-end.
