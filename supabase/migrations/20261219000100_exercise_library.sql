-- Exercise library (PROJECT_SPEC.md §13): built-in exercises and personal
-- versions of them.
--
-- The exercise list, muscles and equipment were written for GetJacked; no
-- exercise database was copied. Built-in rows have user_id null and are
-- read-only (private.apply_shared_rls).

-- Editing a built-in exercise saves the owner's own copy that points at the
-- original, so the library can show the copy in its place (§13 "editing of
-- exercise information") while the built-in row stays unchanged for history.
alter table public.exercises
  add column based_on_id uuid references public.exercises (id) on delete set null;
create unique index exercises_owner_based_on_uidx
  on public.exercises (user_id, based_on_id)
  where based_on_id is not null and deleted_at is null;
select private.add_parent_check('exercises', 'based_on_id', 'exercises', 'shared_ok');

-- A copy may only be based on a built-in exercise, never another copy.
create or replace function private.check_exercise_based_on()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.based_on_id is not null and exists (
    select 1 from public.exercises where id = new.based_on_id and user_id is not null
  ) then
    raise exception 'an exercise can only be based on a built-in exercise' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger exercises_based_on_builtin
  before insert or update of based_on_id on public.exercises
  for each row execute function private.check_exercise_based_on();

with data (name, equipment, tracking_type, is_unilateral, aliases, primary_muscles, secondary_muscles) as (
  values
  ('Barbell bench press', 'barbell', 'weight_reps', false, array['Bench press','Flat bench']::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Incline barbell bench press', 'barbell', 'weight_reps', false, array['Incline bench']::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Decline barbell bench press', 'barbell', 'weight_reps', false, array['Decline bench']::text[], array['chest']::text[], array['triceps']::text[]),
  ('Close-grip bench press', 'barbell', 'weight_reps', false, array['CGBP']::text[], array['triceps']::text[], array['chest','front_delts']::text[]),
  ('Dumbbell bench press', 'dumbbell', 'weight_reps', false, array['DB bench']::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Incline dumbbell press', 'dumbbell', 'weight_reps', false, array['Incline DB press']::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Decline dumbbell press', 'dumbbell', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['triceps']::text[]),
  ('Dumbbell fly', 'dumbbell', 'weight_reps', false, array['Dumbbell flye']::text[], array['chest']::text[], array['front_delts']::text[]),
  ('Incline dumbbell fly', 'dumbbell', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts']::text[]),
  ('Cable crossover', 'cable', 'weight_reps', false, array['Cable fly']::text[], array['chest']::text[], array['front_delts']::text[]),
  ('Low-to-high cable fly', 'cable', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts']::text[]),
  ('High-to-low cable fly', 'cable', 'weight_reps', false, '{}'::text[], array['chest']::text[], '{}'::text[]),
  ('Machine chest press', 'machine', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Incline machine press', 'machine', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Pec deck', 'machine', 'weight_reps', false, array['Machine fly']::text[], array['chest']::text[], '{}'::text[]),
  ('Smith machine bench press', 'smith_machine', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Smith machine incline press', 'smith_machine', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Band chest press', 'resistance_band', 'weight_reps', false, '{}'::text[], array['chest']::text[], array['triceps']::text[]),
  ('Push-up', 'bodyweight', 'bodyweight_reps', false, array['Press-up']::text[], array['chest']::text[], array['front_delts','triceps','abdominals']::text[]),
  ('Weighted push-up', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['chest']::text[], array['front_delts','triceps']::text[]),
  ('Chest dip', 'bodyweight', 'bodyweight_reps', false, array['Dip']::text[], array['chest']::text[], array['triceps','front_delts']::text[]),
  ('Weighted chest dip', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['chest']::text[], array['triceps','front_delts']::text[]),
  ('Assisted dip', 'machine', 'assisted_bodyweight', false, '{}'::text[], array['chest']::text[], array['triceps','front_delts']::text[]),
  ('Deadlift', 'barbell', 'weight_reps', false, array['Conventional deadlift']::text[], array['lower_back','glutes','hamstrings']::text[], array['upper_back','forearms','quadriceps']::text[]),
  ('Sumo deadlift', 'barbell', 'weight_reps', false, '{}'::text[], array['glutes','hamstrings','adductors']::text[], array['lower_back','quadriceps','forearms']::text[]),
  ('Rack pull', 'barbell', 'weight_reps', false, '{}'::text[], array['lower_back','upper_back']::text[], array['glutes','hamstrings','forearms']::text[]),
  ('Barbell row', 'barbell', 'weight_reps', false, array['Bent-over row']::text[], array['lats','upper_back']::text[], array['rear_delts','biceps','lower_back']::text[]),
  ('Pendlay row', 'barbell', 'weight_reps', false, '{}'::text[], array['upper_back','lats']::text[], array['rear_delts','biceps']::text[]),
  ('T-bar row', 'barbell', 'weight_reps', false, '{}'::text[], array['upper_back','lats']::text[], array['biceps','rear_delts']::text[]),
  ('One-arm dumbbell row', 'dumbbell', 'weight_reps', true, array['Single-arm dumbbell row']::text[], array['lats','upper_back']::text[], array['biceps','rear_delts']::text[]),
  ('Chest-supported dumbbell row', 'dumbbell', 'weight_reps', false, '{}'::text[], array['upper_back','lats']::text[], array['rear_delts','biceps']::text[]),
  ('Seated cable row', 'cable', 'weight_reps', false, array['Cable row']::text[], array['lats','upper_back']::text[], array['biceps','rear_delts']::text[]),
  ('Single-arm cable row', 'cable', 'weight_reps', true, '{}'::text[], array['lats']::text[], array['upper_back','biceps']::text[]),
  ('Lat pulldown', 'cable', 'weight_reps', false, '{}'::text[], array['lats']::text[], array['biceps','upper_back']::text[]),
  ('Close-grip lat pulldown', 'cable', 'weight_reps', false, '{}'::text[], array['lats']::text[], array['biceps']::text[]),
  ('Single-arm lat pulldown', 'cable', 'weight_reps', true, '{}'::text[], array['lats']::text[], array['biceps']::text[]),
  ('Straight-arm pulldown', 'cable', 'weight_reps', false, array['Straight-arm pushdown']::text[], array['lats']::text[], '{}'::text[]),
  ('Machine row', 'machine', 'weight_reps', false, '{}'::text[], array['upper_back','lats']::text[], array['biceps','rear_delts']::text[]),
  ('Machine pullover', 'machine', 'weight_reps', false, '{}'::text[], array['lats']::text[], array['chest']::text[]),
  ('Pull-up', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['lats']::text[], array['biceps','upper_back']::text[]),
  ('Weighted pull-up', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['lats']::text[], array['biceps','upper_back']::text[]),
  ('Assisted pull-up', 'machine', 'assisted_bodyweight', false, '{}'::text[], array['lats']::text[], array['biceps','upper_back']::text[]),
  ('Chin-up', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['lats','biceps']::text[], array['upper_back']::text[]),
  ('Weighted chin-up', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['lats','biceps']::text[], array['upper_back']::text[]),
  ('Assisted chin-up', 'machine', 'assisted_bodyweight', false, '{}'::text[], array['lats','biceps']::text[], array['upper_back']::text[]),
  ('Inverted row', 'bodyweight', 'bodyweight_reps', false, array['Bodyweight row']::text[], array['upper_back','lats']::text[], array['biceps','rear_delts']::text[]),
  ('Back extension', 'bodyweight', 'bodyweight_reps', false, array['Hyperextension']::text[], array['lower_back']::text[], array['glutes','hamstrings']::text[]),
  ('Weighted back extension', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['lower_back']::text[], array['glutes','hamstrings']::text[]),
  ('Good morning', 'barbell', 'weight_reps', false, '{}'::text[], array['hamstrings','lower_back']::text[], array['glutes']::text[]),
  ('Barbell shrug', 'barbell', 'weight_reps', false, '{}'::text[], array['upper_back']::text[], array['forearms']::text[]),
  ('Dumbbell shrug', 'dumbbell', 'weight_reps', false, '{}'::text[], array['upper_back']::text[], array['forearms']::text[]),
  ('Band pull-apart', 'resistance_band', 'weight_reps', false, '{}'::text[], array['rear_delts','upper_back']::text[], '{}'::text[]),
  ('Overhead press', 'barbell', 'weight_reps', false, array['OHP','Military press','Standing press']::text[], array['front_delts']::text[], array['side_delts','triceps','upper_back']::text[]),
  ('Seated dumbbell shoulder press', 'dumbbell', 'weight_reps', false, array['Dumbbell shoulder press']::text[], array['front_delts']::text[], array['side_delts','triceps']::text[]),
  ('Arnold press', 'dumbbell', 'weight_reps', false, '{}'::text[], array['front_delts']::text[], array['side_delts','triceps']::text[]),
  ('Machine shoulder press', 'machine', 'weight_reps', false, '{}'::text[], array['front_delts']::text[], array['side_delts','triceps']::text[]),
  ('Smith machine shoulder press', 'smith_machine', 'weight_reps', false, '{}'::text[], array['front_delts']::text[], array['side_delts','triceps']::text[]),
  ('Landmine press', 'barbell', 'weight_reps', true, '{}'::text[], array['front_delts']::text[], array['chest','triceps']::text[]),
  ('Pike push-up', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['front_delts']::text[], array['triceps']::text[]),
  ('Dumbbell lateral raise', 'dumbbell', 'weight_reps', false, array['Lateral raise','Side raise']::text[], array['side_delts']::text[], array['upper_back']::text[]),
  ('Cable lateral raise', 'cable', 'weight_reps', true, '{}'::text[], array['side_delts']::text[], '{}'::text[]),
  ('Machine lateral raise', 'machine', 'weight_reps', false, '{}'::text[], array['side_delts']::text[], '{}'::text[]),
  ('Band lateral raise', 'resistance_band', 'weight_reps', false, '{}'::text[], array['side_delts']::text[], '{}'::text[]),
  ('Upright row', 'barbell', 'weight_reps', false, '{}'::text[], array['side_delts']::text[], array['upper_back','biceps']::text[]),
  ('Dumbbell front raise', 'dumbbell', 'weight_reps', false, '{}'::text[], array['front_delts']::text[], '{}'::text[]),
  ('Plate front raise', 'other', 'weight_reps', false, '{}'::text[], array['front_delts']::text[], '{}'::text[]),
  ('Rear delt dumbbell fly', 'dumbbell', 'weight_reps', false, array['Reverse fly']::text[], array['rear_delts']::text[], array['upper_back']::text[]),
  ('Reverse pec deck', 'machine', 'weight_reps', false, array['Reverse machine fly']::text[], array['rear_delts']::text[], array['upper_back']::text[]),
  ('Face pull', 'cable', 'weight_reps', false, '{}'::text[], array['rear_delts']::text[], array['upper_back']::text[]),
  ('Barbell curl', 'barbell', 'weight_reps', false, '{}'::text[], array['biceps']::text[], array['forearms']::text[]),
  ('EZ-bar curl', 'barbell', 'weight_reps', false, '{}'::text[], array['biceps']::text[], array['forearms']::text[]),
  ('Dumbbell curl', 'dumbbell', 'weight_reps', false, array['Bicep curl']::text[], array['biceps']::text[], array['forearms']::text[]),
  ('Hammer curl', 'dumbbell', 'weight_reps', false, '{}'::text[], array['biceps','forearms']::text[], '{}'::text[]),
  ('Incline dumbbell curl', 'dumbbell', 'weight_reps', false, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('EZ-bar preacher curl', 'barbell', 'weight_reps', false, array['Preacher curl']::text[], array['biceps']::text[], '{}'::text[]),
  ('Dumbbell preacher curl', 'dumbbell', 'weight_reps', true, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Machine preacher curl', 'machine', 'weight_reps', false, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Concentration curl', 'dumbbell', 'weight_reps', true, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Spider curl', 'dumbbell', 'weight_reps', false, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Cable curl', 'cable', 'weight_reps', false, '{}'::text[], array['biceps']::text[], array['forearms']::text[]),
  ('Bayesian cable curl', 'cable', 'weight_reps', true, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Band curl', 'resistance_band', 'weight_reps', false, '{}'::text[], array['biceps']::text[], '{}'::text[]),
  ('Rope triceps pushdown', 'cable', 'weight_reps', false, array['Rope pushdown']::text[], array['triceps']::text[], '{}'::text[]),
  ('Bar triceps pushdown', 'cable', 'weight_reps', false, array['Triceps pushdown']::text[], array['triceps']::text[], '{}'::text[]),
  ('Overhead cable triceps extension', 'cable', 'weight_reps', false, '{}'::text[], array['triceps']::text[], '{}'::text[]),
  ('Skull crusher', 'barbell', 'weight_reps', false, array['Lying triceps extension']::text[], array['triceps']::text[], '{}'::text[]),
  ('Dumbbell overhead triceps extension', 'dumbbell', 'weight_reps', false, '{}'::text[], array['triceps']::text[], '{}'::text[]),
  ('Dumbbell kickback', 'dumbbell', 'weight_reps', true, array['Triceps kickback']::text[], array['triceps']::text[], '{}'::text[]),
  ('Machine triceps extension', 'machine', 'weight_reps', false, '{}'::text[], array['triceps']::text[], '{}'::text[]),
  ('JM press', 'barbell', 'weight_reps', false, '{}'::text[], array['triceps']::text[], array['chest']::text[]),
  ('Triceps dip', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['triceps']::text[], array['chest','front_delts']::text[]),
  ('Weighted triceps dip', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['triceps']::text[], array['chest','front_delts']::text[]),
  ('Bench dip', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['triceps']::text[], array['chest','front_delts']::text[]),
  ('Diamond push-up', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['triceps']::text[], array['chest']::text[]),
  ('Wrist curl', 'dumbbell', 'weight_reps', false, '{}'::text[], array['forearms']::text[], '{}'::text[]),
  ('Reverse wrist curl', 'dumbbell', 'weight_reps', false, '{}'::text[], array['forearms']::text[], '{}'::text[]),
  ('Reverse curl', 'barbell', 'weight_reps', false, '{}'::text[], array['forearms']::text[], array['biceps']::text[]),
  ('Farmer''s carry', 'dumbbell', 'duration', false, array['Farmer''s walk']::text[], array['forearms','upper_back']::text[], array['abdominals','glutes']::text[]),
  ('Dead hang', 'bodyweight', 'duration', false, '{}'::text[], array['forearms']::text[], array['lats']::text[]),
  ('Plate pinch', 'other', 'duration', false, '{}'::text[], array['forearms']::text[], '{}'::text[]),
  ('Back squat', 'barbell', 'weight_reps', false, array['Squat']::text[], array['quadriceps','glutes']::text[], array['adductors','lower_back']::text[]),
  ('Front squat', 'barbell', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes','abdominals','upper_back']::text[]),
  ('Hack squat', 'machine', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Pendulum squat', 'machine', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Belt squat', 'machine', 'weight_reps', false, '{}'::text[], array['quadriceps','glutes']::text[], array['adductors']::text[]),
  ('Smith machine squat', 'smith_machine', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Goblet squat', 'dumbbell', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes','adductors']::text[]),
  ('Leg press', 'machine', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], array['glutes','adductors']::text[]),
  ('Single-leg leg press', 'machine', 'weight_reps', true, '{}'::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Bulgarian split squat', 'dumbbell', 'weight_reps', true, array['Rear-foot-elevated split squat']::text[], array['quadriceps','glutes']::text[], array['adductors']::text[]),
  ('Walking lunge', 'dumbbell', 'weight_reps', false, '{}'::text[], array['quadriceps','glutes']::text[], array['adductors','hamstrings']::text[]),
  ('Reverse lunge', 'dumbbell', 'weight_reps', false, '{}'::text[], array['quadriceps','glutes']::text[], array['hamstrings']::text[]),
  ('Step-up', 'dumbbell', 'weight_reps', true, '{}'::text[], array['quadriceps','glutes']::text[], '{}'::text[]),
  ('Leg extension', 'machine', 'weight_reps', false, '{}'::text[], array['quadriceps']::text[], '{}'::text[]),
  ('Single-leg extension', 'machine', 'weight_reps', true, '{}'::text[], array['quadriceps']::text[], '{}'::text[]),
  ('Sissy squat', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['quadriceps']::text[], '{}'::text[]),
  ('Bodyweight squat', 'bodyweight', 'bodyweight_reps', false, array['Air squat']::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Wall sit', 'bodyweight', 'duration', false, '{}'::text[], array['quadriceps']::text[], array['glutes']::text[]),
  ('Romanian deadlift', 'barbell', 'weight_reps', false, array['RDL']::text[], array['hamstrings','glutes']::text[], array['lower_back','forearms']::text[]),
  ('Dumbbell Romanian deadlift', 'dumbbell', 'weight_reps', false, array['Dumbbell RDL']::text[], array['hamstrings','glutes']::text[], array['lower_back']::text[]),
  ('Single-leg Romanian deadlift', 'dumbbell', 'weight_reps', true, '{}'::text[], array['hamstrings','glutes']::text[], '{}'::text[]),
  ('Stiff-leg deadlift', 'barbell', 'weight_reps', false, '{}'::text[], array['hamstrings']::text[], array['glutes','lower_back']::text[]),
  ('Lying leg curl', 'machine', 'weight_reps', false, '{}'::text[], array['hamstrings']::text[], array['calves']::text[]),
  ('Seated leg curl', 'machine', 'weight_reps', false, '{}'::text[], array['hamstrings']::text[], '{}'::text[]),
  ('Standing leg curl', 'machine', 'weight_reps', true, '{}'::text[], array['hamstrings']::text[], '{}'::text[]),
  ('Nordic curl', 'bodyweight', 'bodyweight_reps', false, array['Nordic hamstring curl']::text[], array['hamstrings']::text[], '{}'::text[]),
  ('Glute-ham raise', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['hamstrings']::text[], array['glutes']::text[]),
  ('Cable pull-through', 'cable', 'weight_reps', false, '{}'::text[], array['glutes','hamstrings']::text[], '{}'::text[]),
  ('Barbell hip thrust', 'barbell', 'weight_reps', false, array['Hip thrust']::text[], array['glutes']::text[], array['hamstrings']::text[]),
  ('Machine hip thrust', 'machine', 'weight_reps', false, '{}'::text[], array['glutes']::text[], array['hamstrings']::text[]),
  ('Glute bridge', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['glutes']::text[], array['hamstrings']::text[]),
  ('Cable kickback', 'cable', 'weight_reps', true, array['Glute kickback']::text[], array['glutes']::text[], array['hamstrings']::text[]),
  ('Kettlebell swing', 'kettlebell', 'weight_reps', false, '{}'::text[], array['glutes','hamstrings']::text[], array['lower_back']::text[]),
  ('Hip abduction machine', 'machine', 'weight_reps', false, '{}'::text[], array['abductors']::text[], array['glutes']::text[]),
  ('Hip adduction machine', 'machine', 'weight_reps', false, '{}'::text[], array['adductors']::text[], '{}'::text[]),
  ('Band lateral walk', 'resistance_band', 'bodyweight_reps', false, '{}'::text[], array['abductors','glutes']::text[], '{}'::text[]),
  ('Standing calf raise', 'machine', 'weight_reps', false, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Seated calf raise', 'machine', 'weight_reps', false, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Leg press calf raise', 'machine', 'weight_reps', false, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Smith machine calf raise', 'smith_machine', 'weight_reps', false, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Single-leg dumbbell calf raise', 'dumbbell', 'weight_reps', true, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Bodyweight calf raise', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['calves']::text[], '{}'::text[]),
  ('Crunch', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Cable crunch', 'cable', 'weight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Machine crunch', 'machine', 'weight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Decline sit-up', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Weighted decline sit-up', 'bodyweight', 'weighted_bodyweight', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Hanging leg raise', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], array['obliques']::text[]),
  ('Hanging knee raise', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Lying leg raise', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Ab wheel rollout', 'other', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], array['lats']::text[]),
  ('Dead bug', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['abdominals']::text[], '{}'::text[]),
  ('Plank', 'bodyweight', 'duration', false, '{}'::text[], array['abdominals']::text[], array['obliques']::text[]),
  ('Side plank', 'bodyweight', 'duration', true, '{}'::text[], array['obliques']::text[], array['abdominals']::text[]),
  ('Russian twist', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['obliques']::text[], array['abdominals']::text[]),
  ('Cable woodchop', 'cable', 'weight_reps', true, '{}'::text[], array['obliques']::text[], array['abdominals']::text[]),
  ('Pallof press', 'cable', 'weight_reps', true, '{}'::text[], array['obliques']::text[], array['abdominals']::text[]),
  ('Plate neck curl', 'other', 'weight_reps', false, array['Neck flexion']::text[], array['neck']::text[], '{}'::text[]),
  ('Plate neck extension', 'other', 'weight_reps', false, '{}'::text[], array['neck']::text[], '{}'::text[]),
  ('Power clean', 'barbell', 'weight_reps', false, '{}'::text[], array['quadriceps','glutes','hamstrings']::text[], array['upper_back','calves']::text[]),
  ('Thruster', 'barbell', 'weight_reps', false, '{}'::text[], array['quadriceps','front_delts']::text[], array['glutes','triceps']::text[]),
  ('Burpee', 'bodyweight', 'bodyweight_reps', false, '{}'::text[], array['quadriceps','chest']::text[], array['front_delts','triceps','abdominals']::text[]),
  ('Sled push', 'other', 'distance_duration', false, '{}'::text[], array['quadriceps','glutes']::text[], array['calves']::text[]),
  ('Battle ropes', 'other', 'duration', false, '{}'::text[], array['front_delts']::text[], array['abdominals','forearms']::text[])
),
inserted as (
  insert into public.exercises (user_id, name, aliases, equipment, tracking_type, is_unilateral)
  select null, name, aliases, equipment, tracking_type, is_unilateral from data
  returning id, name
)
insert into public.exercise_muscles (user_id, exercise_id, muscle_group_id, role)
select null, i.id, mg.id, m.role
from inserted i
join data d on d.name = i.name
cross join lateral (
  select unnest(d.primary_muscles) as slug, 'primary' as role
  union all
  select unnest(d.secondary_muscles), 'secondary'
) m
join public.muscle_groups mg on mg.slug = m.slug;

-- Saves an exercise and its muscles in one transaction (§13). Runs with the
-- caller's rights, so RLS and the ownership checks apply.
--   p_id set          : update the caller's own exercise.
--   p_based_on_id set : save the caller's version of a built-in exercise
--                       (updates that version if it already exists).
--   neither           : a new custom exercise.
create or replace function public.save_exercise(
  p_name text,
  p_equipment text,
  p_tracking_type text,
  p_is_unilateral boolean,
  p_instructions text,
  p_primary uuid[],
  p_secondary uuid[],
  p_id uuid default null,
  p_based_on_id uuid default null
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := p_id;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if coalesce(array_length(p_primary, 1), 0) = 0 then
    raise exception 'At least one primary muscle is needed' using errcode = '23514';
  end if;

  if v_id is null and p_based_on_id is not null then
    select id into v_id from public.exercises
     where user_id = auth.uid() and based_on_id = p_based_on_id and deleted_at is null;
  end if;

  if v_id is null then
    insert into public.exercises (name, equipment, tracking_type, is_unilateral, instructions, based_on_id)
    values (p_name, p_equipment, p_tracking_type, p_is_unilateral, p_instructions, p_based_on_id)
    returning id into v_id;
  else
    update public.exercises
       set name = p_name, equipment = p_equipment, tracking_type = p_tracking_type,
           is_unilateral = p_is_unilateral, instructions = p_instructions
     where id = v_id and user_id = auth.uid() and deleted_at is null;
    if not found then
      raise exception 'Exercise not found' using errcode = '42501';
    end if;
    delete from public.exercise_muscles where exercise_id = v_id;
  end if;

  insert into public.exercise_muscles (exercise_id, muscle_group_id, role)
  select v_id, m, 'primary' from unnest(p_primary) as m
  union all
  select v_id, m, 'secondary' from unnest(coalesce(p_secondary, '{}')) as m
   where m <> all (p_primary);

  return v_id;
end;
$$;
revoke all on function public.save_exercise(text, text, text, boolean, text, uuid[], uuid[], uuid, uuid) from public, anon;
grant execute on function public.save_exercise(text, text, text, boolean, text, uuid[], uuid[], uuid, uuid) to authenticated;
