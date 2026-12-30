-- =============================================================================
-- schema_v7_ai_coach.sql — Impostazioni AI personali multi-utente (BYOK)
-- =============================================================================
-- Ogni utente registrato custodisce la PROPRIA chiave Gemini API personale
-- protetta da Row Level Security: nessun altro utente può leggerla o usarla.
-- =============================================================================

create table if not exists public.user_ai_settings (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  gemini_api_key   text not null default '',
  preferred_model  text not null default 'gemini-2.5-flash',
  savings_strategy text not null default 'balanced'
                   check (savings_strategy in ('balanced', 'aggressive', 'conservative')),
  updated_at       timestamptz not null default now()
);

alter table public.user_ai_settings enable row level security;

drop policy if exists "Utente gestisce solo le proprie impostazioni AI" on public.user_ai_settings;
create policy "Utente gestisce solo le proprie impostazioni AI"
  on public.user_ai_settings
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
