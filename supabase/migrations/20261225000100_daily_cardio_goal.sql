-- Daily cardio minutes goal (§16 "daily and weekly cardio goals").
alter table public.goals drop constraint goals_goal_type_check;
alter table public.goals add constraint goals_goal_type_check check (goal_type in (
  'fitness_goal', 'body_weight', 'body_fat', 'daily_steps', 'daily_cardio_minutes',
  'weekly_cardio_minutes', 'weekly_workouts', 'milestone'));
