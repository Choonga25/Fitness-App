-- Cardio, steps, body measurements, progress photos, medication diary,
-- calendar, reports and imports.
-- Spec: §16-§22, §24, §26, §29.

-- Imports (§18, §29). Every imported record is remembered by a hash so the
-- same file can be imported again without creating duplicates.
create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source text not null check (source in ('apple_health', 'csv', 'json_backup')),
  file_name text,
  file_sha256 text check (file_sha256 ~ '^[0-9a-f]{64}$'),
  status text not null default 'previewed' check (status in ('previewed', 'imported', 'failed', 'rolled_back')),
  summary jsonb not null default '{}'::jsonb,
  imported_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index import_batches_user_idx on public.import_batches (user_id, created_at desc);
select private.add_standard_triggers('import_batches');
select private.apply_owner_rls('import_batches');

create table public.import_records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  import_batch_id uuid not null references public.import_batches (id) on delete cascade,
  record_type text not null,
  external_hash text not null check (external_hash ~ '^[0-9a-f]{64}$'),
  target_table text not null,
  target_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, record_type, external_hash)
);
create index import_records_batch_idx on public.import_records (import_batch_id);
select private.add_standard_triggers('import_records');
select private.apply_owner_rls('import_records');

alter table public.workout_sessions
  add constraint workout_sessions_import_batch_fk
  foreign key (import_batch_id) references public.import_batches (id) on delete set null;

-- Cardio (§16) --------------------------------------------------------------

create table public.cardio_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  session_date date not null,
  started_at timestamptz,
  activity_type text not null check (activity_type in (
    'incline_walk', 'running', 'outdoor_walk', 'cycling', 'stair_climber', 'rowing',
    'swimming', 'elliptical', 'custom')),
  custom_activity_name text,
  duration_seconds integer not null check (duration_seconds between 1 and 86400),
  distance_m numeric(9, 2) check (distance_m >= 0),
  avg_speed_kmh numeric(5, 2) check (avg_speed_kmh between 0 and 100),
  incline_percent numeric(4, 1) check (incline_percent between -10 and 40),
  resistance_level numeric(4, 1) check (resistance_level >= 0),
  avg_heart_rate smallint check (avg_heart_rate between 20 and 250),
  max_heart_rate smallint check (max_heart_rate between 20 and 250),
  calories_kcal numeric(7, 1) check (calories_kcal >= 0),
  calories_source text not null default 'none' check (calories_source in ('measured', 'estimated', 'none')),
  intensity text check (intensity in ('low', 'moderate', 'high')),
  notes text,
  source text not null default 'manual' check (source in ('manual', 'apple_health')),
  source_device text,
  import_batch_id uuid references public.import_batches (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (activity_type <> 'custom' or custom_activity_name is not null),
  check (calories_kcal is null or calories_source <> 'none')
);
create index cardio_sessions_user_date_idx on public.cardio_sessions (user_id, session_date);
select private.add_standard_triggers('cardio_sessions');
select private.apply_owner_rls('cardio_sessions');

-- Steps (§17). One row per day per source and device, so counts from the
-- iPhone, the Watch and manual entry are never added together (§17, §18).
create table public.daily_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  step_date date not null,
  steps integer not null check (steps between 0 and 200000),
  source text not null default 'manual' check (source in ('manual', 'apple_health')),
  source_device text not null default '',
  is_preferred boolean not null default true,
  import_batch_id uuid references public.import_batches (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (user_id, step_date, source, source_device)
);
create index daily_steps_user_date_idx on public.daily_steps (user_id, step_date);
select private.add_standard_triggers('daily_steps');
select private.apply_owner_rls('daily_steps');

-- Body measurements (§19). Missing measurements stay missing (no rows), and
-- estimates are flagged.
create table public.body_measurements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_on date not null,
  measured_at timestamptz,
  measurement_type text not null check (measurement_type in (
    'body_weight', 'body_fat_percent', 'waist', 'chest', 'shoulders', 'upper_arm',
    'forearm', 'hips', 'thigh', 'calf', 'neck')),
  side text not null default 'none' check (side in ('left', 'right', 'none')),
  value numeric(7, 2) not null check (value > 0),
  unit text not null check (unit in ('kg', 'percent', 'cm')),
  is_estimate boolean not null default false,
  method text,
  source text not null default 'manual' check (source in ('manual', 'apple_health')),
  import_batch_id uuid references public.import_batches (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (
    (measurement_type = 'body_weight' and unit = 'kg') or
    (measurement_type = 'body_fat_percent' and unit = 'percent' and value <= 75) or
    (measurement_type not in ('body_weight', 'body_fat_percent') and unit = 'cm')
  )
);
create index body_measurements_user_type_date_idx
  on public.body_measurements (user_id, measurement_type, measured_on);
select private.add_standard_triggers('body_measurements');
select private.apply_owner_rls('body_measurements');

-- Progress photos (§20). The file lives in the private "progress-photos"
-- bucket under <user_id>/...; this row holds its metadata.
create table public.progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  storage_path text not null unique,
  category text not null check (category in ('front', 'side', 'back', 'custom')),
  custom_category text,
  taken_on date not null,
  notes text,
  body_weight_kg numeric(6, 2) check (body_weight_kg > 0),
  body_fat_percent numeric(4, 1) check (body_fat_percent between 0 and 75),
  width_px integer check (width_px > 0),
  height_px integer check (height_px > 0),
  size_bytes integer check (size_bytes > 0),
  mime_type text check (mime_type in ('image/jpeg', 'image/webp', 'image/png')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (storage_path like user_id::text || '/%')
);
create index progress_photos_user_date_idx on public.progress_photos (user_id, taken_on);
select private.add_standard_triggers('progress_photos');
select private.apply_owner_rls('progress_photos');

-- Medication diary (§21). Record keeping only: the app stores what the user
-- enters from their clinician's schedule and never suggests doses.
create table public.medication_schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  medication_name text not null check (char_length(medication_name) between 1 and 120),
  concentration_mg_per_ml numeric(8, 2) check (concentration_mg_per_ml > 0),
  planned_dose_mg numeric(8, 2) check (planned_dose_mg >= 0),
  planned_volume_ml numeric(6, 3) check (planned_volume_ml >= 0),
  interval_days smallint check (interval_days between 1 and 365),
  weekdays smallint[] check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  time_of_day time,
  start_date date not null,
  end_date date,
  reminder_enabled boolean not null default false,
  reminder_minutes_before smallint check (reminder_minutes_before between 0 and 10080),
  is_active boolean not null default true,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (end_date is null or end_date >= start_date),
  check (interval_days is not null or weekdays is not null)
);
select private.add_standard_triggers('medication_schedules');
select private.apply_owner_rls('medication_schedules');

create table public.medication_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  schedule_id uuid references public.medication_schedules (id) on delete set null,
  medication_name text not null check (char_length(medication_name) between 1 and 120),
  status text not null default 'scheduled'
    check (status in ('scheduled', 'completed', 'missed', 'skipped', 'rescheduled')),
  scheduled_at timestamptz,
  actual_at timestamptz,
  rescheduled_to timestamptz,
  dose_mg numeric(8, 2) check (dose_mg >= 0),
  volume_ml numeric(6, 3) check (volume_ml >= 0),
  concentration_mg_per_ml numeric(8, 2) check (concentration_mg_per_ml > 0),
  injection_site text check (char_length(injection_site) <= 80),
  needs_review boolean not null default false,
  review_reason text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (status <> 'completed' or actual_at is not null),
  check (status <> 'rescheduled' or rescheduled_to is not null),
  check (scheduled_at is not null or actual_at is not null)
);
create index medication_entries_user_scheduled_idx on public.medication_entries (user_id, scheduled_at);
create index medication_entries_user_completed_idx
  on public.medication_entries (user_id, actual_at) where status = 'completed';
select private.add_standard_triggers('medication_entries');
select private.apply_owner_rls('medication_entries');

-- Calendar (§22). Workouts, meals, cardio and so on are read from their own
-- tables; this table holds only events that have no other home, such as photo
-- check-ins and custom events.
create table public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_date date not null,
  starts_at timestamptz,
  ends_at timestamptz,
  all_day boolean not null default true,
  category text not null check (category in (
    'workout', 'rest_day', 'meal', 'cardio', 'measurement', 'photo_checkin', 'medication', 'custom')),
  title text not null check (char_length(title) between 1 and 160),
  notes text,
  is_sensitive boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at is null or starts_at is null or ends_at >= starts_at)
);
create index calendar_events_user_date_idx on public.calendar_events (user_id, event_date);
select private.add_standard_triggers('calendar_events');
select private.apply_owner_rls('calendar_events');

-- Coach reports (§24). Medication and photos are excluded unless explicitly
-- selected.
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  period_type text not null check (period_type in ('weekly', 'fortnightly', 'monthly', 'custom')),
  period_start date not null,
  period_end date not null,
  sections text[] not null default '{}',
  include_medication boolean not null default false,
  include_photos boolean not null default false,
  photo_ids uuid[] not null default '{}',
  notes text,
  file_path text,
  generated_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (period_end >= period_start)
);
create index reports_user_idx on public.reports (user_id, period_start desc);
select private.add_standard_triggers('reports');
select private.apply_owner_rls('reports');
