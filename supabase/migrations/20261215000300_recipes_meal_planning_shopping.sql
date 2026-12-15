-- Recipes, meal planning, shopping lists and grocery prices.
-- Spec: §9 (meal planner), §10 (recipe library), §11 (shopping and costs), §26.

-- Recipes (§10). user_id null = built-in starter recipe.
-- Per-serving nutrition is calculated from recipe_ingredients by the app and
-- cached here with the time it was calculated.
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  description text,
  categories text[] not null default '{}',
  tags text[] not null default '{}',
  servings numeric(5, 2) not null check (servings > 0),
  prep_minutes smallint check (prep_minutes between 0 and 1440),
  cook_minutes smallint check (cook_minutes between 0 and 1440),
  difficulty text not null default 'easy' check (difficulty in ('easy', 'medium', 'hard')),
  instructions text[] not null default '{}',
  equipment text[] not null default '{}',
  storage_instructions text,
  reheating_instructions text,
  substitutions jsonb not null default '[]'::jsonb,
  meal_prep_friendly boolean not null default false,
  serving_weight_cooked_g numeric(8, 2) check (serving_weight_cooked_g > 0),
  energy_kcal_per_serving numeric(8, 2),
  protein_g_per_serving numeric(7, 2),
  carbs_g_per_serving numeric(7, 2),
  fat_g_per_serving numeric(7, 2),
  fibre_g_per_serving numeric(7, 2),
  cost_aud_per_serving numeric(8, 2),
  nutrition_calculated_at timestamptz,
  attribution text,
  image_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index recipes_user_idx on public.recipes (user_id);
create index recipes_title_trgm_idx on public.recipes using gin (title extensions.gin_trgm_ops);
create index recipes_categories_idx on public.recipes using gin (categories);
select private.add_standard_triggers('recipes');
select private.apply_shared_rls('recipes');

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  food_id uuid not null references public.foods (id) on delete restrict,
  quantity numeric(8, 2) not null check (quantity > 0),
  unit text not null check (unit in ('g', 'ml', 'serving', 'portion', 'each')),
  amount_g numeric(8, 2) check (amount_g >= 0),
  raw_or_cooked text check (raw_or_cooked in ('raw', 'cooked', 'as_sold')),
  preparation_note text,
  substitution_note text,
  is_optional boolean not null default false,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);
create index recipe_ingredients_food_idx on public.recipe_ingredients (food_id);
select private.add_standard_triggers('recipe_ingredients');
select private.apply_shared_rls('recipe_ingredients');

create table public.recipe_favourites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, recipe_id)
);
select private.add_standard_triggers('recipe_favourites');
select private.apply_owner_rls('recipe_favourites');

-- Diary entries can come from a recipe.
alter table public.food_diary_entries
  add column recipe_id uuid references public.recipes (id) on delete set null;

-- Supermarkets and prices (§11) ----------------------------------------------

create table public.supermarkets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  -- Public product search page, with {query} replaced by the search text.
  search_url_template text check (search_url_template ~ '^https://'),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index supermarkets_slug_uidx
  on public.supermarkets (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);
select private.add_standard_triggers('supermarkets');
select private.apply_shared_rls('supermarkets');

create table public.grocery_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  supermarket_id uuid not null references public.supermarkets (id) on delete cascade,
  product_name text not null,
  pack_size numeric(9, 2) not null check (pack_size > 0),
  pack_unit text not null check (pack_unit in ('g', 'ml', 'each')),
  shopping_category text not null default 'other' check (shopping_category in (
    'meat_poultry', 'seafood', 'dairy', 'fruit_veg', 'grains_carbs', 'frozen',
    'pantry', 'supplements', 'other')),
  product_url text check (product_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index grocery_products_food_idx on public.grocery_products (food_id);
create index grocery_products_supermarket_idx on public.grocery_products (supermarket_id);
select private.add_standard_triggers('grocery_products');
select private.apply_shared_rls('grocery_products');

-- Price history. Every price records its source and date; is_estimate stays
-- true unless the price came from a receipt or the shelf (§11).
create table public.grocery_prices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  grocery_product_id uuid not null references public.grocery_products (id) on delete cascade,
  price_aud numeric(9, 2) not null check (price_aud >= 0),
  unit_price_aud numeric(10, 4) check (unit_price_aud >= 0),
  unit_price_basis text check (unit_price_basis in ('per_kg', 'per_l', 'each', 'per_100g', 'per_100ml')),
  source text not null check (char_length(source) between 1 and 200),
  is_estimate boolean not null default true,
  recorded_on date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index grocery_prices_product_date_idx on public.grocery_prices (grocery_product_id, recorded_on desc);
select private.add_standard_triggers('grocery_prices');
select private.apply_shared_rls('grocery_prices');

-- Meal planning (§9) ---------------------------------------------------------

create table public.meal_plan_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  meals_per_day smallint not null default 4 check (meals_per_day between 1 and 8),
  weekly_budget_aud numeric(8, 2) check (weekly_budget_aud >= 0),
  preferred_ingredients text[] not null default '{}',
  disliked_ingredients text[] not null default '{}',
  allergens text[] not null default '{}',
  preferred_proteins text[] not null default '{}',
  max_difficulty text not null default 'medium' check (max_difficulty in ('easy', 'medium', 'hard')),
  max_cook_minutes smallint check (max_cook_minutes between 0 and 1440),
  servings smallint not null default 1 check (servings between 1 and 20),
  available_ingredients text[] not null default '{}',
  preferred_supermarket_ids uuid[] not null default '{}',
  repetition jsonb not null default '{}'::jsonb,
  accuracy_priority text not null default 'balanced'
    check (accuracy_priority in ('balanced', 'protein', 'calories')),
  budget_mode boolean not null default false,
  excluded_recipe_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.add_standard_triggers('meal_plan_preferences');
select private.apply_owner_rls('meal_plan_preferences');

create table public.meal_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  start_date date not null,
  end_date date not null,
  mode text not null check (mode in ('variety', 'meal_prep', 'mixed')),
  -- Snapshot of the targets and preferences used to generate the plan.
  settings jsonb not null default '{}'::jsonb,
  solver_summary jsonb,
  status text not null default 'draft' check (status in ('draft', 'active', 'archived')),
  is_favourite boolean not null default false,
  duplicated_from_id uuid references public.meal_plans (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (end_date >= start_date),
  check (end_date - start_date <= 62)
);
create index meal_plans_user_dates_idx on public.meal_plans (user_id, start_date);
select private.add_standard_triggers('meal_plans');
select private.apply_owner_rls('meal_plans');

create table public.meal_plan_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  meal_plan_id uuid not null references public.meal_plans (id) on delete cascade,
  plan_date date not null,
  slot smallint not null check (slot between 1 and 8),
  slot_label text,
  scheduled_time time,
  recipe_id uuid references public.recipes (id) on delete set null,
  recipe_title text not null,
  servings numeric(5, 2) not null check (servings > 0),
  is_locked boolean not null default false,
  ingredient_overrides jsonb not null default '[]'::jsonb,
  energy_kcal numeric(8, 2),
  protein_g numeric(7, 2),
  carbs_g numeric(7, 2),
  fat_g numeric(7, 2),
  fibre_g numeric(7, 2),
  estimated_cost_aud numeric(8, 2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index meal_plan_entries_plan_date_idx on public.meal_plan_entries (meal_plan_id, plan_date, slot);
create index meal_plan_entries_user_date_idx on public.meal_plan_entries (user_id, plan_date);
select private.add_standard_triggers('meal_plan_entries');
select private.apply_owner_rls('meal_plan_entries');

-- Planned meals stay separate from what was eaten; a diary entry links back
-- to the plan entry it was logged from (§9).
alter table public.food_diary_entries
  add column meal_plan_entry_id uuid references public.meal_plan_entries (id) on delete set null;

-- Shopping lists (§11) -------------------------------------------------------

create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  meal_plan_id uuid references public.meal_plans (id) on delete set null,
  supermarket_id uuid references public.supermarkets (id) on delete set null,
  date_from date,
  date_to date,
  status text not null default 'active' check (status in ('active', 'completed', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index shopping_lists_user_idx on public.shopping_lists (user_id, status);
select private.add_standard_triggers('shopping_lists');
select private.apply_owner_rls('shopping_lists');

create table public.shopping_list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shopping_list_id uuid not null references public.shopping_lists (id) on delete cascade,
  food_id uuid references public.foods (id) on delete set null,
  grocery_product_id uuid references public.grocery_products (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  category text not null default 'other' check (category in (
    'meat_poultry', 'seafood', 'dairy', 'fruit_veg', 'grains_carbs', 'frozen',
    'pantry', 'supplements', 'other')),
  quantity numeric(10, 2) check (quantity >= 0),
  unit text,
  packs_needed smallint check (packs_needed >= 0),
  -- Cost of the amount the recipes use vs cost of whole packs bought (§11).
  consumed_cost_aud numeric(9, 2) check (consumed_cost_aud >= 0),
  purchase_cost_aud numeric(9, 2) check (purchase_cost_aud >= 0),
  is_purchased boolean not null default false,
  already_owned boolean not null default false,
  is_custom boolean not null default false,
  sort_order smallint not null default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index shopping_list_items_list_idx on public.shopping_list_items (shopping_list_id, category);
select private.add_standard_triggers('shopping_list_items');
select private.apply_owner_rls('shopping_list_items');
