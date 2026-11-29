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
