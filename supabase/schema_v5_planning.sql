-- =============================================================================
-- schema_v5_planning.sql — Migrazione Rilascio 3 (Pianificazione Multi-Orizzonte)
-- =============================================================================
-- Orizzonti supportati:
-- - weekly    (es. "2026-W53")
-- - monthly   (es. "2026-12")
-- - quarterly (es. "2026-Q4")
-- - yearly    (es. "2026")
--
-- Come applicarla su Supabase:
-- 1. Apri il tuo progetto agenda-pwa -> SQL Editor -> New query
-- 2. Incolla TUTTO questo file e clicca "Run"
-- =============================================================================

create table if not exists public.goal_plans (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  horizon     text not null check (horizon in ('weekly', 'monthly', 'quarterly', 'yearly')),
  period_key  text not null check (char_length(trim(period_key)) > 0),
  title       text not null check (char_length(trim(title)) > 0),
  category    text not null default 'focus',
  status      text not null default 'active' check (status in ('active', 'completed', 'paused')),
  progress    smallint not null default 0 check (progress between 0 and 100),
  key_results jsonb not null default '[]'::jsonb,
  notes       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_goal_plans_user_horizon_period
  on public.goal_plans (user_id, horizon, period_key);

alter table public.goal_plans enable row level security;

drop policy if exists "Utente gestisce solo i propri piani" on public.goal_plans;
create policy "Utente gestisce solo i propri piani"
  on public.goal_plans
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Abilitazione Realtime live iPhone <-> PC
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'goal_plans'
  ) then
    alter publication supabase_realtime add table public.goal_plans;
  end if;
end
$$;
