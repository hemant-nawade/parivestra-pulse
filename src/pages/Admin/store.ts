// Owner: Member 2 — Login + Admin ka shared dummy store.
// Abhi data browser ke localStorage mein save hota hai. Baad mein ye Supabase se aayega.
import { useSyncExternalStore } from "react";
import { users as seedUsers, teams as seedTeams, projects as seedProjects, type Role } from "../../data/dummy";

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

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as State;
  } catch { /* ignore */ }
  return seed();
}

let state: State = load();
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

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
export const isIdTaken = (id: string, exceptUserId?: string) =>
  state.users.some((u) => u.loginId === id && u.id !== exceptUserId);

// ---------- Auth ----------
export function login(loginIdRaw: string, password: string): { ok: true; user: AppUser } | { ok: false; error: string } {
  const loginId = loginIdRaw.trim().toLowerCase();
  const user = state.users.find((u) => u.loginId === loginId);
  if (!user) return { ok: false, error: "Wrong user ID or password" };

  if (user.lockedUntil && user.lockedUntil > Date.now()) {
    const mins = Math.ceil((user.lockedUntil - Date.now()) / 60000);
    return { ok: false, error: `Account locked. Try again in ${mins} min or ask admin to unlock.` };
  }
  if (user.password !== password) {
    const tries = user.failedTries + 1;
    const locked = tries >= MAX_TRIES;
    updateUserRaw(user.id, {
      failedTries: locked ? 0 : tries,
      lockedUntil: locked ? Date.now() + LOCK_MINUTES * 60000 : null,
    });
    if (locked) return { ok: false, error: `Too many wrong tries. Account locked for ${LOCK_MINUTES} minutes.` };
    return { ok: false, error: `Wrong user ID or password (${MAX_TRIES - tries} tries left)` };
  }
  if (user.status === "pending") return { ok: false, error: "Account pending. Ask admin to approve." };
  if (user.status === "disabled") return { ok: false, error: "Account disabled. Contact admin." };

  updateUserRaw(user.id, { failedTries: 0, lockedUntil: null });
  set({ ...state, sessionUserId: user.id });
  return { ok: true, user };
}

export function logout() { set({ ...state, sessionUserId: null }); }

export function homeFor(role: Role) {
  return role === "admin" ? "/admin" : role === "lead" ? "/team" : role === "finance" ? "/revenue" : "/today";
}

export function signup(input: { name: string; loginId: string; team: string; password: string; joinCode: string }):
  { ok: true; status: UserStatus } | { ok: false; field: string; error: string } {
  if (!input.name.trim()) return { ok: false, field: "name", error: "Name is required" };
  const idErr = loginIdError(input.loginId);
  if (idErr) return { ok: false, field: "loginId", error: idErr };
  if (isIdTaken(input.loginId)) return { ok: false, field: "loginId", error: "This user ID is taken" };
  const pErr = passwordError(input.password);
  if (pErr) return { ok: false, field: "password", error: pErr };
  if (input.joinCode !== state.settings.joinCode) return { ok: false, field: "joinCode", error: "Wrong join code. Ask in the team group." };

  const status: UserStatus = state.settings.requireApproval ? "pending" : "active";
  const user: AppUser = {
    id: "u" + Date.now(), name: input.name.trim(), loginId: input.loginId, team: input.team,
    role: "member", status, password: input.password, mustChangePassword: false, failedTries: 0, lockedUntil: null,
  };
  set({ ...state, users: [...state.users, user] });
  return { ok: true, status };
}

export function changePassword(userId: string, newPassword: string) {
  updateUserRaw(userId, { password: newPassword, mustChangePassword: false });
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

export function adminUpdateUser(id: string, patch: Partial<Pick<AppUser, "name" | "team" | "role" | "loginId">>): string | null {
  const u = state.users.find((x) => x.id === id)!;
  if (patch.loginId !== undefined && patch.loginId !== u.loginId) {
    const e = loginIdError(patch.loginId); if (e) return e;
    if (isIdTaken(patch.loginId, id)) return "This user ID is taken";
  }
  if (patch.role && patch.role !== "admin" && isLastAdmin(id)) return "Cannot demote the last active admin";
  updateUserRaw(id, patch, audit("update user", `${u.loginId} → ${JSON.stringify(patch)}`));
  return null;
}
export function approveUser(id: string) {
  const u = state.users.find((x) => x.id === id)!;
  updateUserRaw(id, { status: "active" }, audit("approve", u.loginId));
}
export function setUserStatus(id: string, status: "active" | "disabled"): string | null {
  const u = state.users.find((x) => x.id === id)!;
  if (status === "disabled" && isLastAdmin(id)) return "Cannot disable the last active admin";
  updateUserRaw(id, { status }, audit(status === "disabled" ? "disable" : "enable", u.loginId));
  return null;
}
export function unlockUser(id: string) {
  const u = state.users.find((x) => x.id === id)!;
  updateUserRaw(id, { lockedUntil: null, failedTries: 0 }, audit("unlock", u.loginId));
}
export function resetPassword(id: string, tempPassword: string): string | null {
  const e = passwordError(tempPassword); if (e) return e;
  const u = state.users.find((x) => x.id === id)!;
  // Password audit log mein kabhi save nahi hota
  updateUserRaw(id, { password: tempPassword, mustChangePassword: true, lockedUntil: null, failedTries: 0 },
    audit("reset password", u.loginId));
  return null;
}
export function saveSettings(next: Settings) {
  set({ ...state, settings: next, audit: [audit("update settings", "settings"), ...state.audit] });
}
export function resetDemoData() { set(seed()); }
