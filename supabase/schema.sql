-- =============================================================================
-- schema.sql — Database PostgreSQL per Agenda Time-Blocking PWA (Supabase)
-- =============================================================================
-- Come usarlo:
-- 1. Apri il tuo progetto su https://supabase.com
-- 2. Vai su "SQL Editor" nel menu a sinistra -> "New query"
-- 3. Incolla TUTTO questo file e clicca "Run"
-- =============================================================================

-- 1. TABELLA DEI BLOCCHI ORARI (corrisponde alla classe TaskBlock + data di DayAgenda)
create table if not exists public.task_blocks (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  agenda_date date not null,
  title       text not null check (char_length(trim(title)) > 0),
  start_time  text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time    text not null check (end_time   ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  category    text not null default 'focus',
  status      text not null default 'todo'
              check (status in ('todo', 'in_progress', 'done', 'skipped')),
  is_priority boolean not null default false,
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Indice composto: rende istantanee le query per utente + giorno/settimana
create index if not exists idx_task_blocks_user_date
  on public.task_blocks (user_id, agenda_date, start_time);

-- 2. TABELLA DEGLI APPUNTI LAMPO (corrisponde alla classe QuickNote)
create table if not exists public.quick_notes (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  text        text not null check (char_length(trim(text)) > 0),
  created_at  timestamptz not null default now()
);

create index if not exists idx_quick_notes_user_created
  on public.quick_notes (user_id, created_at desc);

-- 3. ROW LEVEL SECURITY (RLS) — LA SICUREZZA VERA NEL CLOUD
-- Abilitando RLS, PostgreSQL blocca TUTTO di default finché non scriviamo
-- policy esplicite: ogni utente autenticato vede e modifica SOLO le proprie righe.

alter table public.task_blocks enable row level security;
alter table public.quick_notes enable row level security;

-- Policy per task_blocks (lettura, inserimento, modifica, cancellazione)
-- Best practice Supabase: `to authenticated` + `(select auth.uid())` valutato una sola volta per query
drop policy if exists "Utente gestisce solo i propri blocchi" on public.task_blocks;
create policy "Utente gestisce solo i propri blocchi"
  on public.task_blocks
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Policy per quick_notes (lettura, inserimento, modifica, cancellazione)
drop policy if exists "Utente gestisce solo i propri appunti" on public.quick_notes;
create policy "Utente gestisce solo i propri appunti"
  on public.quick_notes
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. TABELLA TEMPLATE PERSONALIZZATI (Step 6)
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

-- 5. TABELLA DAILY REVIEW SERALE (Step 6)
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

-- 6. REALTIME PUBLICATION (sincronizzazione live iPhone <-> PC)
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
