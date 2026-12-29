-- =============================================================================
-- schema_v2.sql — Migrazione Step 6 (Template Cloud, Daily Review, Realtime)
-- =============================================================================
-- Come applicarla su Supabase:
-- 1. Apri il tuo progetto agenda-pwa -> SQL Editor -> New query
-- 2. Incolla TUTTO questo file e clicca "Run"
-- (È 100% idempotente: puoi rieseguirlo senza rischiare errori o perdita dati.)
-- =============================================================================

-- 1. TABELLA TEMPLATE PERSONALIZZATI NEL CLOUD (corrisponde a DayTemplate)
create table if not exists public.day_templates (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null check (char_length(trim(name)) > 0),
  description text not null default '',
  blocks      jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_day_templates_user_created
  on public.day_templates (user_id, created_at desc);

alter table public.day_templates enable row level security;

drop policy if exists "Utente gestisce solo i propri template" on public.day_templates;
create policy "Utente gestisce solo i propri template"
  on public.day_templates
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. TABELLA DAILY REVIEW SERALE (corrisponde a DailyReview)
create table if not exists public.daily_reviews (
  id           uuid primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  agenda_date  date not null,
  energy_score smallint not null check (energy_score between 1 and 5),
  reflection   text not null default '',
  updated_at   timestamptz not null default now(),
  unique (user_id, agenda_date)
);

create index if not exists idx_daily_reviews_user_date
  on public.daily_reviews (user_id, agenda_date desc);

alter table public.daily_reviews enable row level security;

drop policy if exists "Utente gestisce solo le proprie review" on public.daily_reviews;
create policy "Utente gestisce solo le proprie review"
  on public.daily_reviews
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. ABILITAZIONE SUPABASE REALTIME (sincronizzazione live iPhone <-> PC)
-- Aggiunge le 4 tabelle alla pubblicazione `supabase_realtime` solo se non già presenti.
do $$
declare
  tbl text;
begin
  foreach tbl in array array['task_blocks', 'quick_notes', 'day_templates', 'daily_reviews']
  loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end
$$;
