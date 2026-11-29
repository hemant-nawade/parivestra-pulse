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
