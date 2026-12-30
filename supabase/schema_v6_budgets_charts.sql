-- =============================================================================
-- schema_v6_budgets_charts.sql — Categorie Personalizzabili & Budget Kakebo
-- =============================================================================
-- 1. Aggiunge `category_name` ai movimenti (es. "Stipendio", "Spettacoli", "Spesa")
--    separando nettamente le categorie di Entrata da quelle di Spesa.
-- 2. Crea `finance_categories` per personalizzare categorie di Entrata/Spesa e
--    impostare un limite massimo mensile (`monthly_budget_cents`) per ogni spesa.
-- =============================================================================

alter table public.finance_entries
  add column if not exists category_name text not null default '';

create table if not exists public.finance_categories (
  id                   uuid primary key,
  user_id              uuid not null references auth.users(id) on delete cascade,
  kind                 text not null check (kind in ('income', 'expense')),
  name                 text not null check (char_length(trim(name)) > 0),
  kakebo_pillar        text not null default 'survival'
                       check (kakebo_pillar in ('survival', 'optional', 'culture', 'extra', 'income')),
  monthly_budget_cents integer not null default 0 check (monthly_budget_cents >= 0),
  created_at           timestamptz not null default now()
);

create index if not exists idx_finance_categories_user_kind
  on public.finance_categories (user_id, kind, name);

alter table public.finance_categories enable row level security;

drop policy if exists "Utente gestisce solo le proprie categorie finanze" on public.finance_categories;
create policy "Utente gestisce solo le proprie categorie finanze"
  on public.finance_categories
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
      and tablename = 'finance_categories'
  ) then
    alter publication supabase_realtime add table public.finance_categories;
  end if;
end
$$;
