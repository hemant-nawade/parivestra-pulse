-- Parivestra Pulse · 0005 scheduled jobs (PRD section 12). pg_cron runs in UTC (IST = UTC + 5:30).
-- Supabase: Database → Extensions → enable pg_cron first.
create extension if not exists pg_cron;

select cron.schedule('plan-reminder',  '0 5 * * 1-6',   $$ select send_reminders('plan') $$);   -- 10:30 IST
select cron.schedule('eod-reminder-1', '0 13 * * 1-6',  $$ select send_reminders('eod') $$);    -- 18:30 IST
select cron.schedule('eod-reminder-2', '30 14 * * 1-6', $$ select send_reminders('eod') $$);    -- 20:00 IST
select cron.schedule('daily-digest',   '30 15 * * 1-6', $$ select daily_digest() $$);           -- 21:00 IST
select cron.schedule('mark-status',    '35 18 * * *',   $$ select mark_status() $$);            -- 00:05 IST
select cron.schedule('escalate',       '0 * * * *',     $$ select escalate() $$);               -- hourly
