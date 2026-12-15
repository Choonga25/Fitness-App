-- Foundation: helpers, profiles, preferences, notifications.
-- Spec: PROJECT_SPEC.md §4 (regional defaults), §26 (database), §27 (security).
--
-- Conventions used by every migration:
--   * uuid primary keys (client-generated where rows can be created offline, §28)
--   * user_id references auth.users and cascades on account deletion (§27)
--   * created_at / updated_at timestamps, deleted_at for soft deletes that sync (§28)
--   * row-level security on every table (§27)

create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;

-- Keeps updated_at current on every UPDATE.
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Adds the standard updated_at trigger to a table.
create or replace function private.add_standard_triggers(p_table text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger set_updated_at before update on public.%I
       for each row execute function private.set_updated_at()', p_table);
end;
$$;

-- Owner-only RLS: the signed-in user can see and change only their own rows.
create or replace function private.apply_owner_rls(p_table text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('alter table public.%I force row level security', p_table);
  execute format(
    'create policy "owner can select" on public.%I for select to authenticated
       using (user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can insert" on public.%I for insert to authenticated
       with check (user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can update" on public.%I for update to authenticated
       using (user_id = (select auth.uid()))
       with check (user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can delete" on public.%I for delete to authenticated
       using (user_id = (select auth.uid()))', p_table);
  execute format('revoke all on public.%I from anon', p_table);
end;
$$;

-- Shared reference RLS: rows with user_id null are built-in reference data
-- (starter recipes, exercises, supermarkets, cached food data) that any
-- signed-in user can read; rows with a user_id are that user's own custom rows.
-- Built-in rows can only be changed by migrations or the service role.
create or replace function private.apply_shared_rls(p_table text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('alter table public.%I enable row level security', p_table);
  execute format('alter table public.%I force row level security', p_table);
  execute format(
    'create policy "read built-in or own rows" on public.%I for select to authenticated
       using (user_id is null or user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can insert" on public.%I for insert to authenticated
       with check (user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can update" on public.%I for update to authenticated
       using (user_id = (select auth.uid()))
       with check (user_id = (select auth.uid()))', p_table);
  execute format(
    'create policy "owner can delete" on public.%I for delete to authenticated
       using (user_id = (select auth.uid()))', p_table);
  execute format('revoke all on public.%I from anon', p_table);
end;
$$;

-- Profile -------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  date_of_birth date check (date_of_birth > date '1900-01-01'),
  -- Sex used only for BMR equations (§8).
  sex_for_calculation text check (sex_for_calculation in ('male', 'female')),
  height_cm numeric(5, 1) check (height_cm between 50 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.add_standard_triggers('profiles');
select private.apply_owner_rls('profiles');

-- Preferences (§3 appearance, §4 regional, §6 dashboard, §16 exercise calories)

create table public.user_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  locale text not null default 'en-AU',
  timezone text not null default 'Australia/Sydney',
  currency text not null default 'AUD' check (currency ~ '^[A-Z]{3}$'),
  date_format text not null default 'DD/MM/YYYY'
    check (date_format in ('DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD')),
  week_starts_on smallint not null default 1 check (week_starts_on between 0 and 6),
  weight_unit text not null default 'kg' check (weight_unit in ('kg', 'lb')),
  length_unit text not null default 'cm' check (length_unit in ('cm', 'in')),
  distance_unit text not null default 'km' check (distance_unit in ('km', 'mi')),
  volume_unit text not null default 'ml' check (volume_unit in ('ml', 'fl_oz')),
  energy_unit text not null default 'kcal' check (energy_unit in ('kcal', 'kj')),
  show_kilojoules boolean not null default false,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  privacy_mode boolean not null default false,
  hidden_categories text[] not null default '{}',
  dashboard_layout jsonb not null default '[]'::jsonb,
  deduct_exercise_calories boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.add_standard_triggers('user_preferences');
select private.apply_owner_rls('user_preferences');

create table public.notification_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  in_app_enabled boolean not null default true,
  web_push_enabled boolean not null default false,
  discreet_wording boolean not null default true,
  workout_reminders_enabled boolean not null default false,
  medication_reminders_enabled boolean not null default false,
  quiet_hours_start time,
  quiet_hours_end time,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
select private.add_standard_triggers('notification_preferences');
select private.apply_owner_rls('notification_preferences');

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);
select private.add_standard_triggers('push_subscriptions');
select private.apply_owner_rls('push_subscriptions');
