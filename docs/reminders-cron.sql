-- Phone reminders for the injection diary (PROJECT_SPEC.md §21).
-- Run once in the Supabase SQL Editor of the production project.
-- Replace the two values in capitals first. See docs/SETUP.md step 7.

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Your app's address (no slash at the end) and the REMINDER_CRON_SECRET you put in Vercel.
select vault.create_secret('https://YOUR-VERCEL-ADDRESS', 'reminder_app_url');
select vault.create_secret('YOUR-REMINDER-CRON-SECRET', 'reminder_cron_secret');

-- Every 5 minutes, ask the app to send any reminders that are due.
select cron.schedule(
  'send-diary-reminders',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_app_url')
           || '/api/reminders/send',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_cron_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- To check it's running:   select * from cron.job_run_details order by start_time desc limit 5;
-- To see the app's answer: select status_code, content from net._http_response order by created desc limit 5;
-- To stop it:              select cron.unschedule('send-diary-reminders');
