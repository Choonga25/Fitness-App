-- Cross-table ownership checks, private storage buckets and new-user setup.
-- Spec: §20 (private photos), §26 (constraints), §27 (security).

-- Ownership checks --------------------------------------------------------
-- Foreign keys are checked without RLS, so on their own they would let a row
-- point at another user's row if its id were known. This trigger closes that
-- gap.
--   'strict'    : the parent must belong to the same user as the child.
--   'shared_ok' : the parent may also be built-in reference data (user_id null).
create or replace function private.check_parent_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent_table text := tg_argv[0];
  v_column text := tg_argv[1];
  v_mode text := tg_argv[2];
  v_parent_id uuid;
  v_parent_owner uuid;
  v_found boolean;
begin
  v_parent_id := (to_jsonb(new) ->> v_column)::uuid;
  if v_parent_id is null then
    return new;
  end if;

  execute format('select true, user_id from public.%I where id = $1', v_parent_table)
    into v_found, v_parent_owner
    using v_parent_id;

  if v_found is null then
    return new; -- the foreign key reports a missing parent
  end if;

  if v_parent_owner is not distinct from new.user_id then
    return new;
  end if;

  if v_mode = 'shared_ok' and v_parent_owner is null then
    return new;
  end if;

  raise exception '% references a % row owned by another user', tg_table_name, v_parent_table
    using errcode = '42501';
end;
$$;

create or replace function private.add_parent_check(
  p_table text, p_column text, p_parent text, p_mode text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger %I before insert or update of %I on public.%I
       for each row execute function private.check_parent_owner(%L, %L, %L)',
    'owner_check_' || p_column, p_column, p_table, p_parent, p_column, p_mode);
end;
$$;

-- Child rows that must belong to the same owner as their parent.
select private.add_parent_check('goals', 'supersedes_id', 'goals', 'strict');
select private.add_parent_check('saved_meal_items', 'saved_meal_id', 'saved_meals', 'strict');
select private.add_parent_check('food_diary_entries', 'meal_category_id', 'meal_categories', 'strict');
select private.add_parent_check('food_diary_entries', 'saved_meal_id', 'saved_meals', 'strict');
select private.add_parent_check('food_diary_entries', 'meal_plan_entry_id', 'meal_plan_entries', 'strict');
select private.add_parent_check('recipe_ingredients', 'recipe_id', 'recipes', 'strict');
select private.add_parent_check('exercise_muscles', 'exercise_id', 'exercises', 'strict');
select private.add_parent_check('meal_plans', 'duplicated_from_id', 'meal_plans', 'strict');
select private.add_parent_check('meal_plan_entries', 'meal_plan_id', 'meal_plans', 'strict');
select private.add_parent_check('shopping_lists', 'meal_plan_id', 'meal_plans', 'strict');
select private.add_parent_check('shopping_list_items', 'shopping_list_id', 'shopping_lists', 'strict');
select private.add_parent_check('workout_templates', 'programme_id', 'training_programmes', 'strict');
select private.add_parent_check('workout_template_exercises', 'template_id', 'workout_templates', 'strict');
select private.add_parent_check('workout_template_sets', 'template_exercise_id', 'workout_template_exercises', 'strict');
select private.add_parent_check('programme_schedule', 'programme_id', 'training_programmes', 'strict');
select private.add_parent_check('programme_schedule', 'workout_template_id', 'workout_templates', 'strict');
select private.add_parent_check('scheduled_workouts', 'programme_id', 'training_programmes', 'strict');
select private.add_parent_check('scheduled_workouts', 'workout_template_id', 'workout_templates', 'strict');
select private.add_parent_check('workout_sessions', 'programme_id', 'training_programmes', 'strict');
select private.add_parent_check('workout_sessions', 'workout_template_id', 'workout_templates', 'strict');
select private.add_parent_check('workout_sessions', 'scheduled_workout_id', 'scheduled_workouts', 'strict');
select private.add_parent_check('workout_sessions', 'import_batch_id', 'import_batches', 'strict');
select private.add_parent_check('workout_exercises', 'workout_session_id', 'workout_sessions', 'strict');
select private.add_parent_check('workout_sets', 'workout_exercise_id', 'workout_exercises', 'strict');
select private.add_parent_check('personal_records', 'workout_set_id', 'workout_sets', 'strict');
select private.add_parent_check('import_records', 'import_batch_id', 'import_batches', 'strict');
select private.add_parent_check('cardio_sessions', 'import_batch_id', 'import_batches', 'strict');
select private.add_parent_check('daily_steps', 'import_batch_id', 'import_batches', 'strict');
select private.add_parent_check('body_measurements', 'import_batch_id', 'import_batches', 'strict');
select private.add_parent_check('medication_entries', 'schedule_id', 'medication_schedules', 'strict');

-- References that may point at built-in reference data or the user's own rows.
select private.add_parent_check('food_portions', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('food_favourites', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('saved_meal_items', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('food_diary_entries', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('food_diary_entries', 'recipe_id', 'recipes', 'shared_ok');
select private.add_parent_check('recipe_ingredients', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('recipe_favourites', 'recipe_id', 'recipes', 'shared_ok');
select private.add_parent_check('meal_plan_entries', 'recipe_id', 'recipes', 'shared_ok');
select private.add_parent_check('grocery_products', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('grocery_products', 'supermarket_id', 'supermarkets', 'shared_ok');
select private.add_parent_check('grocery_prices', 'grocery_product_id', 'grocery_products', 'shared_ok');
select private.add_parent_check('shopping_lists', 'supermarket_id', 'supermarkets', 'shared_ok');
select private.add_parent_check('shopping_list_items', 'food_id', 'foods', 'shared_ok');
select private.add_parent_check('shopping_list_items', 'grocery_product_id', 'grocery_products', 'shared_ok');
select private.add_parent_check('workout_template_exercises', 'exercise_id', 'exercises', 'shared_ok');
select private.add_parent_check('workout_exercises', 'exercise_id', 'exercises', 'shared_ok');
select private.add_parent_check('personal_records', 'exercise_id', 'exercises', 'shared_ok');

-- Private storage (§20, §24) ------------------------------------------------
-- Files are stored under <user_id>/<file>. Buckets are private: files are only
-- reachable through short-lived signed URLs for the owner.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('progress-photos', 'progress-photos', false, 10485760,
   array['image/jpeg', 'image/webp', 'image/png']),
  ('reports', 'reports', false, 20971520,
   array['application/pdf', 'text/csv', 'application/json', 'application/zip'])
on conflict (id) do nothing;

create policy "owner can read own private files" on storage.objects
  for select to authenticated
  using (bucket_id in ('progress-photos', 'reports')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "owner can upload own private files" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('progress-photos', 'reports')
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "owner can update own private files" on storage.objects
  for update to authenticated
  using (bucket_id in ('progress-photos', 'reports')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('progress-photos', 'reports')
              and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "owner can delete own private files" on storage.objects
  for delete to authenticated
  using (bucket_id in ('progress-photos', 'reports')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

-- New user setup -------------------------------------------------------------
-- Creates the profile, default preferences (Australian defaults, §4) and the
-- standard meal categories (§7) when the owner's account is created.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id) values (new.id);
  insert into public.user_preferences (user_id) values (new.id);
  insert into public.notification_preferences (user_id) values (new.id);
  insert into public.meal_plan_preferences (user_id) values (new.id);
  insert into public.meal_categories (user_id, name, sort_order, is_default)
  values
    (new.id, 'Breakfast', 1, true),
    (new.id, 'Lunch', 2, true),
    (new.id, 'Dinner', 3, true),
    (new.id, 'Snacks', 4, true);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Defence in depth: signed-out visitors get no table access at all, now or
-- for tables added later.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon;
