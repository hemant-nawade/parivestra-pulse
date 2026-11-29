-- Parivestra Pulse · ONE-FILE SETUP for the Supabase SQL Editor
-- Paste all of this and press Run. Creates tables, security, rules, auth helpers and demo data.
-- Optional later: enable pg_cron (Database → Extensions) and run migrations/0005_cron.sql for reminders/escalation.

-- ===================== migrations/0001_schema.sql =====================
-- Parivestra Pulse · 0001 schema (PRD section 08)
-- Run order: 0001 → 0005, then seed.sql. All dates are IST (BR-01).

create extension if not exists pgcrypto;

create type user_role     as enum ('member','lead','admin','finance');
create type task_status   as enum ('planned','in_progress','blocked','done','dropped');
create type report_status as enum ('pending','on_time','late','missed','leave');
create type rev_type      as enum ('earned','pipeline','at_risk','cost_saved');
create type dep_status    as enum ('open','acknowledged','in_progress','resolved','wont_do');

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  lead_id uuid
);

create table users (
  id uuid primary key references auth.users on delete cascade,
  name text not null,
  login_id text not null unique check (login_id ~ '^[a-z0-9._]{3,30}$'),
  email text,
  team_id uuid references teams,
  role user_role not null default 'member',
  status text not null default 'pending' check (status in ('pending','active','disabled')),
  must_change_password bool not null default false,
  failed_logins int not null default 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now()
);
alter table teams add constraint teams_lead_fk foreign key (lead_id) references users on delete set null;

create table projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_team uuid references teams,
  archived bool not null default false
);

create table daily_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  report_date date not null,
  mode text check (mode in ('office','remote','field','leave')),
  top_task_id uuid,
  expected_blockers text,
  plan_submitted_at timestamptz,
  eod_submitted_at timestamptz,
  status report_status not null default 'pending',
  locked bool not null default false,
  mood int check (mood between 1 and 5),
  win text, learning text,
  reviewed_by uuid references users, reviewed_at timestamptz,
  unique (user_id, report_date)
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null, description text,
  project_id uuid references projects, category text,
  owner_id uuid not null references users on delete cascade,
  status task_status not null default 'planned',
  due_date date, estimate_h numeric(5,1),
  impact_suggested int check (impact_suggested between 1 and 5),
  impact_confirmed int check (impact_confirmed between 1 and 5),
  impact_note text, impact_area text, proof_url text check (proof_url is null or proof_url ~ '^https?://'),
  unplanned bool not null default false, drop_reason text,
  created_at timestamptz not null default now(), completed_at timestamptz
);
alter table daily_reports add constraint reports_top_task_fk foreign key (top_task_id) references tasks on delete set null;

create table task_logs (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks on delete cascade,
  report_id uuid not null references daily_reports on delete cascade,
  hours numeric(4,1) check (hours between 0 and 16),
  pct_done int check (pct_done between 0 and 100),
  status task_status, note text,
  unique (task_id, report_id)
);

create table stage_weights (stage text primary key, weight numeric not null check (weight between 0 and 1));
insert into stage_weights values ('lead',.10),('demo',.25),('proposal',.50),('negotiation',.75),('won',1),('lost',0);

create table revenue_entries (
  id uuid primary key default gen_random_uuid(),
  type rev_type not null,
  amount numeric(12,2) not null check (amount >= 0),
  recurring text not null default 'one_time' check (recurring in ('one_time','monthly')),
  client text, partner text,
  stage text references stage_weights,
  confidence text not null default 'estimated' check (confidence in ('confirmed','likely','estimated')),
  proof_url text check (proof_url is null or proof_url ~ '^https?://'),
  lost_reason text,
  created_by uuid references users,
  confirmed_by uuid references users, confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create table revenue_links (
  revenue_id uuid references revenue_entries on delete cascade,
  task_id uuid references tasks on delete cascade,
  primary key (revenue_id, task_id)
);

create table revenue_credit (
  revenue_id uuid references revenue_entries on delete cascade,
  user_id uuid references users,
  share_pct int check (share_pct between 1 and 100),
  primary key (revenue_id, user_id)
);

create table dependencies (
  id uuid primary key default gen_random_uuid(),
  title text not null, details text, type text,
  priority text not null check (priority in ('P1','P2','P3')),
  raised_by uuid not null references users,
  owner_id uuid references users,
  owner_team uuid references teams,
  external_party text,
  needed_by date not null,
  status dep_status not null default 'open',
  revenue_id uuid references revenue_entries on delete set null,
  raised_at timestamptz not null default now(),
  acknowledged_at timestamptz, resolved_at timestamptz,
  resolution_note text,
  escalation_level int not null default 0
);

create table dependency_tasks (
  dependency_id uuid references dependencies on delete cascade,
  task_id uuid references tasks on delete cascade,
  primary key (dependency_id, task_id)
);

create table comments (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('report','task','revenue','dependency')),
  entity_id uuid not null,
  user_id uuid references users,
  body text not null,
  created_at timestamptz not null default now()
);

create table audit_log (
  id bigserial primary key,
  actor uuid, action text not null, entity text, entity_id uuid,
  before jsonb, after jsonb, at timestamptz not null default now()
);

create table notifications (
  id bigserial primary key,
  user_id uuid references users on delete cascade,
  template text not null, ref_id uuid, body text, link text,
  sent_at timestamptz not null default now(), read_at timestamptz,
  unique (user_id, template, ref_id)
);

create table holidays (day date primary key, name text);

create table leaves (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  day date not null,
  type text not null check (type in ('full','first_half','second_half')),
  reason text, marked_by uuid references users,
  created_at timestamptz not null default now(),
  unique (user_id, day)
);

create table settings (
  id int primary key default 1 check (id = 1),
  join_code text not null,
  require_approval bool not null default false,
  plan_deadline time not null default '10:00',
  eod_deadline time not null default '19:00',
  monthly_revenue_goal numeric
);

create index on tasks (owner_id, status);
create index on task_logs (report_id);
create index on daily_reports (report_date);
create index on dependencies (status, needed_by);
create index on revenue_entries (type, created_at);
create index on notifications (user_id, read_at);

-- ===================== migrations/0002_rls.sql =====================
-- Parivestra Pulse · 0002 Row Level Security (PRD section 10, BR-15)
-- Default deny. Every policy also requires is_active().
-- Multi-table writes go through security definer RPCs in 0003.

create or replace function me_role() returns user_role
  language sql stable security definer set search_path = public as
  $$ select role from users where id = auth.uid() $$;

create or replace function me_team() returns uuid
  language sql stable security definer set search_path = public as
  $$ select team_id from users where id = auth.uid() $$;

create or replace function is_active() returns bool
  language sql stable security definer set search_path = public as
  $$ select coalesce((select status = 'active' from users where id = auth.uid()), false) $$;

create or replace function is_admin() returns bool
  language sql stable security definer set search_path = public as
  $$ select is_active() and me_role() = 'admin' $$;

create or replace function is_lead_of(uid uuid) returns bool
  language sql stable security definer set search_path = public as
  $$ select me_role() = 'lead' and (select team_id from users where id = uid) = me_team() $$;

-- self, own lead, or admin
create or replace function can_see_user(uid uuid) returns bool
  language sql stable security definer set search_path = public as
  $$ select is_active() and (uid = auth.uid() or is_lead_of(uid) or me_role() = 'admin') $$;

alter table teams            enable row level security;
alter table users            enable row level security;
alter table projects         enable row level security;
alter table daily_reports    enable row level security;
alter table tasks            enable row level security;
alter table task_logs        enable row level security;
alter table stage_weights    enable row level security;
alter table revenue_entries  enable row level security;
alter table revenue_links    enable row level security;
alter table revenue_credit   enable row level security;
alter table dependencies     enable row level security;
alter table dependency_tasks enable row level security;
alter table comments         enable row level security;
alter table audit_log        enable row level security;
alter table notifications    enable row level security;
alter table holidays         enable row level security;
alter table leaves           enable row level security;
alter table settings         enable row level security;

-- Reference data: every active user can read, only admin writes
create policy teams_read    on teams         for select using (is_active());
create policy teams_admin   on teams         for all    using (is_admin()) with check (is_admin());
create policy projects_read on projects      for select using (is_active());
create policy projects_admin on projects     for all    using (is_admin()) with check (is_admin());
create policy stages_read   on stage_weights for select using (is_active());
create policy stages_admin  on stage_weights for all    using (is_admin()) with check (is_admin());
create policy holidays_read on holidays      for select using (is_active());
create policy holidays_admin on holidays     for all    using (is_admin()) with check (is_admin());
-- settings hold the join code: admin only (signup function uses the service role)
create policy settings_admin on settings     for all    using (is_admin()) with check (is_admin());

-- Users: everyone sees the directory (names for owners/credit); only admin edits (via admin-users function)
create policy users_read  on users for select using (is_active() or id = auth.uid());
create policy users_admin on users for update using (is_admin()) with check (is_admin());

-- Daily reports
create policy rep_read   on daily_reports for select using (can_see_user(user_id));
create policy rep_insert on daily_reports for insert with check (is_active() and user_id = auth.uid());
create policy rep_update on daily_reports for update using (is_active() and user_id = auth.uid() and not locked);

-- Tasks
create policy tasks_read   on tasks for select using (can_see_user(owner_id));
create policy tasks_insert on tasks for insert with check (is_active() and owner_id = auth.uid());
create policy tasks_update on tasks for update using (is_active() and owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Task logs follow their report
create policy logs_read on task_logs for select using (
  exists (select 1 from daily_reports r where r.id = report_id and can_see_user(r.user_id)));
create policy logs_write on task_logs for all using (
  exists (select 1 from daily_reports r where r.id = report_id and r.user_id = auth.uid() and not r.locked and is_active()))
  with check (exists (select 1 from daily_reports r where r.id = report_id and r.user_id = auth.uid() and not r.locked));

-- Revenue: finance and admin see all; others see what they created, are credited on, or their team's (lead)
create or replace function can_see_revenue(rid uuid) returns bool
  language sql stable security definer set search_path = public as $$
  select is_active() and (
    me_role() in ('admin','finance')
    or exists (select 1 from revenue_entries e where e.id = rid and (e.created_by = auth.uid() or is_lead_of(e.created_by)))
    or exists (select 1 from revenue_credit c where c.revenue_id = rid and (c.user_id = auth.uid() or is_lead_of(c.user_id)))
  ) $$;

create policy rev_read   on revenue_entries for select using (can_see_revenue(id));
create policy rev_insert on revenue_entries for insert with check (
  is_active() and created_by = auth.uid() and confidence <> 'confirmed');
create policy rev_update on revenue_entries for update using (is_active() and created_by = auth.uid() and confidence <> 'confirmed');
create policy revlink_read on revenue_links  for select using (can_see_revenue(revenue_id));
create policy revlink_write on revenue_links for all using (
  exists (select 1 from revenue_entries e where e.id = revenue_id and e.created_by = auth.uid()))
  with check (exists (select 1 from revenue_entries e where e.id = revenue_id and e.created_by = auth.uid()));
create policy credit_read on revenue_credit for select using (can_see_revenue(revenue_id));
-- credit is written only through set_revenue_credit() (BR-10)

-- Dependencies: visible to raiser, owner, their leads and admin
create policy dep_read on dependencies for select using (
  is_active() and (raised_by = auth.uid() or owner_id = auth.uid() or is_lead_of(raised_by)
    or (owner_id is not null and is_lead_of(owner_id)) or owner_team = me_team() or me_role() = 'admin'));
create policy dep_insert on dependencies for insert with check (is_active() and raised_by = auth.uid());
create policy deptask_read on dependency_tasks for select using (
  exists (select 1 from dependencies d where d.id = dependency_id));
create policy deptask_write on dependency_tasks for insert with check (
  exists (select 1 from dependencies d where d.id = dependency_id and d.raised_by = auth.uid()));
-- status changes only via ack_dependency() / resolve_dependency()

-- Comments: anyone active can read comments on things they can see; write own
create policy comments_read on comments for select using (is_active());
create policy comments_insert on comments for insert with check (is_active() and user_id = auth.uid());

-- Audit: admin only
create policy audit_admin on audit_log for select using (is_admin());

-- Notifications: own only
create policy notif_read   on notifications for select using (user_id = auth.uid());
create policy notif_update on notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Leaves (BR-19): read self/lead/admin, write via mark_leave()
create policy leaves_read on leaves for select using (can_see_user(user_id));

-- ===================== migrations/0003_functions.sql =====================
-- Parivestra Pulse · 0003 RPC functions (PRD section 09) + jobs logic (section 12)
-- Errors: raise exception '<CODE>' using detail = '<message>', hint = '<field>'.
-- Frontend reads error.message as the code (E_LOCKED, E_HOURS, ...).

----------------------------------------------------------------- helpers
create or replace function today_ist() returns date
  language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;  -- BR-01

create or replace function api_error(code text, msg text, field text default null) returns void
  language plpgsql as $$ begin raise exception '%', code using detail = msg, hint = coalesce(field, ''); end $$;

create or replace function write_audit(p_action text, p_entity text, p_id uuid, p_before jsonb default null, p_after jsonb default null)
  returns void language sql security definer set search_path = public as $$
  insert into audit_log (actor, action, entity, entity_id, before, after) values (auth.uid(), p_action, p_entity, p_id, p_before, p_after) $$;

create or replace function notify(p_user uuid, p_template text, p_ref uuid, p_body text, p_link text)
  returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, template, ref_id, body, link) values (p_user, p_template, p_ref, p_body, p_link)
  on conflict (user_id, template, ref_id) do nothing $$;

create or replace function lead_of(p_user uuid) returns uuid
  language sql stable security definer set search_path = public as $$
  select coalesce(t.lead_id, (select l.id from users l where l.team_id = u.team_id and l.role = 'lead' and l.status = 'active' order by l.created_at limit 1))
  from users u left join teams t on t.id = u.team_id where u.id = p_user $$;

create or replace function require_active() returns uuid
  language plpgsql stable security definer set search_path = public as $$
begin
  if not is_active() then perform api_error('E_AUTH', 'Login with an active account'); end if;
  return auth.uid();
end $$;

create or replace function is_working_day(d date) returns bool
  language sql stable security definer set search_path = public as $$
  select extract(isodow from d) <> 7 and not exists (select 1 from holidays h where h.day = d) $$;  -- Mon-Sat

----------------------------------------------------------------- daily plan / EOD
-- BR-01, BR-02, BR-03
create or replace function submit_plan(payload jsonb) returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  uid uuid := require_active();
  d date := today_ist();
  rep daily_reports;
  item jsonb; tid uuid; ids uuid[] := '{}'; n int; top_idx int;
begin
  n := jsonb_array_length(coalesce(payload->'tasks', '[]'));
  if n < 3 or n > 6 then perform api_error('E_PLAN_SIZE', 'Plan 3 to 6 tasks', 'tasks'); end if;
  top_idx := (payload->>'top_task_index')::int;
  if top_idx is null or top_idx < 0 or top_idx >= n then perform api_error('E_TOP_TASK', 'Pick exactly one top priority', 'top_task_index'); end if;
  if exists (select 1 from leaves where user_id = uid and day = d and type = 'full') then
    perform api_error('E_ON_LEAVE', 'You are on full-day leave today'); end if;

  insert into daily_reports (user_id, report_date) values (uid, d) on conflict (user_id, report_date) do nothing;
  select * into rep from daily_reports where user_id = uid and report_date = d;
  if rep.locked then perform api_error('E_LOCKED', 'This report is locked'); end if;

  for item in select * from jsonb_array_elements(payload->'tasks') loop
    if item ? 'id' then
      tid := (item->>'id')::uuid;
      if not exists (select 1 from tasks where id = tid and owner_id = uid) then
        perform api_error('E_TASK', 'Task not found or not yours', 'tasks'); end if;
    else
      if coalesce(trim(item->>'title'), '') = '' then perform api_error('E_TITLE', 'Every new task needs a title', 'tasks'); end if;
      insert into tasks (title, project_id, category, owner_id, estimate_h, impact_suggested)
      values (trim(item->>'title'), (item->>'project_id')::uuid, item->>'category', uid,
              (item->>'estimate_h')::numeric, (item->>'impact_suggested')::int)
      returning id into tid;
    end if;
    ids := ids || tid;
    -- placeholder log; EOD fills hours (missing hours = E_MISSING_LOG)
    insert into task_logs (task_id, report_id, pct_done, status)
    values (tid, rep.id, coalesce((select l.pct_done from task_logs l join daily_reports r on r.id = l.report_id
                                   where l.task_id = tid and r.report_date < d order by r.report_date desc limit 1), 0), 'planned')
    on conflict (task_id, report_id) do nothing;
  end loop;

  -- tasks removed from the plan lose their empty placeholder log
  delete from task_logs where report_id = rep.id and hours is null and not (task_id = any(ids));

  update daily_reports set mode = coalesce(payload->>'mode', 'office'), top_task_id = ids[top_idx + 1],
         expected_blockers = payload->>'expected_blockers', plan_submitted_at = coalesce(plan_submitted_at, now())
  where id = rep.id;
  return rep.id;
end $$;

-- BR-04 to BR-07, BR-13, BR-19
create or replace function submit_eod(payload jsonb) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare
  uid uuid := require_active();
  d date := coalesce((payload->>'report_date')::date, today_ist());
  rep daily_reports;
  lg jsonb; t tasks; st task_status; pct int; hrs numeric; total numeric := 0; max_h numeric := 16;
  un jsonb; un_ids uuid[] := '{}'; tid uuid; i int := 0;
  rv jsonb; rid uuid; ref text; c jsonb;
  dp jsonb; did uuid;
  new_status report_status; pts numeric;
begin
  if d > today_ist() then perform api_error('E_DATE', 'Cannot report for a future date'); end if;
  insert into daily_reports (user_id, report_date) values (uid, d) on conflict (user_id, report_date) do nothing;
  select * into rep from daily_reports where user_id = uid and report_date = d;
  if rep.locked or now() > ((d + 3)::timestamp at time zone 'Asia/Kolkata') then
    perform api_error('E_LOCKED', 'This report is locked (more than 48 hours late)'); end if;
  if exists (select 1 from leaves where user_id = uid and day = d and type = 'full') then
    perform api_error('E_ON_LEAVE', 'No report needed on full-day leave'); end if;
  if exists (select 1 from leaves where user_id = uid and day = d and type <> 'full') then max_h := 8; end if;

  -- planned task logs
  for lg in select * from jsonb_array_elements(coalesce(payload->'logs', '[]')) loop
    select * into t from tasks where id = (lg->>'task_id')::uuid and owner_id = uid;
    if not found then perform api_error('E_TASK', 'Task not found or not yours', 'logs'); end if;
    st := (lg->>'status')::task_status; pct := coalesce((lg->>'pct_done')::int, 0); hrs := coalesce((lg->>'hours')::numeric, 0);
    if st = 'done' and pct <> 100 then perform api_error('E_PCT', format('"%s": done needs 100%%', t.title), 'logs'); end if;
    if st = 'dropped' and coalesce(trim(lg->>'drop_reason'), '') = '' then
      perform api_error('E_DROP_REASON', format('"%s": dropped needs a reason', t.title), 'logs'); end if;
    if st = 'done' and coalesce((lg->>'impact_suggested')::int, t.impact_suggested, 0) >= 3
       and coalesce(nullif(lg->>'proof_url', ''), t.proof_url) is null then
      perform api_error('E_PROOF_REQUIRED', format('"%s": impact 3+ and done needs a proof link', t.title), 'logs'); end if;
    total := total + hrs;
    insert into task_logs (task_id, report_id, hours, pct_done, status, note)
    values (t.id, rep.id, hrs, pct, st, lg->>'note')
    on conflict (task_id, report_id) do update set hours = excluded.hours, pct_done = excluded.pct_done, status = excluded.status, note = excluded.note;
    update tasks set status = st,                                                -- BR-06
      impact_suggested = coalesce((lg->>'impact_suggested')::int, impact_suggested),
      proof_url = coalesce(nullif(lg->>'proof_url', ''), proof_url),
      drop_reason = case when st = 'dropped' then lg->>'drop_reason' else drop_reason end,
      completed_at = case when st = 'done' and completed_at is null then now() else completed_at end
    where id = t.id;
  end loop;

  if exists (select 1 from task_logs where report_id = rep.id and hours is null) then
    perform api_error('E_MISSING_LOG', 'Every planned task needs an update', 'logs'); end if;

  -- unplanned work
  for un in select * from jsonb_array_elements(coalesce(payload->'unplanned', '[]')) loop
    insert into tasks (title, owner_id, unplanned, status, impact_suggested, proof_url, completed_at)
    values (un->>'title', uid, true, coalesce((un->>'status')::task_status, 'done'), (un->>'impact_suggested')::int,
            nullif(un->>'proof_url', ''), case when coalesce(un->>'status', 'done') = 'done' then now() end)
    returning id into tid;
    insert into task_logs (task_id, report_id, hours, pct_done, status)
    values (tid, rep.id, coalesce((un->>'hours')::numeric, 0), case when coalesce(un->>'status', 'done') = 'done' then 100 else coalesce((un->>'pct_done')::int, 0) end,
            coalesce((un->>'status')::task_status, 'done'));
    total := total + coalesce((un->>'hours')::numeric, 0);
    un_ids := un_ids || tid;
  end loop;

  if total > max_h then perform api_error('E_HOURS', format('Total hours %s is above %s', total, max_h), 'logs'); end if;

  -- revenue created from the report
  for rv in select * from jsonb_array_elements(coalesce(payload->'revenue', '[]')) loop
    insert into revenue_entries (type, amount, client, partner, stage, proof_url, created_by)
    values ((rv->>'type')::rev_type, coalesce((rv->>'amount')::numeric, 0), rv->>'client', rv->>'partner', rv->>'stage', nullif(rv->>'proof_url', ''), uid)
    returning id into rid;
    for ref in select jsonb_array_elements_text(coalesce(rv->'task_refs', '[]')) loop
      insert into revenue_links values (rid, case when ref like 'unplanned:%' then un_ids[split_part(ref, ':', 2)::int + 1] else ref::uuid end)
      on conflict do nothing;
    end loop;
    for c in select * from jsonb_array_elements(coalesce(rv->'credit', jsonb_build_array(jsonb_build_object('user_id', uid, 'share_pct', 100)))) loop
      insert into revenue_credit values (rid, (c->>'user_id')::uuid, (c->>'share_pct')::int);
    end loop;
  end loop;

  -- dependencies raised from the report
  for dp in select * from jsonb_array_elements(coalesce(payload->'dependencies', '[]')) loop
    did := raise_dependency(dp);
  end loop;

  new_status := case when now() <= ((d + 1)::timestamp at time zone 'Asia/Kolkata') then 'on_time' else 'late' end;
  update daily_reports set eod_submitted_at = now(), status = new_status,
    mood = (payload->>'mood')::int, win = payload->>'win', learning = payload->>'learning'
  where id = rep.id;

  select coalesce(sum(points), 0) into pts from v_task_points where owner_id = uid and report_date = d;
  return jsonb_build_object('report_id', rep.id, 'status', new_status, 'points_today', round(pts, 2));
end $$;

----------------------------------------------------------------- review
-- BR-08
create or replace function confirm_impact(p_task uuid, p_score int, p_note text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  perform require_active();
  select * into t from tasks where id = p_task;
  if not found then perform api_error('E_TASK', 'Task not found'); end if;
  if not (is_lead_of(t.owner_id) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Only the team lead or admin can confirm impact'); end if;
  if p_score not between 1 and 5 then perform api_error('E_SCORE', 'Score must be 1-5', 'score'); end if;
  if p_score is distinct from t.impact_suggested and coalesce(trim(p_note), '') = '' then
    perform api_error('E_NOTE_REQUIRED', 'Add a note when you change the score', 'note'); end if;
  update tasks set impact_confirmed = p_score, impact_note = nullif(trim(p_note), '') where id = p_task;
  perform write_audit('confirm_impact', 'task', p_task,
    jsonb_build_object('suggested', t.impact_suggested, 'confirmed', t.impact_confirmed), jsonb_build_object('confirmed', p_score, 'note', p_note));
  perform notify(t.owner_id, 'impact_confirmed', p_task, format('Impact %s confirmed on "%s"', p_score, t.title), '/tasks');
end $$;

create or replace function review_report(p_report uuid, p_comment text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare r daily_reports;
begin
  perform require_active();
  select * into r from daily_reports where id = p_report;
  if not (is_lead_of(r.user_id) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Not your team'); end if;
  update daily_reports set reviewed_by = auth.uid(), reviewed_at = now() where id = p_report;
  if coalesce(trim(p_comment), '') <> '' then
    insert into comments (entity, entity_id, user_id, body) values ('report', p_report, auth.uid(), trim(p_comment)); end if;
end $$;

-- BR-16
create or replace function unlock_report(p_report uuid, p_reason text) returns void
  language plpgsql security definer set search_path = public as $$
declare r daily_reports;
begin
  perform require_active();
  select * into r from daily_reports where id = p_report;
  if not (is_lead_of(r.user_id) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Not your team'); end if;
  if coalesce(trim(p_reason), '') = '' then perform api_error('E_REASON', 'Add a reason for unlocking', 'reason'); end if;
  update daily_reports set locked = false where id = p_report;
  insert into comments (entity, entity_id, user_id, body) values ('report', p_report, auth.uid(), 'Unlocked: ' || trim(p_reason));
  perform write_audit('unlock_report', 'report', p_report, jsonb_build_object('locked', true), jsonb_build_object('locked', false, 'reason', p_reason));
end $$;

----------------------------------------------------------------- leave (BR-19)
create or replace function mark_leave(p_days date[], p_type text, p_reason text default null, p_user uuid default null) returns int
  language plpgsql security definer set search_path = public as $$
declare
  me uuid := require_active(); who uuid := coalesce(p_user, auth.uid()); d date; n int := 0; lead uuid;
  manager bool := (is_lead_of(who) or me_role() = 'admin');
begin
  if who <> me and not manager then perform api_error('E_FORBIDDEN', 'You can only mark your own leave'); end if;
  if p_type not in ('full','first_half','second_half') then perform api_error('E_TYPE', 'Choose full or half day', 'type'); end if;
  foreach d in array p_days loop
    if d < today_ist() and not manager then perform api_error('E_PAST', 'Past dates can only be marked by your lead', 'days'); end if;
    if exists (select 1 from holidays where day = d) then perform api_error('E_HOLIDAY', format('%s is a holiday', d), 'days'); end if;
    if d = today_ist() and exists (select 1 from daily_reports where user_id = who and report_date = d and eod_submitted_at is not null) then
      perform api_error('E_EOD_DONE', 'Today''s report is already submitted', 'days'); end if;
    insert into leaves (user_id, day, type, reason, marked_by) values (who, d, p_type, p_reason, me)
    on conflict (user_id, day) do update set type = excluded.type, reason = excluded.reason, marked_by = excluded.marked_by;
    if p_type = 'full' then
      insert into daily_reports (user_id, report_date, mode, status) values (who, d, 'leave', 'leave')
      on conflict (user_id, report_date) do update set mode = 'leave', status = 'leave';
    end if;
    n := n + 1;
  end loop;
  lead := lead_of(who);
  if lead is not null and lead <> who then
    perform notify(lead, 'leave_marked', gen_random_uuid(),
      format('%s marked %s leave (%s day%s)', (select name from users where id = who), replace(p_type, '_', ' '), n, case when n > 1 then 's' else '' end), '/team');
  end if;
  return n;
end $$;

create or replace function cancel_leave(p_day date, p_user uuid default null) returns void
  language plpgsql security definer set search_path = public as $$
declare who uuid := coalesce(p_user, auth.uid());
begin
  perform require_active();
  if who = auth.uid() and not (me_role() = 'admin') and p_day <= today_ist() then
    perform api_error('E_STARTED', 'Leave can be cancelled only before the day starts'); end if;
  if who <> auth.uid() and not (is_lead_of(who) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Not allowed'); end if;
  delete from leaves where user_id = who and day = p_day;
  update daily_reports set status = 'pending', mode = null where user_id = who and report_date = p_day and status = 'leave';
end $$;

----------------------------------------------------------------- revenue (BR-09 to BR-12)
create or replace function set_revenue_credit(p_revenue uuid, p_credit jsonb) returns void
  language plpgsql security definer set search_path = public as $$
declare e revenue_entries; total int;
begin
  perform require_active();
  select * into e from revenue_entries where id = p_revenue;
  if not found then perform api_error('E_NOT_FOUND', 'Entry not found'); end if;
  if not (e.created_by = auth.uid() or is_lead_of(e.created_by) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Not allowed'); end if;
  if e.confidence = 'confirmed' then perform api_error('E_CONFIRMED', 'Confirmed entries cannot change'); end if;
  select coalesce(sum((c->>'share_pct')::int), 0) into total from jsonb_array_elements(p_credit) c;
  if total <> 100 then perform api_error('E_CREDIT_SUM', format('Credit must total 100%% (now %s%%)', total), 'credit'); end if;
  delete from revenue_credit where revenue_id = p_revenue;
  insert into revenue_credit select p_revenue, (c->>'user_id')::uuid, (c->>'share_pct')::int from jsonb_array_elements(p_credit) c;
end $$;

create or replace function confirm_revenue(p_revenue uuid) returns void
  language plpgsql security definer set search_path = public as $$
declare e revenue_entries; total int;
begin
  perform require_active();
  select * into e from revenue_entries where id = p_revenue;
  if not found then perform api_error('E_NOT_FOUND', 'Entry not found'); end if;
  if me_role() not in ('lead','admin','finance') then perform api_error('E_FORBIDDEN', 'Only lead, admin or finance can confirm'); end if;
  if e.created_by = auth.uid() then perform api_error('E_OWN_ENTRY', 'You cannot confirm your own entry'); end if;
  if e.proof_url is null then perform api_error('E_PROOF_REQUIRED', 'Add a proof link first', 'proof_url'); end if;
  select coalesce(sum(share_pct), 0) into total from revenue_credit where revenue_id = p_revenue;
  if total <> 100 then perform api_error('E_CREDIT_SUM', 'Credit split must total 100%'); end if;
  update revenue_entries set confidence = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now() where id = p_revenue;
  perform write_audit('confirm_revenue', 'revenue', p_revenue, to_jsonb(e), null);
  perform notify(c.user_id, 'revenue_confirmed', p_revenue, format('%s revenue confirmed (₹%s)', coalesce(e.client, 'Deal'), e.amount), '/revenue')
    from revenue_credit c where c.revenue_id = p_revenue;
end $$;

create or replace function move_stage(p_revenue uuid, p_stage text, p_lost_reason text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare e revenue_entries;
begin
  perform require_active();
  select * into e from revenue_entries where id = p_revenue;
  if not (e.created_by = auth.uid() or is_lead_of(e.created_by) or me_role() = 'admin') then perform api_error('E_FORBIDDEN', 'Not allowed'); end if;
  if not exists (select 1 from stage_weights where stage = p_stage) then perform api_error('E_STAGE', 'Unknown stage', 'stage'); end if;
  if p_stage = 'lost' and coalesce(trim(p_lost_reason), '') = '' then perform api_error('E_LOST_REASON', 'Lost deals need a reason', 'lost_reason'); end if;
  update revenue_entries set stage = p_stage,
    lost_reason = case when p_stage = 'lost' then trim(p_lost_reason) end,
    type = case when p_stage = 'won' then 'earned'::rev_type when type = 'earned' and stage = 'won' then 'pipeline'::rev_type else type end,
    confidence = case when p_stage = 'won' then 'likely' else confidence end,
    confirmed_by = case when p_stage = 'won' then null else confirmed_by end,
    confirmed_at = case when p_stage = 'won' then null else confirmed_at end
  where id = p_revenue;
end $$;

----------------------------------------------------------------- dependencies (BR-06, BR-13, BR-14)
create or replace function raise_dependency(payload jsonb) returns uuid
  language plpgsql security definer set search_path = public as $$
declare
  uid uuid := require_active(); pr text := payload->>'priority'; nb date; did uuid; tid text;
  dflt date;
begin
  if pr not in ('P1','P2','P3') then perform api_error('E_PRIORITY', 'Priority must be P1, P2 or P3', 'priority'); end if;
  if coalesce(trim(payload->>'title'), '') = '' then perform api_error('E_TITLE', 'Title is required', 'title'); end if;
  if payload->>'owner_id' is null and coalesce(payload->>'external_party', '') = '' and payload->>'owner_team' is null then
    perform api_error('E_OWNER', 'Pick an owner, team or external party', 'owner_id'); end if;
  dflt := today_ist() + case pr when 'P1' then 1 when 'P2' then 3 else 7 end;
  nb := coalesce((payload->>'needed_by')::date, dflt);
  if nb < today_ist() or nb > today_ist() + 14 then perform api_error('E_NEEDED_BY', 'Needed-by must be within 14 days', 'needed_by'); end if;
  insert into dependencies (title, details, type, priority, raised_by, owner_id, owner_team, external_party, needed_by, revenue_id)
  values (trim(payload->>'title'), payload->>'details', payload->>'type', pr, uid, (payload->>'owner_id')::uuid,
          (payload->>'owner_team')::uuid, payload->>'external_party', nb, (payload->>'revenue_id')::uuid)
  returning id into did;
  for tid in select jsonb_array_elements_text(coalesce(payload->'task_ids', '[]')) loop
    insert into dependency_tasks values (did, tid::uuid) on conflict do nothing;
    update tasks set status = 'blocked' where id = tid::uuid and owner_id = uid and status in ('planned','in_progress');
  end loop;
  if payload->>'owner_id' is not null then
    perform notify((payload->>'owner_id')::uuid, 'dependency_assigned', did,
      format('%s needs "%s" by %s (%s)', (select name from users where id = uid), trim(payload->>'title'), to_char(nb, 'DD Mon'), pr), '/dependencies');
  end if;
  return did;
end $$;

create or replace function ack_dependency(p_id uuid, p_status text default 'acknowledged') returns void
  language plpgsql security definer set search_path = public as $$
declare d dependencies;
begin
  perform require_active();
  select * into d from dependencies where id = p_id;
  if not (d.owner_id = auth.uid() or (d.owner_team = me_team() and me_role() = 'lead') or me_role() = 'admin') then
    perform api_error('E_FORBIDDEN', 'Only the owner can update this'); end if;
  if p_status not in ('acknowledged','in_progress') then perform api_error('E_STATUS', 'Use resolve_dependency to close'); end if;
  update dependencies set status = p_status::dep_status, acknowledged_at = coalesce(acknowledged_at, now()) where id = p_id;
  perform notify(d.raised_by, 'dependency_' || p_status, p_id, format('"%s" is now %s', d.title, replace(p_status, '_', ' ')), '/dependencies');
end $$;

create or replace function resolve_dependency(p_id uuid, p_note text, p_wont_do bool default false) returns void
  language plpgsql security definer set search_path = public as $$
declare d dependencies;
begin
  perform require_active();
  select * into d from dependencies where id = p_id;
  if not (d.owner_id = auth.uid() or d.raised_by = auth.uid() or me_role() = 'admin' or (d.owner_team = me_team() and me_role() = 'lead')) then
    perform api_error('E_FORBIDDEN', 'Not allowed'); end if;
  if coalesce(trim(p_note), '') = '' then perform api_error('E_NOTE_REQUIRED', 'Add a resolution note', 'note'); end if;
  update dependencies set status = case when p_wont_do then 'wont_do'::dep_status else 'resolved'::dep_status end,
    resolved_at = now(), resolution_note = trim(p_note) where id = p_id;
  -- BR-06: unblock tasks with no other open dependency
  update tasks t set status = 'in_progress'
  where t.status = 'blocked' and t.id in (select task_id from dependency_tasks where dependency_id = p_id)
    and not exists (select 1 from dependency_tasks x join dependencies o on o.id = x.dependency_id
                    where x.task_id = t.id and o.status not in ('resolved','wont_do'));
  perform notify(d.raised_by, 'dependency_resolved', p_id, format('"%s" was %s', d.title, case when p_wont_do then 'closed as won''t do' else 'resolved' end), '/dependencies');
end $$;

----------------------------------------------------------------- scheduled jobs (pg_cron, 0005)
-- BR-04: 00:05 IST
create or replace function mark_status() returns void
  language plpgsql security definer set search_path = public as $$
declare y date := today_ist() - 1;
begin
  if is_working_day(y) then
    insert into daily_reports (user_id, report_date)
    select u.id, y from users u where u.status = 'active' and u.role in ('member','lead')
    on conflict (user_id, report_date) do nothing;
    update daily_reports r set status = 'leave', mode = 'leave'
    from leaves l where l.user_id = r.user_id and l.day = r.report_date and l.type = 'full' and r.report_date = y;
  end if;
  update daily_reports set status = 'late' where status = 'pending' and eod_submitted_at is null and report_date < today_ist();
  update daily_reports set status = 'missed', locked = true where status = 'late' and eod_submitted_at is null and report_date <= today_ist() - 3;
  update daily_reports set locked = true where not locked and report_date <= today_ist() - 3;  -- FR-14
end $$;

-- BR-14: hourly
create or replace function escalate() returns int
  language plpgsql security definer set search_path = public as $$
declare d record; n int := 0; lead uuid;
begin
  for d in select * from dependencies where status = 'open' and escalation_level = 0 and raised_at < now() - interval '24 hours' loop
    if d.owner_id is not null then perform notify(d.owner_id, 'dependency_escalated_1', d.id, format('Reminder: "%s" is waiting for you', d.title), '/dependencies'); end if;
    update dependencies set escalation_level = 1 where id = d.id; n := n + 1;
  end loop;
  for d in select * from dependencies where status not in ('resolved','wont_do') and escalation_level < 2 and needed_by < today_ist() loop
    lead := coalesce(lead_of(d.owner_id), (select lead_id from teams where id = d.owner_team));
    if lead is not null then perform notify(lead, 'dependency_escalated_2', d.id,
      format('"%s" is %s day(s) overdue (owner: %s)', d.title, today_ist() - d.needed_by, coalesce((select name from users where id = d.owner_id), d.external_party, 'team')), '/dependencies'); end if;
    update dependencies set escalation_level = 2 where id = d.id; n := n + 1;
  end loop;
  for d in select * from dependencies where status not in ('resolved','wont_do') and escalation_level < 3 and priority = 'P1' and needed_by <= today_ist() - 2 loop
    perform notify(a.id, 'dependency_escalated_3', d.id, format('P1 blocker "%s" is %s days overdue', d.title, today_ist() - d.needed_by), '/dependencies')
      from users a where a.role = 'admin' and a.status = 'active';
    update dependencies set escalation_level = 3 where id = d.id; n := n + 1;
  end loop;
  return n;
end $$;

-- 10:30 plan reminder, 18:30 / 20:00 EOD reminders
create or replace function send_reminders(p_kind text) returns int
  language plpgsql security definer set search_path = public as $$
declare d date := today_ist(); n int;
begin
  if not is_working_day(d) then return 0; end if;
  with targets as (
    select u.id from users u
    left join daily_reports r on r.user_id = u.id and r.report_date = d
    where u.status = 'active' and u.role in ('member','lead')
      and not exists (select 1 from leaves l where l.user_id = u.id and l.day = d and l.type = 'full')
      and case when p_kind = 'plan' then r.plan_submitted_at is null
               else r.plan_submitted_at is not null and r.eod_submitted_at is null end)
  insert into notifications (user_id, template, ref_id, body, link)
  select id, p_kind || '_reminder', md5(p_kind || d::text)::uuid,
         case when p_kind = 'plan' then 'Add today''s plan in Pulse' else 'Submit your end-of-day report' end,
         case when p_kind = 'plan' then '/today' else '/report' end
  from targets on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- 21:00 daily digest (in-app) for leads (team) and admin (company)
create or replace function daily_digest() returns int
  language plpgsql security definer set search_path = public as $$
declare d date := today_ist(); rec record; n int := 0; body text;
begin
  for rec in select u.id, u.role, u.team_id from users u where u.status = 'active' and u.role in ('lead','admin') loop
    select format('Reports in %s/%s · tasks done %s · open blockers %s',
      count(*) filter (where r.status in ('on_time','late')), count(*) filter (where r.status <> 'leave'),
      (select count(*) from tasks t join users o on o.id = t.owner_id where t.completed_at::date = d and (rec.role = 'admin' or o.team_id = rec.team_id)),
      (select count(*) from dependencies x join users o on o.id = x.raised_by where x.status not in ('resolved','wont_do') and (rec.role = 'admin' or o.team_id = rec.team_id)))
    into body
    from daily_reports r join users o on o.id = r.user_id
    where r.report_date = d and (rec.role = 'admin' or o.team_id = rec.team_id);
    perform notify(rec.id, 'daily_digest', md5('digest' || d::text)::uuid, body, case when rec.role = 'admin' then '/admin' else '/team' end);
    n := n + 1;
  end loop;
  return n;
end $$;

----------------------------------------------------------------- account guards (BR-17, BR-18)
create or replace function users_guard() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (old.role = 'admin' and old.status = 'active') and (new.role <> 'admin' or new.status <> 'active')
     and (select count(*) from users where role = 'admin' and status = 'active' and id <> old.id) = 0 then
    raise exception 'E_LAST_ADMIN' using detail = 'The app must keep at least one active admin';
  end if;
  if new.role is distinct from old.role or new.status is distinct from old.status
     or new.team_id is distinct from old.team_id or new.login_id is distinct from old.login_id then
    insert into audit_log (actor, action, entity, entity_id, before, after)
    values (auth.uid(), 'update_user', 'user', old.id,
      jsonb_build_object('role', old.role, 'status', old.status, 'team_id', old.team_id, 'login_id', old.login_id),
      jsonb_build_object('role', new.role, 'status', new.status, 'team_id', new.team_id, 'login_id', new.login_id));
  end if;
  return new;
end $$;
create trigger users_guard before update on users for each row execute function users_guard();

-- Lockout (5 wrong tries = 15 min). Called only by the login Edge Function (service role).
create or replace function login_attempt(p_login_id text, p_success bool) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare u users;
begin
  select * into u from users where login_id = lower(p_login_id);
  if not found then return jsonb_build_object('known', false); end if;
  if u.locked_until is not null and u.locked_until > now() then
    return jsonb_build_object('known', true, 'locked_until', u.locked_until, 'status', u.status); end if;
  if p_success then
    update users set failed_logins = 0, locked_until = null, last_login_at = now() where id = u.id;
  else
    update users set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
      locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' end where id = u.id
    returning * into u;
  end if;
  return jsonb_build_object('known', true, 'locked_until', u.locked_until, 'failed', u.failed_logins, 'status', u.status,
                            'must_change_password', u.must_change_password, 'role', u.role);
end $$;

-- Jobs and service-only functions are not callable from the browser
revoke execute on function mark_status(), escalate(), send_reminders(text), daily_digest(), login_attempt(text, bool),
  notify(uuid, text, uuid, text, text), write_audit(text, text, uuid, jsonb, jsonb) from public;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke execute on function mark_status(), escalate(), send_reminders(text), daily_digest(), login_attempt(text, bool),
      notify(uuid, text, uuid, text, text), write_audit(text, text, uuid, jsonb, jsonb) from anon, authenticated;
  end if;
end $$;

-- ===================== migrations/0004_views.sql =====================
-- Parivestra Pulse · 0004 views (PRD sections 10-11). Views run with the caller's RLS.

-- BR-07: points = effective impact × increase in % done ÷ 100, never double counts
create view v_task_points with (security_invoker = true) as
select l.task_id, t.owner_id, r.report_date, t.project_id,
       case when l.status = 'dropped' then 0
            else greatest(0, coalesce(l.pct_done, 0) - coalesce(lag(l.pct_done) over w, 0))
                 * coalesce(t.impact_confirmed, t.impact_suggested, 0) / 100.0 end as points,
       l.hours
from task_logs l join tasks t on t.id = l.task_id join daily_reports r on r.id = l.report_id
window w as (partition by l.task_id order by r.report_date);

create view v_pipeline_weighted with (security_invoker = true) as
select e.id, e.client, e.stage, e.amount, e.amount * w.weight as weighted
from revenue_entries e join stage_weights w on w.stage = e.stage
where e.type = 'pipeline';

create view v_blockers with (security_invoker = true) as
select d.*, today_ist() - d.needed_by as days_overdue,
       (select coalesce(sum(amount), 0) from revenue_entries e where e.id = d.revenue_id) as revenue_at_risk
from dependencies d where d.status not in ('resolved','wont_do');

-- Person's revenue credit (BR-10)
create view v_revenue_credit with (security_invoker = true) as
select c.user_id, e.id as revenue_id, e.type, e.confidence, e.amount * c.share_pct / 100.0 as credit
from revenue_credit c join revenue_entries e on e.id = c.revenue_id;

-- Report compliance per user per day (leave excluded)
create view v_report_compliance with (security_invoker = true) as
select r.user_id, u.team_id, r.report_date, r.status,
       (r.status = 'on_time')::int as on_time, (r.status <> 'leave')::int as counted, r.mood
from daily_reports r join users u on u.id = r.user_id;

-- ===================== migrations/0006_client_auth.sql =====================
-- Parivestra Pulse · 0006 auth without Edge Functions (setup from a phone / SQL editor only)
-- Signup: the app calls supabase.auth.signUp(email = <user_id>@users.pulse.internal, data = {name, login_id, team_id, join_code}).
-- The trigger below checks the join code and creates the profile; a wrong code aborts the signup.
-- Supabase Auth settings: keep "Allow new users to sign up" ON, turn "Confirm email" OFF.

create or replace function handle_new_user() returns trigger
  language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  lid text := lower(meta->>'login_id');
  cfg settings;
begin
  if lid is null then return new; end if;  -- seed / admin-created users have no signup data
  select * into cfg from settings where id = 1;
  if cfg is null or coalesce(meta->>'join_code', '') <> cfg.join_code then
    raise exception 'E_JOIN_CODE' using detail = 'Wrong join code. Ask in the team group.'; end if;
  if lid !~ '^[a-z0-9._]{3,30}$' then
    raise exception 'E_LOGIN_ID' using detail = '3-30 characters: lowercase letters, numbers, dot, underscore'; end if;
  if lower(new.email) <> lid || '@users.pulse.internal' then
    raise exception 'E_LOGIN_ID' using detail = 'User ID does not match the login address'; end if;
  if exists (select 1 from users where login_id = lid) then
    raise exception 'E_ID_TAKEN' using detail = 'This user ID is taken'; end if;
  if coalesce(trim(meta->>'name'), '') = '' then
    raise exception 'E_NAME' using detail = 'Name is required'; end if;
  insert into users (id, name, login_id, team_id, role, status)
  values (new.id, trim(meta->>'name'), lid, nullif(meta->>'team_id', '')::uuid, 'member',
          case when cfg.require_approval then 'pending' else 'active' end);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- Public info the signup page needs (no join code!)
create or replace function signup_options() returns jsonb
  language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name) order by name) from teams), '[]'::jsonb),
    'require_approval', coalesce((select require_approval from settings where id = 1), false)) $$;

-- Lets the signup page show "wrong join code" (Supabase Auth hides trigger messages)
create or replace function check_join_code(p_code text) returns bool
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from settings where id = 1 and join_code = p_code) $$;

create or replace function is_login_id_taken(p_login_id text) returns bool
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from users where login_id = lower(p_login_id)) $$;

-- Lockout (5 wrong tries = 15 min). login_status before sign-in, login_failed after a wrong password,
-- login_succeeded after sign-in (needs the session, so it cannot be used to clear someone else's lock).
create or replace function login_status(p_login_id text) returns jsonb
  language sql stable security definer set search_path = public as $$
  select jsonb_build_object('locked_until', case when locked_until > now() then locked_until end)
  from users where login_id = lower(p_login_id) $$;

create or replace function login_failed(p_login_id text) returns jsonb
  language plpgsql security definer set search_path = public as $$
declare u users;
begin
  update users set
    failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
    locked_until  = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else locked_until end
  where login_id = lower(p_login_id) and (locked_until is null or locked_until <= now())
  returning * into u;
  return jsonb_build_object('locked_until', case when u.locked_until > now() then u.locked_until end,
                            'tries_left', case when u.id is null then null else 5 - u.failed_logins end);
end $$;

create or replace function login_succeeded() returns jsonb
  language plpgsql security definer set search_path = public as $$
declare u users;
begin
  update users set failed_logins = 0, last_login_at = now() where id = auth.uid() returning * into u;
  return jsonb_build_object('status', u.status, 'role', u.role, 'must_change_password', u.must_change_password,
                            'locked_until', case when u.locked_until > now() then u.locked_until end);
end $$;

create or replace function clear_must_change() returns void
  language sql security definer set search_path = public as $$
  update users set must_change_password = false where id = auth.uid() $$;

-- Admin actions (FR-04). Every one checks the caller is an active admin; users_guard audits role/status changes.
create or replace function require_admin() returns void
  language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'E_FORBIDDEN' using detail = 'Admins only'; end if;
end $$;

create or replace function admin_update_user(p_user uuid, p_name text, p_login_id text, p_team uuid, p_role user_role) returns void
  language plpgsql security definer set search_path = public as $$
declare lid text := lower(trim(p_login_id));
begin
  perform require_admin();
  if lid !~ '^[a-z0-9._]{3,30}$' then raise exception 'E_LOGIN_ID' using detail = '3-30 characters: lowercase letters, numbers, dot, underscore'; end if;
  if exists (select 1 from users where login_id = lid and id <> p_user) then raise exception 'E_ID_TAKEN' using detail = 'This user ID is taken'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'E_NAME' using detail = 'Name is required'; end if;
  update users set name = trim(p_name), login_id = lid, team_id = p_team, role = p_role where id = p_user;
  update auth.users set email = lid || '@users.pulse.internal' where id = p_user;
end $$;

create or replace function admin_set_status(p_user uuid, p_status text) returns void
  language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if p_status not in ('active','disabled') then raise exception 'E_STATUS' using detail = 'Use active or disabled'; end if;
  update users set status = p_status where id = p_user;   -- users_guard blocks the last admin
end $$;

create or replace function admin_unlock(p_user uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  update users set locked_until = null, failed_logins = 0 where id = p_user;
  perform write_audit('unlock', 'user', p_user, null, null);
end $$;

create or replace function admin_reset_password(p_user uuid, p_temp text) returns void
  language plpgsql security definer set search_path = public, extensions as $$
begin
  perform require_admin();
  if length(p_temp) < 8 or p_temp !~ '[a-zA-Z]' or p_temp !~ '[0-9]' then
    raise exception 'E_PASSWORD' using detail = 'Minimum 8 characters with a letter and a number'; end if;
  update auth.users set encrypted_password = crypt(p_temp, gen_salt('bf')) where id = p_user;
  update users set must_change_password = true, locked_until = null, failed_logins = 0 where id = p_user;
  perform write_audit('reset_password', 'user', p_user, null, null);  -- never log the password
end $$;

create or replace function admin_save_settings(p_join_code text, p_require_approval bool, p_plan time, p_eod time, p_goal numeric) returns void
  language plpgsql security definer set search_path = public as $$
begin
  perform require_admin();
  if coalesce(trim(p_join_code), '') = '' then raise exception 'E_JOIN_CODE' using detail = 'Join code cannot be empty'; end if;
  update settings set join_code = trim(p_join_code), require_approval = p_require_approval,
    plan_deadline = p_plan, eod_deadline = p_eod, monthly_revenue_goal = p_goal where id = 1;
  perform write_audit('update_settings', 'settings', null, null, null);
end $$;

grant execute on function signup_options(), check_join_code(text), is_login_id_taken(text), login_status(text), login_failed(text) to anon;

-- ===================== seed.sql =====================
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
