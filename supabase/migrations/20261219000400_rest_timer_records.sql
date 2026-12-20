-- Rest timer, quick weight steps and personal records (PROJECT_SPEC.md §14).

-- How much the quick weight buttons add or take off (owner: adjustable, default 2.5 kg).
alter table public.user_preferences
  add column weight_step_kg numeric(5, 2) not null default 2.5 check (weight_step_kg between 0.25 and 25);

-- One record of each type per set, so saving records again doesn't add copies.
create unique index personal_records_set_type_uidx on public.personal_records (workout_set_id, record_type);

-- Same as in 20261219000300, and also keeps the rest timer settings in template_snapshot.
create or replace function public.save_workout_session(
  p_draft jsonb,
  p_status text default 'in_progress',
  p_ended_at timestamptz default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (p_draft ->> 'id')::uuid;
  v_saved uuid;
  v_started timestamptz := (p_draft ->> 'started_at')::timestamptz;
  v_date date := (p_draft ->> 'session_date')::date;
  v_template uuid := (p_draft ->> 'workout_template_id')::uuid;
  v_programme uuid := (p_draft ->> 'programme_id')::uuid;
  v_exercise jsonb;
  v_exercise_no bigint;
  v_set jsonb;
  v_set_no bigint;
  v_exercise_ids uuid[] := '{}';
  v_set_ids uuid[] := '{}';
  v_scheduled uuid;
  -- Rest timer settings travel with the workout so it resumes the same on any device.
  v_snapshot jsonb := jsonb_build_object(
    'rest_timer', p_draft -> 'rest_timer',
    'rest_until', p_draft -> 'rest_until',
    'rest_total', p_draft -> 'rest_total',
    'exercise_rest', (
      select coalesce(jsonb_object_agg(e ->> 'id', e -> 'rest_seconds'), '{}'::jsonb)
        from jsonb_array_elements(coalesce(p_draft -> 'exercises', '[]')) e));
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_status not in ('in_progress', 'completed') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  if p_status = 'completed' and p_ended_at is null then
    raise exception 'A finished workout needs an end time' using errcode = '22023';
  end if;

  insert into public.workout_sessions as s (
    id, session_date, name, programme_id, workout_template_id, template_snapshot,
    status, started_at, ended_at, duration_seconds, notes)
  values (
    v_id, v_date, p_draft ->> 'name', v_programme, v_template, v_snapshot,
    p_status, v_started, p_ended_at,
    case when p_ended_at is null then null else greatest(0, extract(epoch from p_ended_at - v_started))::integer end,
    nullif(p_draft ->> 'notes', ''))
  on conflict (id) do update set
    session_date = excluded.session_date,
    name = excluded.name,
    status = excluded.status,
    started_at = excluded.started_at,
    ended_at = excluded.ended_at,
    duration_seconds = excluded.duration_seconds,
    notes = excluded.notes,
    template_snapshot = excluded.template_snapshot,
    deleted_at = null
  where s.user_id = auth.uid()
  returning id into v_saved;
  if v_saved is null then
    raise exception 'Workout not found' using errcode = '42501';
  end if;

  for v_exercise, v_exercise_no in
    select value, ordinality from jsonb_array_elements(coalesce(p_draft -> 'exercises', '[]')) with ordinality
  loop
    v_exercise_ids := v_exercise_ids || (v_exercise ->> 'id')::uuid;
    insert into public.workout_exercises as e (
      id, workout_session_id, exercise_id, exercise_name, tracking_type, sort_order, superset_group, notes)
    values (
      (v_exercise ->> 'id')::uuid, v_id, (v_exercise ->> 'exercise_id')::uuid, v_exercise ->> 'exercise_name',
      v_exercise ->> 'tracking_type', v_exercise_no - 1, (v_exercise ->> 'superset_group')::smallint,
      nullif(v_exercise ->> 'notes', ''))
    on conflict (id) do update set
      sort_order = excluded.sort_order,
      superset_group = excluded.superset_group,
      notes = excluded.notes,
      deleted_at = null
    where e.user_id = auth.uid() and e.workout_session_id = v_id;
    if not found then
      raise exception 'Exercise belongs to another workout' using errcode = '42501';
    end if;

    for v_set, v_set_no in
      select value, ordinality from jsonb_array_elements(coalesce(v_exercise -> 'sets', '[]')) with ordinality
    loop
      v_set_ids := v_set_ids || (v_set ->> 'id')::uuid;
      insert into public.workout_sets as ws (
        id, workout_exercise_id, set_number, set_type, reps, weight_kg, added_weight_kg, assistance_kg,
        duration_seconds, distance_m, rir, rpe, rest_seconds, is_completed, completed_at, notes)
      values (
        (v_set ->> 'id')::uuid, (v_exercise ->> 'id')::uuid, v_set_no,
        coalesce(v_set ->> 'set_type', 'working'),
        (v_set ->> 'reps')::smallint, (v_set ->> 'weight_kg')::numeric, (v_set ->> 'added_weight_kg')::numeric,
        (v_set ->> 'assistance_kg')::numeric, (v_set ->> 'duration_seconds')::integer,
        (v_set ->> 'distance_m')::numeric, (v_set ->> 'rir')::numeric, (v_set ->> 'rpe')::numeric,
        (v_set ->> 'rest_seconds')::smallint, coalesce((v_set ->> 'is_completed')::boolean, false),
        (v_set ->> 'completed_at')::timestamptz, nullif(v_set ->> 'notes', ''))
      on conflict (id) do update set
        workout_exercise_id = excluded.workout_exercise_id,
        set_number = excluded.set_number,
        set_type = excluded.set_type,
        reps = excluded.reps,
        weight_kg = excluded.weight_kg,
        added_weight_kg = excluded.added_weight_kg,
        assistance_kg = excluded.assistance_kg,
        duration_seconds = excluded.duration_seconds,
        distance_m = excluded.distance_m,
        rir = excluded.rir,
        rpe = excluded.rpe,
        rest_seconds = excluded.rest_seconds,
        is_completed = excluded.is_completed,
        completed_at = excluded.completed_at,
        notes = excluded.notes,
        deleted_at = null
      where ws.user_id = auth.uid();
      if not found then
        raise exception 'Set belongs to another workout' using errcode = '42501';
      end if;
    end loop;
  end loop;

  delete from public.workout_sets
   where workout_exercise_id in (select id from public.workout_exercises where workout_session_id = v_id)
     and id <> all (v_set_ids);
  delete from public.workout_exercises where workout_session_id = v_id and id <> all (v_exercise_ids);

  if p_status = 'completed' and v_template is not null then
    insert into public.scheduled_workouts as sw (user_id, scheduled_date, programme_id, workout_template_id, status)
    values (auth.uid(), v_date, v_programme, v_template, 'completed')
    on conflict (user_id, scheduled_date) do update set
      status = 'completed',
      is_rest_day = false,
      workout_template_id = excluded.workout_template_id,
      deleted_at = null
    returning id into v_scheduled;
    update public.workout_sessions set scheduled_workout_id = v_scheduled where id = v_id;
  end if;

  return v_id;
end;
$$;

