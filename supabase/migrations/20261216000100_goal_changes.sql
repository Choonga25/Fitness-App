-- Goals management (§25): changes never overwrite earlier goals.
--
-- At most one open (active or paused) goal of each type, except custom
-- milestones. Changing a goal marks the open one as superseded and starts a
-- new row that points back at it, in one transaction.

create unique index goals_one_open_per_type_uidx
  on public.goals (user_id, goal_type)
  where status in ('active', 'paused') and goal_type <> 'milestone' and deleted_at is null;

-- Completed goals record when they were completed; other states don't.
alter table public.goals
  add constraint goals_completed_at_matches_status
  check ((status = 'completed') = (completed_at is not null));

create or replace function public.start_goal(
  p_goal_type text,
  p_title text,
  p_start_date date,
  p_fitness_goal text default null,
  p_target_value numeric default null,
  p_unit text default null,
  p_target_date date default null,
  p_notes text default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  previous_id uuid;
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  if p_goal_type <> 'milestone' then
    update public.goals
       set status = 'superseded'
     where user_id = auth.uid()
       and goal_type = p_goal_type
       and status in ('active', 'paused')
       and deleted_at is null
    returning id into previous_id;
  end if;

  insert into public.goals
    (goal_type, fitness_goal, title, target_value, unit, start_date, target_date, notes, supersedes_id)
  values
    (p_goal_type, p_fitness_goal, p_title, p_target_value, p_unit, p_start_date, p_target_date, p_notes, previous_id)
  returning id into new_id;

  return new_id;
end;
$$;

revoke all on function public.start_goal(text, text, date, text, numeric, text, date, text) from public, anon;
grant execute on function public.start_goal(text, text, date, text, numeric, text, date, text) to authenticated;
