-- =============================================================================
-- schema_v3_health.sql — Migrazione Rilascio 1 (Idratazione, Prodotti, Macros)
-- =============================================================================
-- Come applicarla su Supabase:
-- 1. Apri il tuo progetto agenda-pwa -> SQL Editor -> New query
-- 2. Incolla TUTTO questo file e clicca "Run"
-- (Idempotente: puoi rieseguirlo senza errori né perdita dati.)
-- =============================================================================

-- 1. TARGET GIORNALIERI SALUTE (1 riga per utente: acqua + kcal + P/C/F)
create table if not exists public.health_targets (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  water_goal_ml  integer not null default 2500 check (water_goal_ml between 500 and 10000),
  kcal_goal      integer not null default 2200 check (kcal_goal between 800 and 8000),
  protein_goal_g integer not null default 150  check (protein_goal_g between 20 and 500),
  carbs_goal_g   integer not null default 230  check (carbs_goal_g between 0 and 1000),
  fat_goal_g     integer not null default 70   check (fat_goal_g between 10 and 300),
  updated_at     timestamptz not null default now()
);

alter table public.health_targets enable row level security;

drop policy if exists "Utente gestisce solo i propri target salute" on public.health_targets;
create policy "Utente gestisce solo i propri target salute"
  on public.health_targets
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2. LOG IDRATAZIONE GIORNALIERA (ogni bicchiere / bottiglia registrata)
create table if not exists public.hydration_logs (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  agenda_date date not null,
  amount_ml   integer not null check (amount_ml > 0 and amount_ml <= 5000),
  logged_at   timestamptz not null default now()
);

create index if not exists idx_hydration_logs_user_date
  on public.hydration_logs (user_id, agenda_date, logged_at desc);

alter table public.hydration_logs enable row level security;

drop policy if exists "Utente gestisce solo la propria idratazione" on public.hydration_logs;
create policy "Utente gestisce solo la propria idratazione"
  on public.hydration_logs
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. LIBRERIA PRODOTTI ALIMENTARI (valori nutrizionali per 100g + barcode EAN)
create table if not exists public.food_products (
  id                uuid primary key,
  user_id           uuid not null references auth.users(id) on delete cascade,
  barcode           text not null default '',
  name              text not null check (char_length(trim(name)) > 0),
  brand             text not null default '',
  kcal_per_100g     numeric(7,2) not null default 0 check (kcal_per_100g >= 0),
  protein_per_100g  numeric(6,2) not null default 0 check (protein_per_100g >= 0),
  carbs_per_100g    numeric(6,2) not null default 0 check (carbs_per_100g >= 0),
  fat_per_100g      numeric(6,2) not null default 0 check (fat_per_100g >= 0),
  fiber_per_100g    numeric(6,2) not null default 0 check (fiber_per_100g >= 0),
  default_serving_g numeric(6,1) not null default 100 check (default_serving_g > 0),
  created_at        timestamptz not null default now()
);

create index if not exists idx_food_products_user_name
  on public.food_products (user_id, name);

create unique index if not exists idx_food_products_user_barcode
  on public.food_products (user_id, barcode)
  where barcode <> '';

alter table public.food_products enable row level security;

drop policy if exists "Utente gestisce solo i propri prodotti" on public.food_products;
create policy "Utente gestisce solo i propri prodotti"
  on public.food_products
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 4. DIARIO PASTI GIORNALIERO (con snapshot dei macros per la grammatura inserita)
create table if not exists public.meal_entries (
  id           uuid primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  agenda_date  date not null,
  meal_type    text not null check (meal_type in ('colazione', 'pranzo', 'cena', 'spuntino')),
  product_id   uuid references public.food_products(id) on delete set null,
  product_name text not null check (char_length(trim(product_name)) > 0),
  grams        numeric(7,1) not null check (grams > 0),
  kcal         numeric(7,1) not null default 0 check (kcal >= 0),
  protein_g    numeric(6,1) not null default 0 check (protein_g >= 0),
  carbs_g      numeric(6,1) not null default 0 check (carbs_g >= 0),
  fat_g        numeric(6,1) not null default 0 check (fat_g >= 0),
  logged_at    timestamptz not null default now()
);

create index if not exists idx_meal_entries_user_date
  on public.meal_entries (user_id, agenda_date, logged_at asc);

alter table public.meal_entries enable row level security;

drop policy if exists "Utente gestisce solo i propri pasti" on public.meal_entries;
create policy "Utente gestisce solo i propri pasti"
  on public.meal_entries
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. ABILITAZIONE REALTIME ANCHE SULLE TABELLE SALUTE
do $$
declare
  tbl text;
begin
  foreach tbl in array array['health_targets', 'hydration_logs', 'food_products', 'meal_entries']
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
