-- Parivestra Pulse · demo seed (staging only). Remove before launch (PRD launch checklist).
-- Demo logins (user ID / password): admin / admin123 · aman.verma / pulse123 · riya.sharma / pulse123
-- karan.mehta / pulse123 · neha.joshi / pulse123 · pooja.nair / pulse123 (pending)
-- Auth address = <user_id>@users.pulse.internal (LOGIN_ID_SUFFIX), never shown to users.

insert into settings (id, join_code, require_approval) values (1, 'PULSE2026', false)
on conflict (id) do update set join_code = excluded.join_code;

insert into teams (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Tech'),
  ('10000000-0000-0000-0000-000000000002', 'Sales'),
  ('10000000-0000-0000-0000-000000000003', 'Content'),
  ('10000000-0000-0000-0000-000000000004', 'SmartScout'),
  ('10000000-0000-0000-0000-000000000005', 'Design'),
  ('10000000-0000-0000-0000-000000000006', 'Ops');

insert into projects (id, name, owner_team) values
  ('20000000-0000-0000-0000-000000000001', 'Pulse', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', 'AI Factory', '10000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000003', 'School MoU', '10000000-0000-0000-0000-000000000002'),
  ('20000000-0000-0000-0000-000000000004', 'Course Videos', '10000000-0000-0000-0000-000000000003');

insert into holidays values ('2026-12-25', 'Christmas'), ('2027-01-26', 'Republic Day');

-- Auth users (Supabase local/staging). For production create the first admin with scripts/create-admin.ts.
with demo(id, login_id, pw) as (values
  ('00000000-0000-0000-0000-0000000000a1'::uuid, 'admin', 'admin123'),
  ('00000000-0000-0000-0000-0000000000a2'::uuid, 'aman.verma', 'pulse123'),
  ('00000000-0000-0000-0000-0000000000a3'::uuid, 'riya.sharma', 'pulse123'),
  ('00000000-0000-0000-0000-0000000000a4'::uuid, 'karan.mehta', 'pulse123'),
  ('00000000-0000-0000-0000-0000000000a5'::uuid, 'neha.joshi', 'pulse123'),
  ('00000000-0000-0000-0000-0000000000a6'::uuid, 'pooja.nair', 'pulse123'))
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', login_id || '@users.pulse.internal',
  crypt(pw, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', ''
from demo;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@users.pulse.internal';

insert into users (id, name, login_id, team_id, role, status) values
  ('00000000-0000-0000-0000-0000000000a1', 'Admin',       'admin',       '10000000-0000-0000-0000-000000000006', 'admin',  'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'Aman Verma',  'aman.verma',  '10000000-0000-0000-0000-000000000001', 'lead',   'active'),
  ('00000000-0000-0000-0000-0000000000a3', 'Riya Sharma', 'riya.sharma', '10000000-0000-0000-0000-000000000001', 'member', 'active'),
  ('00000000-0000-0000-0000-0000000000a4', 'Karan Mehta', 'karan.mehta', '10000000-0000-0000-0000-000000000002', 'lead',   'active'),
  ('00000000-0000-0000-0000-0000000000a5', 'Neha Joshi',  'neha.joshi',  '10000000-0000-0000-0000-000000000002', 'member', 'active'),
  ('00000000-0000-0000-0000-0000000000a6', 'Pooja Nair',  'pooja.nair',  '10000000-0000-0000-0000-000000000003', 'member', 'pending');

update teams set lead_id = '00000000-0000-0000-0000-0000000000a2' where name = 'Tech';
update teams set lead_id = '00000000-0000-0000-0000-0000000000a4' where name = 'Sales';

-- Tasks, reports and logs for the last 3 days
insert into tasks (id, title, project_id, owner_id, status, impact_suggested, impact_confirmed, proof_url, completed_at) values
  ('30000000-0000-0000-0000-000000000001', 'Build landing page',     '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'done', 4, 4, 'https://github.com/parivestra/pulse/pull/12', now()),
  ('30000000-0000-0000-0000-000000000002', 'Client call with Lazada','20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a5', 'in_progress', 5, null, null, null),
  ('30000000-0000-0000-0000-000000000003', 'Edit course video 3',    '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a3', 'blocked', 3, null, null, null),
  ('30000000-0000-0000-0000-000000000004', 'MoU draft for school',   '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a4', 'planned', 4, null, null, null),
  ('30000000-0000-0000-0000-000000000005', 'API keys setup',         '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'done', 2, 3, 'https://docs.google.com/document/d/demo', now());

insert into daily_reports (id, user_id, report_date, mode, status, plan_submitted_at, eod_submitted_at, mood, win)
select gen_random_uuid(), u.id, today_ist() - g, 'office',
       case when u.login_id = 'karan.mehta' and g = 1 then 'late'::report_status else 'on_time'::report_status end,
       now() - make_interval(days => g, hours => 8), now() - make_interval(days => g),
       3 + (g % 2), case when g = 1 then 'Shipped on time' end
from users u cross join generate_series(1, 3) g
where u.status = 'active' and u.role in ('member','lead');

insert into task_logs (task_id, report_id, hours, pct_done, status)
select t.id, r.id, 2 + (row_number() over (partition by r.id))::numeric / 2,
       least(100, 40 * (4 - (today_ist() - r.report_date))), case when t.status = 'done' and r.report_date = today_ist() - 1 then 'done'::task_status else 'in_progress'::task_status end
from tasks t join daily_reports r on r.user_id = t.owner_id;
update task_logs l set pct_done = 100 from tasks t, daily_reports r
where t.id = l.task_id and r.id = l.report_id and t.status = 'done' and r.report_date = today_ist() - 1;

-- Revenue (mirrors HR's Incremental Revenue sheet: supply partner → demand brand)
insert into revenue_entries (id, type, amount, client, partner, stage, confidence, proof_url, created_by, confirmed_by, confirmed_at) values
  ('40000000-0000-0000-0000-000000000001', 'earned',   50000,  'Pantech',        'Lazada (AM + Avatarz)', 'won',         'confirmed', 'https://drive.example.com/invoice-1042', '00000000-0000-0000-0000-0000000000a5', '00000000-0000-0000-0000-0000000000a4', now()),
  ('40000000-0000-0000-0000-000000000002', 'pipeline', 120000, 'Woosh (Coupons)','Hyzzo (Coupons)',       'proposal',    'likely',    null, '00000000-0000-0000-0000-0000000000a4', null, null),
  ('40000000-0000-0000-0000-000000000003', 'pipeline', 80000,  'McWin · Meesho', 'Myntra',                'lead',        'estimated', null, '00000000-0000-0000-0000-0000000000a5', null, null),
  ('40000000-0000-0000-0000-000000000004', 'at_risk',  40000,  'Hyzzo',          'Shopsy',                'negotiation', 'likely',    null, '00000000-0000-0000-0000-0000000000a3', null, null);

insert into revenue_credit values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 70),
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 30),
  ('40000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a4', 100),
  ('40000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a5', 100),
  ('40000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000a3', 100);
insert into revenue_links values ('40000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002'),
                                 ('40000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000003');

-- Dependencies
insert into dependencies (id, title, priority, raised_by, owner_id, needed_by, status, raised_at, revenue_id) values
  ('50000000-0000-0000-0000-000000000001', 'API keys for app',    'P1', '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a2', today_ist() - 2, 'open', now() - interval '3 days', '40000000-0000-0000-0000-000000000004'),
  ('50000000-0000-0000-0000-000000000002', 'School MoU sign-off', 'P2', '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a1', today_ist() + 1, 'acknowledged', now() - interval '1 day', null),
  ('50000000-0000-0000-0000-000000000003', 'Course videos upload','P3', '00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-0000000000a6', today_ist() + 5, 'in_progress', now() - interval '2 days', null);
insert into dependency_tasks values ('50000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003'),
                                    ('50000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004');
