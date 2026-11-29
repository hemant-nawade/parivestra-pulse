// Owner: Member 4 — Tasks / Impact / Review / Dependencies local store.
//
// Supabase abhi ready nahi hai, isliye ye ek chhota in-memory store hai jo
// src/data/dummy.ts se seed hota hai. Teeno pages (Tasks, Review, Dependencies)
// isi store ko share karte hain, taaki Review mein confirm karo toh Tasks mein turant dikhe.
//
// Supabase aane par sirf is file ke "actions" ko RPC calls se replace karna hai
// (confirm_impact, ack_dependency, resolve_dependency, unlock_report ...). Pages nahi badlenge.
import { useSyncExternalStore } from "react";
import {
  tasks as seedTasks,
  dependencies as seedDeps,
  dailyReports as seedReports,
  users,
  currentUser,
  type Role,
  type TaskStatus,
} from "../../data/dummy";
import { LIVE, supabase, rpc } from "../../lib/supabase";
import { extras, persist, onRefresh, reportIdFor } from "../../lib/live";

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type DepStatus = "open" | "acknowledged" | "in_progress" | "resolved" | "wont_do";
export type Priority = "P1" | "P2" | "P3";
export type ReportStatus = "pending" | "on_time" | "late" | "missed" | "leave";

export interface TaskRow {
  id: string;
  title: string;
  description: string;
  project: string;
  ownerId: string;
  status: TaskStatus;
  pct: number;
  hours: number;
  impactSuggested: number | null;
  impactConfirmed: number | null;
  impactNote: string;
  proofUrl: string;
  /** Last report day this task moved (YYYY-MM-DD, IST). Used by the date filter. */
  date: string;
}

export interface TaskLog { date: string; pct: number; hours: number }

export interface DepRow {
  id: string;
  title: string;
  details: string;
  priority: Priority;
  raisedBy: string;
  /** Internal owner. null when the blocker is with an external party. */
  ownerId: string | null;
  externalParty: string;
  neededBy: string; // YYYY-MM-DD
  status: DepStatus;
  linkedTasks: string[];
  raisedAt: string; // ISO timestamp
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  resolutionNote: string;
}

export interface CommentRow {
  id: string;
  entity: "task" | "dependency";
  entityId: string;
  userId: string;
  body: string;
  at: string; // ISO
}

export interface AuditRow {
  id: number;
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  before: unknown;
  after: unknown;
  at: string;
}

export interface ReportRow {
  userId: string;
  date: string;
  status: ReportStatus;
  hours: number;
  locked: boolean;
  reviewedBy: string | null;
  reviewComment: string;
}

interface State {
  actingUserId: string;
  tasks: TaskRow[];
  logs: Record<string, TaskLog[]>;
  deps: DepRow[];
  comments: CommentRow[];
  audit: AuditRow[];
  reports: ReportRow[];
}

/* ------------------------------------------------------------------ */
/* Dates (BR-01: always IST)                                           */
/* ------------------------------------------------------------------ */

export const todayIST = (): string =>
  new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / 86_400_000);

/** "2026-11-27" -> "27 Nov". Users never see ISO dates. */
export function fmtDate(date: string): string {
  if (!date) return "—";
  return new Date(date + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata",
  });
}

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */

const seedLogs: Record<string, TaskLog[]> = {
  t1: [{ date: "2026-11-26", pct: 60, hours: 2 }, { date: "2026-11-27", pct: 100, hours: 1 }],
  t2: [{ date: "2026-11-28", pct: 50, hours: 1 }],
  t3: [{ date: "2026-11-27", pct: 10, hours: 0.5 }, { date: "2026-11-28", pct: 30, hours: 1.5 }],
  t4: [],
  t5: [{ date: "2026-11-28", pct: 100, hours: 1.5 }],
};

const seedTaskDates: Record<string, string> = {
  t1: "2026-11-27", t2: "2026-11-28", t3: "2026-11-28", t4: "2026-11-29", t5: "2026-11-28",
};

const seedDescriptions: Record<string, string> = {
  t1: "Pulse marketing landing page: hero, pricing and signup CTA.",
  t2: "Discovery call with the Lazada team about the AI Factory pilot.",
  t3: "Edit and colour-grade course video 3. Waiting on images from design.",
  t4: "First draft of the MoU for the Nashik school partnership.",
  t5: "Generate and store API keys for the mobile app.",
};

const seedRaised: Record<string, { at: string; ack: string | null; resolved: string | null; note: string; details: string }> = {
  d1: { at: "2026-11-26T10:30:00+05:30", ack: null, resolved: null, note: "", details: "Need production API keys to unblock the video upload flow." },
  d2: { at: "2026-11-27T11:00:00+05:30", ack: "2026-11-27T15:00:00+05:30", resolved: null, note: "", details: "Admin sign-off on the MoU wording before sending to the school." },
  d3: { at: "2026-11-27T12:00:00+05:30", ack: "2026-11-27T13:00:00+05:30", resolved: null, note: "", details: "Upload raw course videos to the shared drive." },
  d4: { at: "2026-11-22T10:00:00+05:30", ack: "2026-11-22T12:00:00+05:30", resolved: "2026-11-24T17:00:00+05:30", note: "Copy shared in the content doc.", details: "Final copy for the landing page hero and pricing." },
};

const seedReportsRows: ReportRow[] = seedReports.map((r) => ({
  userId: r.userId,
  date: r.date,
  status: r.status as ReportStatus,
  hours: r.hours,
  locked: r.status === "missed",
  reviewedBy: null,
  reviewComment: "",
}));

/** Live mode: Supabase se aaya data (lib/live.ts) isi store ke shape mein. */
function liveState(): State {
  type LiveTask = TaskRow & { description?: string; impactNote?: string; date?: string };
  type LiveDep = DepRow;
  return {
    actingUserId: currentUser.id,
    tasks: (seedTasks as unknown as LiveTask[]).map((t) => ({
      id: t.id, title: t.title, description: t.description ?? "", project: t.project, ownerId: t.ownerId, status: t.status,
      pct: t.pct, hours: t.hours, impactSuggested: t.impactSuggested, impactConfirmed: t.impactConfirmed,
      impactNote: t.impactNote ?? "", proofUrl: t.proofUrl ?? "", date: t.date ?? todayIST(),
    })),
    logs: structuredClone(extras.logsByTask),
    deps: (seedDeps as unknown as LiveDep[]).map((d) => ({ ...d, linkedTasks: [...d.linkedTasks] })),
    comments: extras.comments.map((c) => ({ ...c, entity: c.entity as "task" | "dependency" })),
    audit: [],
    reports: extras.reportsFull.map((r) => ({
      userId: r.userId, date: r.date, status: r.status as ReportStatus, hours: r.hours, locked: r.locked, reviewedBy: r.reviewedBy, reviewComment: "",
    })),
  };
}

function initialState(): State {
  if (LIVE) return liveState();
  return {
    actingUserId: currentUser.id,
    tasks: seedTasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: seedDescriptions[t.id] ?? "",
      project: t.project,
      ownerId: t.ownerId,
      status: t.status,
      pct: t.pct,
      hours: t.hours,
      impactSuggested: t.impactSuggested,
      impactConfirmed: t.impactConfirmed,
      impactNote: t.id === "t5" ? "Scope was bigger than suggested." : "",
      proofUrl: t.proofUrl,
      date: seedTaskDates[t.id] ?? todayIST(),
    })),
    logs: structuredClone(seedLogs),
    deps: seedDeps.map((d) => {
      const x = seedRaised[d.id];
      return {
        id: d.id,
        title: d.title,
        details: x?.details ?? "",
        priority: d.priority as Priority,
        raisedBy: d.raisedBy,
        ownerId: d.ownerId,
        externalParty: "",
        neededBy: d.neededBy,
        status: d.status as DepStatus,
        linkedTasks: [...d.linkedTasks],
        raisedAt: x?.at ?? new Date().toISOString(),
        acknowledgedAt: x?.ack ?? null,
        resolvedAt: x?.resolved ?? null,
        resolutionNote: x?.note ?? "",
      };
    }),
    comments: [
      { id: "c1", entity: "task", entityId: "t3", userId: "u2", body: "Pinged design for the images. Will update here.", at: "2026-11-28T16:10:00+05:30" },
    ],
    audit: [],
    reports: seedReportsRows,
  };
}

/* ------------------------------------------------------------------ */
/* Store plumbing                                                      */
/* ------------------------------------------------------------------ */

let state: State = initialState();
const listeners = new Set<() => void>();
let auditSeq = 1;
let idSeq = 100;

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function useStore(): State {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => state,
  );
}

/** Tests ke liye. Live mode mein refresh ke baad bhi yahi chalta hai. */
export function resetStore() { state = initialState(); listeners.forEach((l) => l()); }
onRefresh(() => { if (LIVE) resetStore(); });

function writeAudit(action: string, entity: string, entityId: string, before: unknown, after: unknown): AuditRow[] {
  // BR-17: every confirm / unlock / role change writes to audit_log.
  return [...state.audit, { id: auditSeq++, actor: state.actingUserId, action, entity, entityId, before, after, at: new Date().toISOString() }];
}

/* ------------------------------------------------------------------ */
/* Selectors and rules                                                 */
/* ------------------------------------------------------------------ */

export const userById = (id: string | null | undefined) => users.find((u) => u.id === id);
export const nameOf = (id: string | null | undefined) => userById(id)?.name ?? "Unknown";
export const effectiveImpact = (t: Pick<TaskRow, "impactConfirmed" | "impactSuggested">) =>
  t.impactConfirmed ?? t.impactSuggested; // PRD: effective = confirmed ?? suggested

export function actingUser(s: State) {
  return userById(s.actingUserId) ?? currentUser;
}

export const isAdmin = (role: Role) => role === "admin";

/** BR-08: only the lead of the owner's team, or admin, can confirm. */
export function canConfirmImpact(s: State, task: TaskRow): boolean {
  const me = actingUser(s);
  if (me.role === "admin") return true;
  const owner = userById(task.ownerId);
  return me.role === "lead" && !!owner && owner.team === me.team;
}

/** BR-15 visibility for tasks. Member: own. Lead: own team. Admin: all. Finance: revenue only. */
export function visibleTasks(s: State): TaskRow[] {
  const me = actingUser(s);
  if (me.role === "admin") return s.tasks;
  if (me.role === "lead") return s.tasks.filter((t) => userById(t.ownerId)?.team === me.team);
  if (me.role === "member") return s.tasks.filter((t) => t.ownerId === me.id);
  return [];
}

export function visibleDeps(s: State): DepRow[] {
  const me = actingUser(s);
  if (me.role === "admin") return s.deps;
  if (me.role === "finance") return [];
  if (me.role === "lead") {
    return s.deps.filter((d) => userById(d.raisedBy)?.team === me.team || userById(d.ownerId)?.team === me.team);
  }
  return s.deps.filter((d) => d.raisedBy === me.id || d.ownerId === me.id);
}

export const isOpenDep = (d: DepRow) => d.status !== "resolved" && d.status !== "wont_do";

/** BR-06: a task linked to an open dependency shows as blocked. */
export function blockingDeps(s: State, taskId: string): DepRow[] {
  return s.deps.filter((d) => isOpenDep(d) && d.linkedTasks.includes(taskId));
}

export function displayStatus(s: State, t: TaskRow): TaskStatus {
  if (t.status === "done" || t.status === "dropped") return t.status;
  return blockingDeps(s, t.id).length ? "blocked" : t.status;
}

/** BR-07: points = effective_impact × (pct_done − previous pct_done) ÷ 100, floor 0. */
export function taskPoints(s: State, t: TaskRow): number {
  const eff = effectiveImpact(t);
  if (!eff) return 0;
  const logs = [...(s.logs[t.id] ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  let prev = 0;
  let total = 0;
  for (const l of logs) {
    total += Math.max(0, (eff * (l.pct - prev)) / 100);
    prev = l.pct;
  }
  return Math.round(total * 100) / 100;
}

/** BR-13: default needed_by is P1 +1 day, P2 +3, P3 +7. Max +14 days. */
export const SLA_DAYS: Record<Priority, number> = { P1: 1, P2: 3, P3: 7 };
export const MAX_NEEDED_BY_DAYS = 14;
export const defaultNeededBy = (p: Priority, from = todayIST()) => addDays(from, SLA_DAYS[p]);

/**
 * BR-14 escalation level, derived for display (the hourly cron in Supabase sends the alerts, once per level).
 * L1: not acknowledged within 24 h -> remind owner
 * L2: past needed_by -> owner's lead
 * L3: P1 and 2 days past needed_by -> admin
 */
export function escalationLevel(d: DepRow, now = new Date()): 0 | 1 | 2 | 3 {
  if (!isOpenDep(d)) return 0;
  const today = todayIST();
  let level: 0 | 1 | 2 | 3 = 0;
  if (!d.acknowledgedAt && now.getTime() - Date.parse(d.raisedAt) > 24 * 3_600_000) level = 1;
  if (today > d.neededBy) level = 2;
  if (d.priority === "P1" && daysBetween(d.neededBy, today) >= 2) level = 3;
  return level;
}

export const daysOverdue = (d: DepRow): number =>
  isOpenDep(d) ? Math.max(0, daysBetween(d.neededBy, todayIST())) : 0;

export const isHttpUrl = (v: string) => {
  try { const u = new URL(v); return u.protocol === "http:" || u.protocol === "https:"; } catch { return false; }
};

/* ------------------------------------------------------------------ */
/* Actions. Each returns an error message (BR text) or null on success. */
/* ------------------------------------------------------------------ */

export function setActingUser(id: string) { set({ actingUserId: id }); }

const patchTask = (id: string, patch: Partial<TaskRow>) =>
  state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t));

/** FR-21: member suggests impact 1-5 on own task (until the lead confirms it). */
export function suggestImpact(taskId: string, score: number): string | null {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return "Task not found.";
  if (t.ownerId !== state.actingUserId) return "Only the task owner can suggest an impact score.";
  if (t.impactConfirmed !== null) return "Impact is already confirmed by your lead.";
  if (!Number.isInteger(score) || score < 1 || score > 5) return "Impact score must be between 1 and 5.";
  set({ tasks: patchTask(taskId, { impactSuggested: score }) });
  persist(supabase?.from("tasks").update({ impact_suggested: score }).eq("id", taskId));
  return null;
}

/** BR-08: confirm impact. Changing the score needs a note; the old value goes to audit_log. */
export function confirmImpact(taskId: string, score: number, note: string): string | null {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return "Task not found.";
  if (!canConfirmImpact(state, t)) return "BR-08: only the lead of the owner's team or admin can confirm impact.";
  if (!Number.isInteger(score) || score < 1 || score > 5) return "Impact score must be between 1 and 5.";
  const before = effectiveImpact(t);
  const changed = before !== null && score !== before;
  if (changed && !note.trim()) return "BR-08: add a note when you change the score.";
  set({
    tasks: patchTask(taskId, { impactConfirmed: score, impactNote: note.trim() }),
    audit: writeAudit("confirm_impact", "task", taskId, { impact: before }, { impact: score, note: note.trim() }),
  });
  persist(rpc("confirm_impact", { p_task: taskId, p_score: score, p_note: note.trim() || null }));
  return null;
}

/** BR-05: impact >= 3 and done needs proof_url (http/https). */
export function setProof(taskId: string, url: string): string | null {
  const t = state.tasks.find((x) => x.id === taskId);
  if (!t) return "Task not found.";
  const me = actingUser(state);
  if (t.ownerId !== me.id && !canConfirmImpact(state, t)) return "Only the owner or lead can add proof.";
  if (url && !isHttpUrl(url)) return "Proof link must start with http:// or https://";
  set({ tasks: patchTask(taskId, { proofUrl: url.trim() }) });
  persist(supabase?.from("tasks").update({ proof_url: url.trim() || null }).eq("id", taskId));
  return null;
}

export const needsProof = (t: TaskRow) => t.status === "done" && (effectiveImpact(t) ?? 0) >= 3 && !t.proofUrl;

/** FR-22 comments on tasks and dependencies. */
export function addComment(entity: "task" | "dependency", entityId: string, body: string): string | null {
  if (!body.trim()) return "Write a comment first.";
  set({ comments: [...state.comments, { id: "c" + idSeq++, entity, entityId, userId: state.actingUserId, body: body.trim(), at: new Date().toISOString() }] });
  persist(supabase?.from("comments").insert({ entity, entity_id: entityId, user_id: state.actingUserId, body: body.trim() }), { refresh: true });
  return null;
}

export interface RaiseInput {
  title: string;
  details: string;
  priority: Priority;
  ownerKind: "person" | "external";
  ownerId: string;
  externalParty: string;
  neededBy: string;
  linkedTasks: string[];
}

/** FR-40 + BR-13. */
export function raiseDependency(input: RaiseInput): string | null {
  const today = todayIST();
  if (!input.title.trim()) return "Give the blocker a short title.";
  if (input.ownerKind === "person" && !input.ownerId) return "Choose who owns this blocker.";
  if (input.ownerKind === "person" && input.ownerId === state.actingUserId) return "You cannot raise a blocker on yourself.";
  if (input.ownerKind === "external" && !input.externalParty.trim()) return "Add the external party's name.";
  if (!input.neededBy) return "Pick a needed-by date.";
  if (input.neededBy < today) return "Needed-by cannot be in the past.";
  if (daysBetween(today, input.neededBy) > MAX_NEEDED_BY_DAYS) return `BR-13: needed-by cannot be more than ${MAX_NEEDED_BY_DAYS} days from today.`;
  const dep: DepRow = {
    id: "d" + idSeq++,
    title: input.title.trim(),
    details: input.details.trim(),
    priority: input.priority,
    raisedBy: state.actingUserId,
    ownerId: input.ownerKind === "person" ? input.ownerId : null,
    externalParty: input.ownerKind === "external" ? input.externalParty.trim() : "",
    neededBy: input.neededBy,
    status: "open",
    linkedTasks: input.linkedTasks,
    raisedAt: new Date().toISOString(),
    acknowledgedAt: null,
    resolvedAt: null,
    resolutionNote: "",
  };
  set({ deps: [dep, ...state.deps] });
  persist(rpc("raise_dependency", { payload: {
    title: dep.title, details: dep.details || null, priority: dep.priority, needed_by: dep.neededBy, task_ids: dep.linkedTasks,
    ...(dep.ownerId ? { owner_id: dep.ownerId } : { external_party: dep.externalParty }),
  } }), { refresh: true, ok: "Blocker raised. The owner is notified." });
  return null;
}

/** Who may move a dependency along: its owner (or admin). Raiser may close as won't-do if no owner (external). */
export function canActOnDep(s: State, d: DepRow): boolean {
  const me = actingUser(s);
  if (me.role === "admin") return true;
  if (d.ownerId) return d.ownerId === me.id;
  return d.raisedBy === me.id; // external party: the raiser tracks it
}

const patchDep = (id: string, patch: Partial<DepRow>) => state.deps.map((d) => (d.id === id ? { ...d, ...patch } : d));

/** FR-41: open -> acknowledged -> in_progress -> resolved | wont_do. */
export function advanceDependency(id: string, to: "acknowledged" | "in_progress" | "resolved" | "wont_do", note = ""): string | null {
  const d = state.deps.find((x) => x.id === id);
  if (!d) return "Blocker not found.";
  if (!canActOnDep(state, d)) return "Only the blocker's owner can update it.";
  if (!isOpenDep(d)) return "This blocker is already closed.";
  if ((to === "resolved" || to === "wont_do") && !note.trim()) return "Add a resolution note.";
  const now = new Date().toISOString();
  const patch: Partial<DepRow> = { status: to };
  if (to === "acknowledged" || (to === "in_progress" && !d.acknowledgedAt)) patch.acknowledgedAt = now;
  if (to === "resolved" || to === "wont_do") { patch.resolvedAt = now; patch.resolutionNote = note.trim(); }
  const deps = patchDep(id, patch);
  let tasks = state.tasks;
  if (to === "resolved" || to === "wont_do") {
    // BR-06: closing the blocker frees its linked tasks, unless another open blocker still holds them.
    tasks = tasks.map((t) =>
      d.linkedTasks.includes(t.id) && t.status === "blocked" &&
      !deps.some((x) => isOpenDep(x) && x.linkedTasks.includes(t.id))
        ? { ...t, status: "in_progress" as TaskStatus }
        : t,
    );
  }
  set({ deps, tasks });
  persist(to === "acknowledged" || to === "in_progress"
    ? rpc("ack_dependency", { p_id: id, p_status: to })
    : rpc("resolve_dependency", { p_id: id, p_note: note.trim(), p_wont_do: to === "wont_do" }), { refresh: true });
  return null;
}

/** BR-16: leads can unlock a locked report with a comment (audited). */
export function unlockReport(userId: string, date: string, reason: string): string | null {
  const me = actingUser(state);
  const owner = userById(userId);
  if (!(me.role === "admin" || (me.role === "lead" && owner?.team === me.team))) return "Only the team lead can unlock a report.";
  if (!reason.trim()) return "BR-16: add a comment to unlock the report.";
  set({
    reports: state.reports.map((r) => (r.userId === userId && r.date === date ? { ...r, locked: false } : r)),
    audit: writeAudit("unlock_report", "report", `${userId}:${date}`, { locked: true }, { locked: false, reason: reason.trim() }),
  });
  if (LIVE) persist(rpc("unlock_report", { p_report: reportIdFor(userId, date), p_reason: reason.trim() }));
  return null;
}

/** review_report: sets reviewed_by and adds a comment. */
export function reviewReport(userId: string, date: string, comment: string): string | null {
  const me = actingUser(state);
  const owner = userById(userId);
  if (!(me.role === "admin" || (me.role === "lead" && owner?.team === me.team))) return "Only the team lead can review a report.";
  set({ reports: state.reports.map((r) => (r.userId === userId && r.date === date ? { ...r, reviewedBy: me.id, reviewComment: comment.trim() } : r)) });
  if (LIVE) persist(rpc("review_report", { p_report: reportIdFor(userId, date), p_comment: comment.trim() || null }));
  return null;
}

export function visibleReports(s: State): ReportRow[] {
  const me = actingUser(s);
  if (me.role === "admin") return s.reports;
  if (me.role === "lead") return s.reports.filter((r) => userById(r.userId)?.team === me.team);
  return [];
}
