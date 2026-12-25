-- Meal planner settings (PROJECT_SPEC.md §9). The owner chose these default
-- tolerances when approving the Phase 5 plan: calories within 5% of target,
-- protein from target to 10% over, carbs and fat within 10%.
alter table public.meal_plan_preferences
  add column kcal_tolerance_pct numeric(4, 1) not null default 5 check (kcal_tolerance_pct between 1 and 25),
  add column protein_over_pct numeric(4, 1) not null default 10 check (protein_over_pct between 1 and 50),
  add column macro_tolerance_pct numeric(4, 1) not null default 10 check (macro_tolerance_pct between 1 and 50);
