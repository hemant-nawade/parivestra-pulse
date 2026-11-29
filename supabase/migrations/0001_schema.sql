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
