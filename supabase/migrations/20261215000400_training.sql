-- Exercise library, programmes, workout logging and personal records.
-- Spec: §12 (training planner), §13 (exercise library), §14 (logging), §15 (progression), §26.

-- Reference list of muscle groups used for diagrams and set counts (§13).
create table public.muscle_groups (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9_]+$'),
  name text not null,
  body_region text not null check (body_region in ('upper', 'lower', 'core')),
  -- Ids of the shapes in the original SVG body diagram that represent this group.
  diagram_region_ids text[] not null default '{}',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);
alter table public.muscle_groups enable row level security;
alter table public.muscle_groups force row level security;
create policy "signed-in users can read" on public.muscle_groups
  for select to authenticated using (true);
revoke all on public.muscle_groups from anon;

-- Exercises (§13). user_id null = built-in, user_id set = custom exercise.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  aliases text[] not null default '{}',
  equipment text not null check (equipment in (
    'barbell', 'dumbbell', 'cable', 'machine', 'smith_machine', 'bodyweight',
    'resistance_band', 'kettlebell', 'other')),
  -- How sets are recorded and compared (§14, §15).
  tracking_type text not null check (tracking_type in (
    'weight_reps', 'bodyweight_reps', 'weighted_bodyweight', 'assisted_bodyweight',
    'duration', 'distance_duration')),
  is_unilateral boolean not null default false,
  instructions text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index exercises_owner_name_uidx
  on public.exercises (coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  where deleted_at is null;
create index exercises_name_trgm_idx on public.exercises using gin (name extensions.gin_trgm_ops);
select private.add_standard_triggers('exercises');
select private.apply_shared_rls('exercises');

create table public.exercise_muscles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  muscle_group_id uuid not null references public.muscle_groups (id) on delete restrict,
  role text not null check (role in ('primary', 'secondary')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (exercise_id, muscle_group_id)
);
create index exercise_muscles_muscle_idx on public.exercise_muscles (muscle_group_id);
select private.add_standard_triggers('exercise_muscles');
select private.apply_shared_rls('exercise_muscles');

-- Programmes and templates (§12) --------------------------------------------

create table public.training_programmes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  split_type text not null check (split_type in (
    'push_pull_legs', 'upper_lower', 'full_body', 'bro_split', 'custom')),
  is_active boolean not null default false,
  start_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
-- Only one active programme at a time.
create unique index training_programmes_one_active_uidx
  on public.training_programmes (user_id) where is_active and deleted_at is null;
select private.add_standard_triggers('training_programmes');
select private.apply_owner_rls('training_programmes');

create table public.workout_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  programme_id uuid references public.training_programmes (id) on delete set null,
  name text not null check (char_length(name) between 1 and 120),
  notes text,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_templates_programme_idx on public.workout_templates (programme_id);
select private.add_standard_triggers('workout_templates');
select private.apply_owner_rls('workout_templates');

create table public.workout_template_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_id uuid not null references public.workout_templates (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  sort_order smallint not null default 0,
  superset_group smallint,
  rest_seconds smallint check (rest_seconds between 0 and 3600),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workout_template_exercises_template_idx on public.workout_template_exercises (template_id, sort_order);
select private.add_standard_triggers('workout_template_exercises');
select private.apply_owner_rls('workout_template_exercises');

create table public.workout_template_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  template_exercise_id uuid not null references public.workout_template_exercises (id) on delete cascade,
  set_number smallint not null check (set_number between 1 and 50),
  set_type text not null default 'working' check (set_type in ('warmup', 'working', 'drop')),
  target_reps_min smallint check (target_reps_min between 0 and 1000),
  target_reps_max smallint check (target_reps_max between 0 and 1000),
  target_weight_kg numeric(6, 2) check (target_weight_kg >= 0),
  target_rir numeric(3, 1) check (target_rir between 0 and 10),
  target_duration_seconds integer check (target_duration_seconds >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (target_reps_max is null or target_reps_min is null or target_reps_max >= target_reps_min)
);
create index workout_template_sets_exercise_idx on public.workout_template_sets (template_exercise_id, set_number);
select private.add_standard_triggers('workout_template_sets');
select private.apply_owner_rls('workout_template_sets');

-- Weekly pattern of a programme: which template (or rest) on each weekday.
-- weekday follows ISO 8601: 1 = Monday ... 7 = Sunday (§4 Monday-start weeks).
create table public.programme_schedule (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  programme_id uuid not null references public.training_programmes (id) on delete cascade,
  weekday smallint not null check (weekday between 1 and 7),
  workout_template_id uuid references public.workout_templates (id) on delete set null,
  is_rest_day boolean not null default false,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_rest_day or workout_template_id is not null)
);
create index programme_schedule_programme_idx on public.programme_schedule (programme_id, weekday);
select private.add_standard_triggers('programme_schedule');
select private.apply_owner_rls('programme_schedule');

-- Dated workouts, including ones moved from their usual day (§12).
create table public.scheduled_workouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scheduled_date date not null,
  programme_id uuid references public.training_programmes (id) on delete set null,
  workout_template_id uuid references public.workout_templates (id) on delete set null,
  is_rest_day boolean not null default false,
  status text not null default 'planned' check (status in ('planned', 'completed', 'skipped', 'moved')),
  moved_from_date date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index scheduled_workouts_user_date_idx on public.scheduled_workouts (user_id, scheduled_date);
select private.add_standard_triggers('scheduled_workouts');
select private.apply_owner_rls('scheduled_workouts');

-- Logged workouts (§14). Names and tracking types are copied in, so editing a
-- programme or exercise never changes a completed workout (§12).
create table public.workout_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_date date not null,
  name text not null check (char_length(name) between 1 and 120),
  programme_id uuid references public.training_programmes (id) on delete set null,
  workout_template_id uuid references public.workout_templates (id) on delete set null,
  scheduled_workout_id uuid references public.scheduled_workouts (id) on delete set null,
  template_snapshot jsonb,
  status text not null default 'in_progress' check (status in ('in_progress', 'completed', 'abandoned')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer check (duration_seconds >= 0),
  notes text,
  source text not null default 'manual' check (source in ('manual', 'apple_health')),
  import_batch_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ended_at is null or ended_at >= started_at),
  check (status <> 'completed' or ended_at is not null)
);
create index workout_sessions_user_started_idx on public.workout_sessions (user_id, started_at desc);
create index workout_sessions_user_date_idx on public.workout_sessions (user_id, session_date);
select private.add_standard_triggers('workout_sessions');
select private.apply_owner_rls('workout_sessions');

create table public.workout_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_session_id uuid not null references public.workout_sessions (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete restrict,
  exercise_name text not null,
  tracking_type text not null check (tracking_type in (
    'weight_reps', 'bodyweight_reps', 'weighted_bodyweight', 'assisted_bodyweight',
    'duration', 'distance_duration')),
  sort_order smallint not null default 0,
  superset_group smallint,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_exercises_session_idx on public.workout_exercises (workout_session_id, sort_order);
create index workout_exercises_user_exercise_idx on public.workout_exercises (user_id, exercise_id);
select private.add_standard_triggers('workout_exercises');
select private.apply_owner_rls('workout_exercises');

create table public.workout_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_exercise_id uuid not null references public.workout_exercises (id) on delete cascade,
  set_number smallint not null check (set_number between 1 and 100),
  set_type text not null default 'working' check (set_type in ('warmup', 'working', 'drop')),
  reps smallint check (reps between 0 and 1000),
  weight_kg numeric(6, 2) check (weight_kg between 0 and 1000),
  added_weight_kg numeric(6, 2) check (added_weight_kg between 0 and 500),
  assistance_kg numeric(6, 2) check (assistance_kg between 0 and 500),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  distance_m numeric(9, 2) check (distance_m >= 0),
  rir numeric(3, 1) check (rir between 0 and 10),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  rest_seconds smallint check (rest_seconds between 0 and 3600),
  is_completed boolean not null default false,
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index workout_sets_exercise_idx on public.workout_sets (workout_exercise_id, set_number);
select private.add_standard_triggers('workout_sets');
select private.apply_owner_rls('workout_sets');

-- Personal records derived from completed working sets (§14, §15).
create table public.personal_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  workout_set_id uuid references public.workout_sets (id) on delete set null,
  record_type text not null check (record_type in (
    'max_weight', 'max_reps', 'best_e1rm', 'best_set_volume', 'best_session_volume',
    'longest_duration', 'least_assistance')),
  value numeric(10, 2) not null,
  reps smallint,
  weight_kg numeric(6, 2),
  achieved_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index personal_records_user_exercise_idx on public.personal_records (user_id, exercise_id, record_type, achieved_at desc);
select private.add_standard_triggers('personal_records');
select private.apply_owner_rls('personal_records');
