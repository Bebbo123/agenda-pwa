/**
 * supabaseClient.js
 * -----------------------------------------------------------------------------
 * Punto unico di configurazione per il collegamento al tuo progetto Supabase.
 *
 * Come ottenere i 2 valori qui sotto (ci vogliono 2 minuti, gratis):
 * 1. Crea un account su https://supabase.com e crea un "New Project"
 * 2. Vai su Project Settings (ingranaggio in basso a sinistra) -> "API"
 * 3. Copia "Project URL" e "Publishable / anon public key" e incollali qui sotto.
 *
 * Nota sicurezza: la chiave "anon" (pubblica) è PROGETTATA per stare nel browser!
 * La sicurezza vera è garantita dalla Row Level Security (RLS) in schema.sql:
 * senza login valido, la chiave anon non può leggere né scrivere i tuoi dati.
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

export const SUPABASE_CONFIG = Object.freeze({
  url: 'https://pbutvzlcshpibsvbguso.supabase.co',
  anonKey: 'sb_publishable_NPvoaiNgR1gyrNuDFY-X4Q_WpQb-syS',
});

/**
 * Restituisce true solo quando hai inserito un URL e una chiave reali.
 * Finché non li inserisci, l'app resta utilizzabile in modalità demo locale!
 */
export function isSupabaseConfigured() {
  return (
    SUPABASE_CONFIG.url.startsWith('https://') &&
    !SUPABASE_CONFIG.url.includes('INSERISCI_QUI') &&
    SUPABASE_CONFIG.anonKey.length > 20 &&
    !SUPABASE_CONFIG.anonKey.includes('INSERISCI_QUI')
  );
}

/**
 * Crea (una volta sola) il client Supabase ufficiale.
 * Se non è ancora configurato, restituisce null senza far crashare l'app.
 */
export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey)
  : null;
