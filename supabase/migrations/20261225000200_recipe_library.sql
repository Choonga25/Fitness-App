-- Recipe library (PROJECT_SPEC.md §10, Phase 5 step 1).
-- Ingredient foods from the Australian Food Composition Database (FSANZ) get
-- their own source, plus what recipes and shopping lists need: allergens,
-- whether the food contains meat, a shopping category and a count unit.

alter table public.foods drop constraint foods_source_check;
alter table public.foods add constraint foods_source_check check (source in (
  'open_food_facts', 'usda', 'custom', 'nutrition_label', 'recipe', 'seed', 'afcd'));

alter table public.foods
  add column allergens text[] not null default '{}',
  add column contains_meat boolean not null default false,
  add column shopping_category text check (shopping_category in (
    'meat_poultry', 'seafood', 'dairy', 'fruit_veg', 'grains_carbs', 'frozen', 'pantry', 'supplements', 'other')),
  add column each_g numeric(8, 2) check (each_g > 0),
  add column each_label text check (char_length(each_label) between 1 and 40);

-- Recipes keep the allergens of their ingredients and the totals that the
-- library filters on, recalculated whenever the ingredients change.
alter table public.recipes
  add column allergens text[] not null default '{}',
  add column is_vegetarian boolean not null default false,
  add column sugar_g_per_serving numeric(7, 2),
  add column sodium_mg_per_serving numeric(9, 2),
  add column nutrition_incomplete boolean not null default false,
  add column based_on_id uuid references public.recipes (id) on delete set null;

select private.add_parent_check('recipes', 'based_on_id', 'recipes', 'shared_ok');

create index foods_afcd_idx on public.foods (source_ref) where source = 'afcd';
