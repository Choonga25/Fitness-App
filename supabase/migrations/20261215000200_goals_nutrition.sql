-- Goals, nutrition targets and nutrition tracking.
-- Spec: §7 (nutrition tracker), §8 (BMR/TDEE), §25 (goals), §26.

-- Goals (§25). A change never overwrites a goal: the old row is marked
-- superseded and a new row points back to it.
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_type text not null check (goal_type in (
    'fitness_goal', 'body_weight', 'body_fat', 'daily_steps',
    'weekly_cardio_minutes', 'weekly_workouts', 'milestone')),
  fitness_goal text check (fitness_goal in ('fat_loss', 'maintenance', 'muscle_gain', 'recomposition')),
  title text not null check (char_length(title) between 1 and 120),
  target_value numeric(10, 2),
  unit text,
  start_date date not null,
  target_date date,
  status text not null default 'active'
    check (status in ('active', 'paused', 'completed', 'superseded', 'cancelled')),
  supersedes_id uuid references public.goals (id) on delete set null,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (target_date is null or target_date >= start_date),
  check (goal_type <> 'fitness_goal' or fitness_goal is not null)
);
create index goals_user_type_status_idx on public.goals (user_id, goal_type, status);
select private.add_standard_triggers('goals');
select private.apply_owner_rls('goals');

-- Dated history of calorie and macro targets (§8). The target in force on a
-- day is the latest row with effective_from <= that day.
create table public.nutrition_targets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  effective_from date not null,
  calories_kcal integer not null check (calories_kcal between 0 and 10000),
  protein_g numeric(6, 1) not null check (protein_g between 0 and 1000),
  carbs_g numeric(6, 1) not null check (carbs_g between 0 and 2000),
  fat_g numeric(6, 1) not null check (fat_g between 0 and 1000),
  fibre_g numeric(6, 1) check (fibre_g between 0 and 300),
  method text not null default 'manual'
    check (method in ('manual', 'mifflin_st_jeor', 'katch_mcardle')),
  calculation_inputs jsonb,
  manual_overrides text[] not null default '{}',
  safety_flags text[] not null default '{}',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index nutrition_targets_user_date_uidx
  on public.nutrition_targets (user_id, effective_from) where deleted_at is null;
select private.add_standard_triggers('nutrition_targets');
select private.apply_owner_rls('nutrition_targets');

-- Foods (§7). user_id null = cached public database entry (Open Food Facts,
-- USDA) written by the server; user_id set = custom or label-entered food.
-- Nutrients are per 100 g or 100 ml and stay null when unknown: missing
-- values are never filled in (§7 "never fabricate").
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in (
    'open_food_facts', 'usda', 'custom', 'nutrition_label', 'recipe', 'seed')),
  source_ref text,
  source_url text,
  source_fetched_at timestamptz,
  data_quality text not null check (data_quality in ('verified', 'user_entered', 'estimate')),
  barcode text check (barcode ~ '^[0-9]{6,14}$'),
  name text not null check (char_length(name) between 1 and 200),
  brand text,
  countries text[] not null default '{}',
  basis text not null default 'per_100g' check (basis in ('per_100g', 'per_100ml')),
  density_g_per_ml numeric(6, 3) check (density_g_per_ml > 0),
  energy_kcal numeric(7, 2) check (energy_kcal >= 0),
  protein_g numeric(6, 2) check (protein_g between 0 and 100),
  carbs_g numeric(6, 2) check (carbs_g between 0 and 100),
  fat_g numeric(6, 2) check (fat_g between 0 and 100),
  fibre_g numeric(6, 2) check (fibre_g between 0 and 100),
  sugar_g numeric(6, 2) check (sugar_g between 0 and 100),
  sodium_mg numeric(8, 2) check (sodium_mg between 0 and 100000),
  serving_size numeric(8, 2) check (serving_size > 0),
  serving_label text,
  raw_or_cooked text check (raw_or_cooked in ('raw', 'cooked', 'as_sold')),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index foods_source_ref_uidx
  on public.foods (source, source_ref) where user_id is null and source_ref is not null;
create index foods_user_idx on public.foods (user_id);
create index foods_barcode_idx on public.foods (barcode) where barcode is not null;
create index foods_name_trgm_idx on public.foods using gin (name extensions.gin_trgm_ops);
select private.add_standard_triggers('foods');
select private.apply_shared_rls('foods');

-- Named portions such as "1 slice = 38 g".
create table public.food_portions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 80),
  amount numeric(8, 2) not null check (amount > 0),
  amount_unit text not null default 'g' check (amount_unit in ('g', 'ml')),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index food_portions_food_idx on public.food_portions (food_id);
select private.add_standard_triggers('food_portions');
select private.apply_shared_rls('food_portions');

create table public.food_favourites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, food_id)
);
select private.add_standard_triggers('food_favourites');
select private.apply_owner_rls('food_favourites');

-- Breakfast, lunch, dinner, snacks plus custom categories (§7).
create table public.meal_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  sort_order smallint not null default 0,
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, name)
);
select private.add_standard_triggers('meal_categories');
select private.apply_owner_rls('meal_categories');

create table public.saved_meals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  notes text,
  is_favourite boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index saved_meals_user_idx on public.saved_meals (user_id);
select private.add_standard_triggers('saved_meals');
select private.apply_owner_rls('saved_meals');

create table public.saved_meal_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  saved_meal_id uuid not null references public.saved_meals (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete restrict,
  quantity numeric(8, 2) not null check (quantity > 0),
  unit text not null check (unit in ('g', 'ml', 'serving', 'portion')),
  portion_id uuid references public.food_portions (id) on delete set null,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index saved_meal_items_meal_idx on public.saved_meal_items (saved_meal_id);
select private.add_standard_triggers('saved_meal_items');
select private.apply_owner_rls('saved_meal_items');

-- Food diary (§7). Nutrient columns are a snapshot of the totals for this
-- entry at the time it was logged, so editing the food or recipe later never
-- changes history.
create table public.food_diary_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date date not null,
  meal_category_id uuid not null references public.meal_categories (id) on delete restrict,
  food_id uuid references public.foods (id) on delete set null,
  saved_meal_id uuid references public.saved_meals (id) on delete set null,
  quantity numeric(8, 2) not null check (quantity > 0),
  unit text not null check (unit in ('g', 'ml', 'serving', 'portion')),
  portion_id uuid references public.food_portions (id) on delete set null,
  amount_g numeric(8, 2) check (amount_g >= 0),
  raw_or_cooked text check (raw_or_cooked in ('raw', 'cooked', 'as_sold')),
  food_name text not null,
  brand text,
  data_quality text not null check (data_quality in ('verified', 'user_entered', 'estimate')),
  source text not null,
  energy_kcal numeric(8, 2) check (energy_kcal >= 0),
  protein_g numeric(7, 2) check (protein_g >= 0),
  carbs_g numeric(7, 2) check (carbs_g >= 0),
  fat_g numeric(7, 2) check (fat_g >= 0),
  fibre_g numeric(7, 2) check (fibre_g >= 0),
  sugar_g numeric(7, 2) check (sugar_g >= 0),
  sodium_mg numeric(9, 2) check (sodium_mg >= 0),
  logged_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index food_diary_user_date_idx on public.food_diary_entries (user_id, entry_date);
create index food_diary_user_food_idx on public.food_diary_entries (user_id, food_id);
select private.add_standard_triggers('food_diary_entries');
select private.apply_owner_rls('food_diary_entries');

-- Server-side cache of public food database responses (§30). No policies are
-- granted, so only the server (service role) can read or write it.
create table public.food_search_cache (
  id uuid primary key default gen_random_uuid(),
  source text not null check (source in ('open_food_facts', 'usda')),
  query_key text not null,
  response jsonb not null,
  fetched_at timestamptz not null default now(),
  unique (source, query_key)
);
alter table public.food_search_cache enable row level security;
alter table public.food_search_cache force row level security;
revoke all on public.food_search_cache from anon, authenticated;
