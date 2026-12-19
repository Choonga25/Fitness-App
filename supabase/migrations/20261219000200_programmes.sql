-- Programmes and the weekly planner (PROJECT_SPEC.md §12).

-- Rest timer settings (owner's Phase 3 answer: adjustable, with an N/A
-- option per programme or workout).
alter table public.training_programmes
  add column rest_timer_enabled boolean not null default true,
  add column default_rest_seconds smallint not null default 120 check (default_rest_seconds between 0 and 3600),
  add column warmup_rest_seconds smallint not null default 60 check (warmup_rest_seconds between 0 and 3600);

-- null = follow the programme; false = no rest timer for this workout.
alter table public.workout_templates add column rest_timer_enabled boolean;

-- One pattern entry per weekday, and one planned entry per date.
create unique index programme_schedule_weekday_uidx on public.programme_schedule (programme_id, weekday);
create unique index scheduled_workouts_date_uidx on public.scheduled_workouts (user_id, scheduled_date);

-- Saves a workout template with its exercises and target sets in one
-- transaction, replacing the previous exercises. Logged workouts keep their
-- own copies, so editing a template never changes history (§12).
-- p_exercises: [{exercise_id, superset_group, rest_seconds, notes,
--                sets: [{set_type, target_reps_min, target_reps_max,
--                        target_weight_kg, target_rir, target_duration_seconds}]}]
create or replace function public.save_workout_template(
  p_programme_id uuid,
  p_name text,
  p_notes text,
  p_rest_timer_enabled boolean,
  p_exercises jsonb,
  p_template_id uuid default null,
  p_sort_order smallint default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_template_id;
  v_exercise jsonb;
  v_exercise_no bigint;
  v_template_exercise_id uuid;
  v_set jsonb;
  v_set_no bigint;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  if v_id is null then
    insert into public.workout_templates (programme_id, name, notes, rest_timer_enabled, sort_order)
    values (
      p_programme_id, p_name, p_notes, p_rest_timer_enabled,
      coalesce(p_sort_order, (select coalesce(max(sort_order) + 1, 0) from public.workout_templates
                               where programme_id = p_programme_id and deleted_at is null))
    )
    returning id into v_id;
  else
    update public.workout_templates
       set name = p_name, notes = p_notes, rest_timer_enabled = p_rest_timer_enabled
     where id = v_id and user_id = auth.uid() and deleted_at is null;
    if not found then
      raise exception 'Workout not found' using errcode = '42501';
    end if;
    delete from public.workout_template_exercises where template_id = v_id;
  end if;

  for v_exercise, v_exercise_no in
    select value, ordinality from jsonb_array_elements(coalesce(p_exercises, '[]')) with ordinality
  loop
    insert into public.workout_template_exercises (template_id, exercise_id, sort_order, superset_group, rest_seconds, notes)
    values (
      v_id,
      (v_exercise ->> 'exercise_id')::uuid,
      v_exercise_no - 1,
      (v_exercise ->> 'superset_group')::smallint,
      (v_exercise ->> 'rest_seconds')::smallint,
      nullif(v_exercise ->> 'notes', '')
    )
    returning id into v_template_exercise_id;

    for v_set, v_set_no in
      select value, ordinality from jsonb_array_elements(coalesce(v_exercise -> 'sets', '[]')) with ordinality
    loop
      insert into public.workout_template_sets (
        template_exercise_id, set_number, set_type, target_reps_min, target_reps_max,
        target_weight_kg, target_rir, target_duration_seconds)
      values (
        v_template_exercise_id,
        v_set_no,
        coalesce(v_set ->> 'set_type', 'working'),
        (v_set ->> 'target_reps_min')::smallint,
        (v_set ->> 'target_reps_max')::smallint,
        (v_set ->> 'target_weight_kg')::numeric,
        (v_set ->> 'target_rir')::numeric,
        (v_set ->> 'target_duration_seconds')::integer
      );
    end loop;
  end loop;

  return v_id;
end;
$$;

-- Creates a programme with its workouts and weekly pattern in one go.
-- p_days: [{name, exercises: [... as save_workout_template ...]}]
-- p_week: seven entries, Monday first: an index into p_days, or null for rest.
create or replace function public.create_programme(
  p_name text,
  p_split_type text,
  p_days jsonb,
  p_week jsonb,
  p_activate boolean default false
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_programme_id uuid;
  v_template_ids uuid[] := '{}';
  v_day jsonb;
  v_day_no bigint;
  v_weekday int;
  v_entry jsonb;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if jsonb_array_length(coalesce(p_week, '[]')) <> 7 then
    raise exception 'A week needs seven days' using errcode = '22023';
  end if;

  insert into public.training_programmes (name, split_type) values (p_name, p_split_type)
  returning id into v_programme_id;

  for v_day, v_day_no in
    select value, ordinality from jsonb_array_elements(coalesce(p_days, '[]')) with ordinality
  loop
    v_template_ids := v_template_ids || public.save_workout_template(
      v_programme_id, v_day ->> 'name', null, null, v_day -> 'exercises', null, (v_day_no - 1)::smallint);
  end loop;

  for v_weekday in 1..7 loop
    v_entry := p_week -> (v_weekday - 1);
    if v_entry is null or jsonb_typeof(v_entry) = 'null' then
      insert into public.programme_schedule (programme_id, weekday, is_rest_day) values (v_programme_id, v_weekday, true);
    else
      insert into public.programme_schedule (programme_id, weekday, workout_template_id)
      values (v_programme_id, v_weekday, v_template_ids[(v_entry::text)::int + 1]);
    end if;
  end loop;

  if p_activate then
    perform public.activate_programme(v_programme_id);
  end if;
  return v_programme_id;
end;
$$;

-- Makes one programme the active one (§12 "active programme selection").
create or replace function public.activate_programme(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  update public.training_programmes set is_active = false
   where user_id = auth.uid() and is_active and id <> p_id;
  update public.training_programmes set is_active = true
   where id = p_id and user_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'Programme not found' using errcode = '42501';
  end if;
end;
$$;

-- Copies a workout template, or a whole programme as an alternative (§12).
create or replace function public.duplicate_workout_template(p_id uuid, p_programme_id uuid default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.workout_templates;
  v_new uuid;
  v_te public.workout_template_exercises;
  v_new_te uuid;
begin
  select * into v_source from public.workout_templates
   where id = p_id and user_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'Workout not found' using errcode = '42501';
  end if;

  insert into public.workout_templates (programme_id, name, notes, rest_timer_enabled, sort_order)
  values (
    coalesce(p_programme_id, v_source.programme_id),
    case when p_programme_id is null then left(v_source.name || ' (copy)', 120) else v_source.name end,
    v_source.notes, v_source.rest_timer_enabled,
    case when p_programme_id is null then v_source.sort_order + 1 else v_source.sort_order end
  )
  returning id into v_new;

  for v_te in select * from public.workout_template_exercises where template_id = p_id order by sort_order loop
    insert into public.workout_template_exercises (template_id, exercise_id, sort_order, superset_group, rest_seconds, notes)
    values (v_new, v_te.exercise_id, v_te.sort_order, v_te.superset_group, v_te.rest_seconds, v_te.notes)
    returning id into v_new_te;
    insert into public.workout_template_sets (
      template_exercise_id, set_number, set_type, target_reps_min, target_reps_max,
      target_weight_kg, target_rir, target_duration_seconds)
    select v_new_te, set_number, set_type, target_reps_min, target_reps_max,
           target_weight_kg, target_rir, target_duration_seconds
      from public.workout_template_sets where template_exercise_id = v_te.id;
  end loop;
  return v_new;
end;
$$;

create or replace function public.duplicate_programme(p_id uuid, p_name text)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_source public.training_programmes;
  v_new uuid;
  v_template record;
  v_map jsonb := '{}';
begin
  select * into v_source from public.training_programmes
   where id = p_id and user_id = auth.uid() and deleted_at is null;
  if not found then
    raise exception 'Programme not found' using errcode = '42501';
  end if;

  insert into public.training_programmes
    (name, split_type, notes, rest_timer_enabled, default_rest_seconds, warmup_rest_seconds)
  values (p_name, v_source.split_type, v_source.notes, v_source.rest_timer_enabled,
          v_source.default_rest_seconds, v_source.warmup_rest_seconds)
  returning id into v_new;

  for v_template in
    select id from public.workout_templates where programme_id = p_id and deleted_at is null order by sort_order
  loop
    v_map := v_map || jsonb_build_object(v_template.id::text, public.duplicate_workout_template(v_template.id, v_new));
  end loop;

  insert into public.programme_schedule (programme_id, weekday, workout_template_id, is_rest_day, sort_order)
  select v_new, weekday, (v_map ->> workout_template_id::text)::uuid, is_rest_day, sort_order
    from public.programme_schedule where programme_id = p_id;
  return v_new;
end;
$$;

revoke all on function public.save_workout_template(uuid, text, text, boolean, jsonb, uuid, smallint) from public, anon;
revoke all on function public.create_programme(text, text, jsonb, jsonb, boolean) from public, anon;
revoke all on function public.activate_programme(uuid) from public, anon;
revoke all on function public.duplicate_workout_template(uuid, uuid) from public, anon;
revoke all on function public.duplicate_programme(uuid, text) from public, anon;
grant execute on function public.save_workout_template(uuid, text, text, boolean, jsonb, uuid, smallint) to authenticated;
grant execute on function public.create_programme(text, text, jsonb, jsonb, boolean) to authenticated;
grant execute on function public.activate_programme(uuid) to authenticated;
grant execute on function public.duplicate_workout_template(uuid, uuid) to authenticated;
grant execute on function public.duplicate_programme(uuid, text) to authenticated;
