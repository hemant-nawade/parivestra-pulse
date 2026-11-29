// Live mode data layer: Supabase se saara data laake app ke shared arrays (data/dummy.ts) mein bhar deta hai.
// Isse har module bina badle real data dikhata hai. Writes har module ke store se hote hain.
import { supabase, LIVE, errText } from "./supabase";
import * as D from "../data/dummy";

type Row = Record<string, any>;

export type LiveExtras = {
  ready: boolean;
  me: Row | null;
  usersRaw: Row[];
  teamRows: { id: string; name: string }[];
  projectRows: { id: string; name: string }[];
  settings: Row | null;
  holidays: { day: string; name: string }[];
  stageWeights: Record<string, number>;
  logsByTask: Record<string, { date: string; pct: number; hours: number }[]>;
  reportsFull: { id: string; userId: string; date: string; status: string; hours: number; mood: number | null; locked: boolean; reviewedBy: string | null; planSubmitted: boolean; eodSubmitted: boolean }[];
  todayPlanTaskIds: string[];
  comments: { id: string; entity: string; entityId: string; userId: string; body: string; at: string }[];
  leaves: { id: string; day: string; type: string; reason: string | null }[];
  audit: { at: string; actor: string; action: string; target: string }[];
  signupTeams: { id: string; name: string }[];
  requireApproval: boolean;
};

export const extras: LiveExtras = {
  ready: false, me: null, usersRaw: [], teamRows: [], projectRows: [], settings: null, holidays: [], stageWeights: {},
  logsByTask: {}, reportsFull: [], todayPlanTaskIds: [], comments: [], leaves: [], audit: [], signupTeams: [], requireApproval: false,
};

export const todayIST = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
export const teamIdByName = (n: string) => extras.teamRows.find((t) => t.name === n)?.id ?? null;
export const projectIdByName = (n: string) => extras.projectRows.find((p) => p.name === n)?.id ?? null;
export const reportIdFor = (userId: string, date: string) => extras.reportsFull.find((r) => r.userId === userId && r.date === date)?.id ?? null;

// ---- stores register a reset so refresh() can reload them
const resets = new Set<() => void>();
export function onRefresh(fn: () => void) { resets.add(fn); }

// ---- global toast (AppShell listens)
export function toast(text: string, bad = false) {
  window.dispatchEvent(new CustomEvent("pulse-toast", { detail: { text, bad } }));
}

/** Fire a remote write after a local (optimistic) change. On failure: toast + reload real data. */
export function persist(p: PromiseLike<{ error: unknown } | string | null>, opts: { refresh?: boolean; ok?: string } = {}) {
  if (!LIVE) return;
  Promise.resolve(p).then(async (res) => {
    const err = typeof res === "string" ? res : res && typeof res === "object" && (res as { error: unknown }).error ? errText((res as { error: unknown }).error) : null;
    if (err) { toast(err, true); await refresh(); return; }
    if (opts.ok) toast(opts.ok);
    if (opts.refresh) await refresh();
  }).catch(async (e) => { toast(errText(e), true); await refresh(); });
}

function replace<T>(arr: T[], next: T[]) { arr.splice(0, arr.length, ...next); }

async function all(table: string, select = "*") {
  const { data, error } = await supabase.from(table).select(select);
  if (error) throw error;
  return (data ?? []) as Row[];
}

/** Load everything this user may see (RLS decides) and hydrate the shared arrays. */
export async function loadSnapshot() {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return false;
  const [users, teams, projects, tasks, logs, reports, revenue, credit, links, deps, depTasks, comments, notifs, holidays, weights, leaves] = await Promise.all([
    all("users"), all("teams"), all("projects"), all("tasks"), all("task_logs"), all("daily_reports"),
    all("revenue_entries"), all("revenue_credit"), all("revenue_links"), all("dependencies"), all("dependency_tasks"),
    all("comments"), supabase.from("notifications").select("*").order("sent_at", { ascending: false }).limit(50).then((r) => r.data ?? []),
    all("holidays"), all("stage_weights"), all("leaves"),
  ]);
  const me = users.find((u) => u.id === uid) ?? null;
  extras.me = me;
  extras.usersRaw = users;
  extras.teamRows = teams.map((t) => ({ id: t.id, name: t.name })).sort((a, b) => a.name.localeCompare(b.name));
  extras.projectRows = projects.filter((p) => !p.archived).map((p) => ({ id: p.id, name: p.name }));
  const teamName = (id: string | null) => teams.find((t) => t.id === id)?.name ?? "—";
  const projName = (id: string | null) => projects.find((p) => p.id === id)?.name ?? "General";
  const reportDate: Record<string, string> = Object.fromEntries(reports.map((r) => [r.id, r.report_date]));

  // logs per task (with dates)
  const byTask: LiveExtras["logsByTask"] = {};
  for (const l of logs) {
    (byTask[l.task_id] ??= []).push({ date: reportDate[l.report_id] ?? "", pct: l.pct_done ?? 0, hours: Number(l.hours ?? 0) });
  }
  Object.values(byTask).forEach((a) => a.sort((x, y) => x.date.localeCompare(y.date)));
  extras.logsByTask = byTask;

  replace(D.teams as string[], extras.teamRows.map((t) => t.name));
  replace(D.projects as string[], extras.projectRows.map((p) => p.name));
  replace(D.users as any[], users.map((u) => ({ id: u.id, name: u.name, loginId: u.login_id, team: teamName(u.team_id), role: u.role, status: u.status })));
  if (me) Object.assign(D.currentUser as any, { id: me.id, name: me.name, loginId: me.login_id, team: teamName(me.team_id), role: me.role, status: me.status });

  replace(D.tasks as any[], tasks.map((t) => {
    const ls = byTask[t.id] ?? [];
    const last = ls[ls.length - 1];
    return {
      id: t.id, title: t.title, description: t.description ?? "", project: projName(t.project_id), ownerId: t.owner_id, status: t.status,
      pct: t.status === "done" ? 100 : last?.pct ?? 0, hours: ls.reduce((s, l) => s + l.hours, 0),
      impactSuggested: t.impact_suggested, impactConfirmed: t.impact_confirmed, impactNote: t.impact_note ?? "", proofUrl: t.proof_url ?? "",
      date: last?.date || String(t.created_at).slice(0, 10), unplanned: t.unplanned,
    };
  }));

  const hoursByReport: Record<string, number> = {};
  for (const l of logs) hoursByReport[l.report_id] = (hoursByReport[l.report_id] ?? 0) + Number(l.hours ?? 0);
  extras.reportsFull = reports.map((r) => ({
    id: r.id, userId: r.user_id, date: r.report_date, status: r.status, hours: hoursByReport[r.id] ?? 0, mood: r.mood,
    locked: r.locked, reviewedBy: r.reviewed_by, planSubmitted: !!r.plan_submitted_at, eodSubmitted: !!r.eod_submitted_at,
  }));
  const today = todayIST();
  const myToday = reports.find((r) => r.user_id === uid && r.report_date === today);
  extras.todayPlanTaskIds = myToday ? logs.filter((l) => l.report_id === myToday.id).map((l) => l.task_id) : [];
  replace(D.dailyReports as any[], extras.reportsFull.map((r) => ({ userId: r.userId, date: r.date, status: r.status, mood: r.mood, hours: r.hours })));

  replace(D.revenueEntries as any[], revenue.map((e) => ({
    id: e.id, type: e.type, client: e.client ?? "", partner: e.partner ?? "", amount: Number(e.amount), stage: e.stage ?? "lead",
    confidence: e.confidence, createdBy: e.created_by, proofUrl: e.proof_url ?? "", recurring: e.recurring, lostReason: e.lost_reason ?? "",
    createdAt: e.created_at, confirmedBy: e.confirmed_by, confirmedAt: e.confirmed_at,
    linkedTasks: links.filter((l) => l.revenue_id === e.id).map((l) => l.task_id),
    split: credit.filter((c) => c.revenue_id === e.id).map((c) => ({ userId: c.user_id, pct: c.share_pct })),
  })));

  replace(D.dependencies as any[], deps.map((d) => ({
    id: d.id, title: d.title, details: d.details ?? "", raisedBy: d.raised_by, ownerId: d.owner_id, externalParty: d.external_party ?? "",
    priority: d.priority, neededBy: d.needed_by, status: d.status, raisedAt: d.raised_at, acknowledgedAt: d.acknowledged_at,
    resolvedAt: d.resolved_at, resolutionNote: d.resolution_note ?? "",
    linkedTasks: depTasks.filter((x) => x.dependency_id === d.id).map((x) => x.task_id),
  })));

  extras.comments = comments.filter((c) => c.entity === "task" || c.entity === "dependency")
    .map((c) => ({ id: c.id, entity: c.entity, entityId: c.entity_id, userId: c.user_id, body: c.body, at: c.created_at }));
  replace(D.notifications as any[], (notifs as Row[]).map((n) => ({ id: String(n.id), text: n.body ?? n.template, link: n.link ?? "/", read: !!n.read_at })));
  extras.holidays = holidays.map((h) => ({ day: h.day, name: h.name ?? "Holiday" }));
  extras.stageWeights = Object.fromEntries(weights.map((w) => [w.stage, Math.round(Number(w.weight) * 100)]));
  extras.leaves = leaves.filter((l) => l.user_id === uid).map((l) => ({ id: l.id, day: l.day, type: l.type, reason: l.reason }));

  if (me?.role === "admin") {
    const [{ data: s }, { data: a }] = await Promise.all([
      supabase.from("settings").select("*").maybeSingle(),
      supabase.from("audit_log").select("*").order("at", { ascending: false }).limit(50),
    ]);
    extras.settings = s ?? null;
    const login = (id: string | null) => users.find((u) => u.id === id)?.login_id ?? "system";
    extras.audit = (a ?? []).map((x: Row) => ({
      at: new Date(x.at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }), actor: login(x.actor), action: String(x.action).replace(/_/g, " "),
      target: x.entity === "user" ? login(x.entity_id) : x.entity ?? "",
    }));
  }
  extras.ready = true;
  return true;
}

export async function loadSignupOptions() {
  const { data } = await supabase.rpc("signup_options");
  extras.signupTeams = (data?.teams ?? []) as { id: string; name: string }[];
  extras.requireApproval = !!data?.require_approval;
}

let refreshing: Promise<void> | null = null;
export function refresh(): Promise<void> {
  if (!LIVE) return Promise.resolve();
  refreshing ??= loadSnapshot().then(() => { resets.forEach((r) => r()); }).finally(() => { refreshing = null; });
  return refreshing;
}

/** App start: session ho toh data load, warna signup ke options. */
export async function bootstrapLive() {
  if (!LIVE) return;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      const ok = await loadSnapshot();
      if (!ok || !extras.me || extras.me.status !== "active") { await supabase.auth.signOut(); extras.me = null; }
    }
    if (!extras.me) await loadSignupOptions();
  } catch (e) {
    console.error("Pulse live bootstrap failed", e);
  }
}
