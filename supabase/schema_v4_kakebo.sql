-- =============================================================================
-- schema_v4_kakebo.sql — Migrazione Rilascio 2 (Kakebo, Abbonamenti & PAC)
-- =============================================================================
-- Come applicarla su Supabase:
-- 1. Apri il tuo progetto agenda-pwa -> SQL Editor -> New query
-- 2. Incolla TUTTO questo file e clicca "Run"
-- (Idempotente: puoi rieseguirlo senza errori né perdita dati.)
-- =============================================================================

-- 1. MOVIMENTI FINANZIARI (Entrate, Spese nei 4 pilastri Kakebo, Versamenti PAC)
-- Nota architetturale: usiamo `amount_cents` (integer in centesimi) invece di float
-- per evitare errori di arrotondamento monetario!
create table if not exists public.finance_entries (
  id            uuid primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  entry_date    date not null,
  type          text not null check (type in ('income', 'expense', 'saving')),
  kakebo_pillar text not null default 'survival'
                check (kakebo_pillar in ('survival', 'optional', 'culture', 'extra', 'income', 'pac')),
  title         text not null check (char_length(trim(title)) > 0),
  amount_cents  integer not null check (amount_cents > 0),
  notes         text not null default '',
  created_at    timestamptz not null default now()
);

create index if not exists idx_finance_entries_user_date
  on public.finance_entries (user_id, entry_date desc, created_at desc);

alter table public.finance_entries enable row level security;

drop policy if exists "Utente gestisce solo i propri movimenti" on public.finance_entries;
create policy "Utente gestisce solo i propri movimenti"
  on public.finance_entries
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. ABBONAMENTI & SPESE RICORRENTI (mensili o annuali)
create table if not exists public.recurring_subscriptions (
  id            uuid primary key,
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null check (char_length(trim(name)) > 0),
  amount_cents  integer not null check (amount_cents > 0),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('monthly', 'yearly')),
  kakebo_pillar text not null default 'survival'
                check (kakebo_pillar in ('survival', 'optional', 'culture', 'extra', 'pac')),
  billing_day   smallint not null default 1 check (billing_day between 1 and 31),
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

create index if not exists idx_recurring_subscriptions_user
  on public.recurring_subscriptions (user_id, is_active);

alter table public.recurring_subscriptions enable row level security;

drop policy if exists "Utente gestisce solo i propri abbonamenti" on public.recurring_subscriptions;
create policy "Utente gestisce solo i propri abbonamenti"
  on public.recurring_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. PIANO DI ACCUMULO (PAC) & OBIETTIVI DI RISPARMIO
create table if not exists public.savings_goals (
  id                         uuid primary key,
  user_id                    uuid not null references auth.users(id) on delete cascade,
  name                       text not null check (char_length(trim(name)) > 0),
  target_cents               integer not null check (target_cents > 0),
  current_cents              integer not null default 0 check (current_cents >= 0),
  monthly_contribution_cents integer not null default 0 check (monthly_contribution_cents >= 0),
  created_at                 timestamptz not null default now()
);

create index if not exists idx_savings_goals_user
  on public.savings_goals (user_id, created_at desc);

alter table public.savings_goals enable row level security;

drop policy if exists "Utente gestisce solo i propri obiettivi PAC" on public.savings_goals;
create policy "Utente gestisce solo i propri obiettivi PAC"
  on public.savings_goals
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. ABILITAZIONE REALTIME SULLE TABELLE KAKEBO & PAC
do $$
declare
  tbl text;
begin
  foreach tbl in array array['finance_entries', 'recurring_subscriptions', 'savings_goals']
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
