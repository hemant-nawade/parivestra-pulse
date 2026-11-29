// Owner: Arya — Login + Admin store.
// Demo mode: data browser ke localStorage mein. Live mode (Supabase env set): asli login, signup aur admin actions.
import { useSyncExternalStore } from "react";
import { users as seedUsers, teams as seedTeams, projects as seedProjects, type Role } from "../../data/dummy";
import { LIVE, supabase, toAuthEmail, errText, rpc } from "../../lib/supabase";
import { extras, refresh, onRefresh, teamIdByName } from "../../lib/live";

export type UserStatus = "pending" | "active" | "disabled";
export type AppUser = {
  id: string; name: string; loginId: string; team: string; role: Role; status: UserStatus;
  password: string; mustChangePassword: boolean; failedTries: number; lockedUntil: number | null;
};
export type AuditEntry = { at: string; actor: string; action: string; target: string };
export type Settings = {
  joinCode: string; requireApproval: boolean; planDeadline: string; eodDeadline: string;
  monthlyRevenueGoal: string; teams: string[]; projects: string[];
  stageWeights: Record<string, number>; holidays: { day: string; name: string }[];
};
type State = { users: AppUser[]; settings: Settings; audit: AuditEntry[]; sessionUserId: string | null };

const KEY = "pulse-auth-v1";
export const LOCK_MINUTES = 15;
export const MAX_TRIES = 5;

function seed(): State {
  return {
    // Demo password sabka: pulse123 (admin ka: admin123)
    users: seedUsers.map((u) => ({
      ...u, status: u.status as UserStatus,
      password: u.role === "admin" ? "admin123" : "pulse123",
      mustChangePassword: false, failedTries: 0, lockedUntil: null,
    })),
    settings: {
      joinCode: "PULSE2026", requireApproval: false, planDeadline: "10:00", eodDeadline: "19:00",
      monthlyRevenueGoal: "", teams: [...seedTeams], projects: [...seedProjects],
      stageWeights: { lead: 10, demo: 25, proposal: 50, negotiation: 75, won: 100, lost: 0 },
      holidays: [{ day: "2026-12-25", name: "Christmas" }],
    },
    audit: [],
    sessionUserId: null,
  };
}

function fromLive(): State {
  const teamName = (id: string | null) => extras.teamRows.find((t) => t.id === id)?.name ?? "—";
  const s = extras.settings;
  return {
    users: extras.usersRaw.map((u) => ({
      id: u.id, name: u.name, loginId: u.login_id, team: teamName(u.team_id), role: u.role, status: u.status,
      password: "", mustChangePassword: !!u.must_change_password, failedTries: u.failed_logins ?? 0,
      lockedUntil: u.locked_until ? new Date(u.locked_until).getTime() : null,
    })),
    settings: {
      joinCode: s?.join_code ?? "", requireApproval: !!s?.require_approval,
      planDeadline: String(s?.plan_deadline ?? "10:00").slice(0, 5), eodDeadline: String(s?.eod_deadline ?? "19:00").slice(0, 5),
      monthlyRevenueGoal: s?.monthly_revenue_goal != null ? String(s.monthly_revenue_goal) : "",
      teams: extras.teamRows.map((t) => t.name), projects: extras.projectRows.map((p) => p.name),
      stageWeights: { ...extras.stageWeights }, holidays: [...extras.holidays],
    },
    audit: [...extras.audit],
    sessionUserId: extras.me?.status === "active" ? extras.me.id : null,
  };
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch { /* ignore */ }
  return seed();
}

let state: State = LIVE ? fromLive() : load();
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  if (!LIVE) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }
  listeners.forEach((l) => l());
}

/** main.tsx calls this after live data is loaded. */
export function hydrateAuthStore() { if (LIVE) set(fromLive()); }
onRefresh(() => { if (LIVE) set(fromLive()); });

export function useStore() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => state,
  );
}

const nowLabel = () => new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
function audit(action: string, target: string): AuditEntry {
  const actor = state.users.find((u) => u.id === state.sessionUserId)?.loginId ?? "admin";
  return { at: nowLabel(), actor, action, target };
}

// ---------- Validation rules (PRD section 03) ----------
export const LOGIN_ID_RE = /^[a-z0-9._]{3,30}$/;
export function loginIdError(id: string): string | null {
  if (!id) return "User ID is required";
  if (!LOGIN_ID_RE.test(id)) return "3-30 characters: lowercase letters, numbers, dot, underscore";
  return null;
}
export function passwordError(p: string): string | null {
  if (p.length < 8) return "Minimum 8 characters";
  if (!/[a-zA-Z]/.test(p) || !/[0-9]/.test(p)) return "Use at least one letter and one number";
  return null;
}
export function passwordStrength(p: string): 0 | 1 | 2 | 3 {
  let s = 0;
  if (p.length >= 8) s++;
  if (/[a-zA-Z]/.test(p) && /[0-9]/.test(p)) s++;
  if (p.length >= 12 || /[^a-zA-Z0-9]/.test(p)) s++;
  return s as 0 | 1 | 2 | 3;
}
/** Demo: local check. Live: signup page calls isIdTakenRemote. */
export const isIdTaken = (id: string, exceptUserId?: string) =>
  state.users.some((u) => u.loginId === id && u.id !== exceptUserId);
export async function isIdTakenRemote(id: string): Promise<boolean> {
  if (!LIVE) return isIdTaken(id);
  const { data } = await supabase.rpc("is_login_id_taken", { p_login_id: id });
  return !!data;
}

// ---------- Auth ----------
export type LoginResult = { ok: true; user: AppUser } | { ok: false; error: string };

export async function login(loginIdRaw: string, password: string): Promise<LoginResult> {
  const loginId = loginIdRaw.trim().toLowerCase();
  if (LIVE) {
    const { data: st } = await supabase.rpc("login_status", { p_login_id: loginId });
    if (st?.locked_until) {
      const mins = Math.max(1, Math.ceil((new Date(st.locked_until).getTime() - Date.now()) / 60000));
      return { ok: false, error: `Account locked. Try again in ${mins} min or ask admin to unlock.` };
    }
    const { error } = await supabase.auth.signInWithPassword({ email: toAuthEmail(loginId), password });
    if (error) {
      const { data: f } = await supabase.rpc("login_failed", { p_login_id: loginId });
      if (f?.locked_until) return { ok: false, error: `Too many wrong tries. Account locked for ${LOCK_MINUTES} minutes.` };
      if (typeof f?.tries_left === "number") return { ok: false, error: `Wrong user ID or password (${f.tries_left} tries left)` };
      return { ok: false, error: "Wrong user ID or password" };
    }
    const { data: me, error: e2 } = await supabase.rpc("login_succeeded");
    if (e2 || !me) { await supabase.auth.signOut(); return { ok: false, error: errText(e2) }; }
    if (me.status !== "active") {
      await supabase.auth.signOut();
      return { ok: false, error: me.status === "pending" ? "Account pending. Ask admin to approve." : "Account disabled. Contact admin." };
    }
    const { data: u } = await supabase.auth.getUser();
    return { ok: true, user: { id: u.user!.id, name: "", loginId, team: "", role: me.role, status: "active", password: "", mustChangePassword: !!me.must_change_password, failedTries: 0, lockedUntil: null } };
  }

  const user = state.users.find((u) => u.loginId === loginId);
  if (!user) return { ok: false, error: "Wrong user ID or password" };
  if (user.lockedUntil && user.lockedUntil > Date.now()) {
    const mins = Math.ceil((user.lockedUntil - Date.now()) / 60000);
    return { ok: false, error: `Account locked. Try again in ${mins} min or ask admin to unlock.` };
  }
  if (user.password !== password) {
    const tries = user.failedTries + 1;
    const locked = tries >= MAX_TRIES;
    updateUserRaw(user.id, { failedTries: locked ? 0 : tries, lockedUntil: locked ? Date.now() + LOCK_MINUTES * 60000 : null });
    if (locked) return { ok: false, error: `Too many wrong tries. Account locked for ${LOCK_MINUTES} minutes.` };
    return { ok: false, error: `Wrong user ID or password (${MAX_TRIES - tries} tries left)` };
  }
  if (user.status === "pending") return { ok: false, error: "Account pending. Ask admin to approve." };
  if (user.status === "disabled") return { ok: false, error: "Account disabled. Contact admin." };
  updateUserRaw(user.id, { failedTries: 0, lockedUntil: null });
  set({ ...state, sessionUserId: user.id });
  return { ok: true, user };
}

export async function logout() {
  if (LIVE) await supabase.auth.signOut();
  set({ ...state, sessionUserId: null });
}

export function homeFor(role: Role) {
  return role === "admin" ? "/admin" : role === "lead" ? "/team" : role === "finance" ? "/revenue" : "/today";
}

export type SignupResult = { ok: true; status: UserStatus } | { ok: false; field: string; error: string };

export async function signup(input: { name: string; loginId: string; team: string; password: string; joinCode: string }): Promise<SignupResult> {
  if (!input.name.trim()) return { ok: false, field: "name", error: "Name is required" };
  const idErr = loginIdError(input.loginId);
  if (idErr) return { ok: false, field: "loginId", error: idErr };
  const pErr = passwordError(input.password);
  if (pErr) return { ok: false, field: "password", error: pErr };

  if (LIVE) {
    const { data: codeOk } = await supabase.rpc("check_join_code", { p_code: input.joinCode });
    if (!codeOk) return { ok: false, field: "joinCode", error: "Wrong join code. Ask in the team group." };
    if (await isIdTakenRemote(input.loginId)) return { ok: false, field: "loginId", error: "This user ID is taken" };
    const teamId = extras.signupTeams.find((t) => t.name === input.team)?.id ?? null;
    const { error } = await supabase.auth.signUp({
      email: toAuthEmail(input.loginId), password: input.password,
      options: { data: { name: input.name.trim(), login_id: input.loginId, team_id: teamId, join_code: input.joinCode } },
    });
    if (error) return { ok: false, field: "loginId", error: /already/i.test(error.message) ? "This user ID is taken" : "Could not create account. Check the user ID and join code." };
    await supabase.auth.signOut();
    return { ok: true, status: extras.requireApproval ? "pending" : "active" };
  }

  if (isIdTaken(input.loginId)) return { ok: false, field: "loginId", error: "This user ID is taken" };
  if (input.joinCode !== state.settings.joinCode) return { ok: false, field: "joinCode", error: "Wrong join code. Ask in the team group." };
  const status: UserStatus = state.settings.requireApproval ? "pending" : "active";
  const user: AppUser = {
    id: "u" + Date.now(), name: input.name.trim(), loginId: input.loginId, team: input.team,
    role: "member", status, password: input.password, mustChangePassword: false, failedTries: 0, lockedUntil: null,
  };
  set({ ...state, users: [...state.users, user] });
  return { ok: true, status };
}

export async function changePassword(userId: string, newPassword: string): Promise<string | null> {
  if (LIVE) {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return errText(error);
    return rpc("clear_must_change");
  }
  updateUserRaw(userId, { password: newPassword, mustChangePassword: false });
  return null;
}

// ---------- Admin actions (every action audited, BR-17) ----------
function updateUserRaw(id: string, patch: Partial<AppUser>, entry?: AuditEntry) {
  set({
    ...state,
    users: state.users.map((u) => (u.id === id ? { ...u, ...patch } : u)),
    audit: entry ? [entry, ...state.audit] : state.audit,
  });
}

const activeAdmins = () => state.users.filter((u) => u.role === "admin" && u.status === "active");
const isLastAdmin = (id: string) => {
  const a = activeAdmins();
  return a.length === 1 && a[0].id === id;
};

/** Live: run the RPC, then reload real data. */
async function liveAction(fn: string, args: Record<string, unknown>): Promise<string | null> {
  const err = await rpc(fn, args);
  await refresh();
  return err;
}

export async function adminUpdateUser(id: string, patch: Partial<Pick<AppUser, "name" | "team" | "role" | "loginId">>): Promise<string | null> {
  const u = state.users.find((x) => x.id === id)!;
  const next = { ...u, ...patch };
  if (next.loginId !== u.loginId) {
    const e = loginIdError(next.loginId); if (e) return e;
    if (isIdTaken(next.loginId, id)) return "This user ID is taken";
  }
  if (next.role !== "admin" && isLastAdmin(id)) return "Cannot demote the last active admin";
  if (LIVE) return liveAction("admin_update_user", { p_user: id, p_name: next.name, p_login_id: next.loginId, p_team: teamIdByName(next.team), p_role: next.role });
  updateUserRaw(id, patch, audit("update user", `${u.loginId} → ${JSON.stringify(patch)}`));
  return null;
}
export async function approveUser(id: string): Promise<string | null> {
  if (LIVE) return liveAction("admin_set_status", { p_user: id, p_status: "active" });
  const u = state.users.find((x) => x.id === id)!;
  updateUserRaw(id, { status: "active" }, audit("approve", u.loginId));
  return null;
}
export async function setUserStatus(id: string, status: "active" | "disabled"): Promise<string | null> {
  if (status === "disabled" && isLastAdmin(id)) return "Cannot disable the last active admin";
  if (LIVE) return liveAction("admin_set_status", { p_user: id, p_status: status });
  const u = state.users.find((x) => x.id === id)!;
  updateUserRaw(id, { status }, audit(status === "disabled" ? "disable" : "enable", u.loginId));
  return null;
}
export async function unlockUser(id: string): Promise<string | null> {
  if (LIVE) return liveAction("admin_unlock", { p_user: id });
  const u = state.users.find((x) => x.id === id)!;
  updateUserRaw(id, { lockedUntil: null, failedTries: 0 }, audit("unlock", u.loginId));
  return null;
}
export async function resetPassword(id: string, tempPassword: string): Promise<string | null> {
  const e = passwordError(tempPassword); if (e) return e;
  if (LIVE) return liveAction("admin_reset_password", { p_user: id, p_temp: tempPassword });
  const u = state.users.find((x) => x.id === id)!;
  // Password audit log mein kabhi save nahi hota
  updateUserRaw(id, { password: tempPassword, mustChangePassword: true, lockedUntil: null, failedTries: 0 }, audit("reset password", u.loginId));
  return null;
}

export async function saveSettings(next: Settings): Promise<string | null> {
  if (!LIVE) {
    set({ ...state, settings: next, audit: [audit("update settings", "settings"), ...state.audit] });
    return null;
  }
  const prev = state.settings;
  const errs: string[] = [];
  const add = (e: string | null) => { if (e) errs.push(e); };
  add(await rpc("admin_save_settings", {
    p_join_code: next.joinCode, p_require_approval: next.requireApproval, p_plan: next.planDeadline, p_eod: next.eodDeadline,
    p_goal: next.monthlyRevenueGoal === "" ? null : Number(next.monthlyRevenueGoal),
  }));
  const res = (r: { error: unknown }) => add(r.error ? errText(r.error) : null);
  for (const t of next.teams.filter((x) => !prev.teams.includes(x))) res(await supabase.from("teams").insert({ name: t }));
  for (const t of prev.teams.filter((x) => !next.teams.includes(x))) {
    const r = await supabase.from("teams").delete().eq("name", t);
    if (r.error) errs.push(`Team "${t}" has members, move them first`);
  }
  for (const p of next.projects.filter((x) => !prev.projects.includes(x))) res(await supabase.from("projects").insert({ name: p }));
  for (const p of prev.projects.filter((x) => !next.projects.includes(x))) res(await supabase.from("projects").update({ archived: true }).eq("name", p));
  for (const [stage, w] of Object.entries(next.stageWeights)) {
    if (prev.stageWeights[stage] !== w) res(await supabase.from("stage_weights").update({ weight: w / 100 }).eq("stage", stage));
  }
  const prevDays = prev.holidays.map((h) => h.day);
  const nextDays = next.holidays.map((h) => h.day);
  for (const h of next.holidays.filter((x) => !prevDays.includes(x.day))) res(await supabase.from("holidays").insert(h));
  for (const d of prevDays.filter((x) => !nextDays.includes(x))) res(await supabase.from("holidays").delete().eq("day", d));
  await refresh();
  return errs.length ? errs.join(" · ") : null;
}

export function resetDemoData() { if (!LIVE) set(seed()); }
