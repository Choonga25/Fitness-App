-- Phase 6 step 3: diary reminders (PROJECT_SPEC.md §21 "Reminders and privacy").
--
-- Phone notifications are sent by /api/reminders/send, which Supabase Cron
-- calls every 5 minutes (setup in README.md). This migration adds the
-- user's own reminder wording and a log of reminders sent, so each one is
-- sent once.

-- The wording shown on the phone. Null means the discreet default
-- ("<app name>: you have a reminder"), built from config/app.config.ts.
alter table public.notification_preferences
  add column reminder_text text check (reminder_text is null or char_length(reminder_text) between 1 and 80);

create table public.reminder_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  schedule_id uuid not null references public.medication_schedules (id) on delete cascade,
  -- The scheduled time the reminder is for.
  occurrence_at timestamptz not null,
  channel text not null default 'push' check (channel in ('push')),
  -- Phone subscriptions the reminder reached (0 when none did).
  delivered smallint not null default 0 check (delivered >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (schedule_id, occurrence_at, channel)
);
create index reminder_log_user_idx on public.reminder_log (user_id, occurrence_at desc);
select private.add_standard_triggers('reminder_log');
select private.apply_owner_rls('reminder_log');
select private.add_parent_check('reminder_log', 'schedule_id', 'medication_schedules', 'strict');
