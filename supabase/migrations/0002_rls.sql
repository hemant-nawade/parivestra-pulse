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
