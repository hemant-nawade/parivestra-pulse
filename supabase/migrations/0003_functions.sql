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
