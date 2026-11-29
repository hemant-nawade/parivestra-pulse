// Revenue module ka local store (FR-30 to FR-33, BR-09 to BR-12).
// Supabase aane par in functions ko RPC se replace karna hai:
// set_revenue_credit, confirm_revenue, move_stage.
import { useSyncExternalStore } from "react";
import { revenueEntries as seed, tasks, users, currentUser, type Role } from "../../data/dummy";
import { LIVE, supabase, errText, rpc } from "../../lib/supabase";
import { persist, refresh, onRefresh, toast } from "../../lib/live";

export type RevType = "earned" | "pipeline" | "at_risk" | "cost_saved";
export type Stage = "lead" | "demo" | "proposal" | "negotiation" | "won" | "lost";
export type Confidence = "confirmed" | "likely" | "estimated";
export type Credit = { userId: string; pct: number };
export type Entry = {
  id: string; type: RevType; client: string; partner: string; amount: number; recurring: "one_time" | "monthly";
  stage: Stage; confidence: Confidence; proofUrl: string; lostReason: string;
  createdBy: string; createdAt: string; confirmedBy: string | null; confirmedAt: string | null;
  linkedTasks: string[]; split: Credit[];
};

export const STAGES: Stage[] = ["lead", "demo", "proposal", "negotiation", "won", "lost"];
export const STAGE_WEIGHT: Record<Stage, number> = { lead: 0.1, demo: 0.25, proposal: 0.5, negotiation: 0.75, won: 1, lost: 0 };
export const TYPE_LABEL: Record<RevType, string> = { earned: "Earned", pipeline: "Pipeline", at_risk: "At risk", cost_saved: "Cost saved" };

const KEY = "pulse-revenue-v1";
const normStage = (s: string): Stage => (STAGES.includes(s as Stage) ? (s as Stage) : s === "qualified" ? "demo" : "lead");

type Live = Partial<Entry> & { partner?: string; proofUrl?: string; recurring?: "one_time" | "monthly"; lostReason?: string; createdAt?: string; confirmedBy?: string | null; confirmedAt?: string | null };

function initial(): Entry[] {
  if (LIVE) {
    return (seed as unknown as (Entry & Live)[]).map((r) => ({
      id: r.id, type: r.type, client: r.client, partner: r.partner ?? "", amount: r.amount, recurring: r.recurring ?? "one_time",
      stage: normStage(r.stage), confidence: r.confidence, proofUrl: r.proofUrl ?? "", lostReason: r.lostReason ?? "",
      createdBy: r.createdBy, createdAt: r.createdAt ?? new Date().toISOString(), confirmedBy: r.confirmedBy ?? null, confirmedAt: r.confirmedAt ?? null,
      linkedTasks: r.linkedTasks ?? [], split: r.split ?? [],
    }));
  }
  const partners: Record<string, string> = { r1: "Lazada (AM + Avatarz)", r2: "Hyzzo (Coupons)", r3: "Myntra", r4: "Shopsy" };
  return seed.map((r, i) => ({
    id: r.id, type: r.type as RevType, client: r.client, partner: partners[r.id] ?? "", amount: r.amount, recurring: "one_time",
    stage: normStage(r.stage), confidence: (r.confidence === "possible" ? "estimated" : r.confidence) as Confidence,
    proofUrl: r.confidence === "confirmed" ? "https://drive.example.com/invoice-1042" : "",
    lostReason: "", createdBy: r.createdBy, createdAt: new Date(Date.now() - (i + 1) * 86400000 * 2).toISOString(),
    confirmedBy: r.confidence === "confirmed" ? "u4" : null, confirmedAt: r.confidence === "confirmed" ? new Date().toISOString() : null,
    linkedTasks: r.linkedTasks, split: r.split,
  }));
}

function load(): Entry[] {
  if (LIVE) return initial();
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw) as Entry[]; } catch { /* ignore */ }
  return initial();
}

let state: Entry[] = load();
const listeners = new Set<() => void>();
function set(next: Entry[]) {
  state = next;
  if (!LIVE) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } }
  listeners.forEach((l) => l());
}
onRefresh(() => { if (LIVE) set(initial()); });
export function useEntries() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export const me = currentUser;
export const myRole = (): Role => me.role;
export const userName = (id: string) => users.find((u) => u.id === id)?.name ?? "Unknown";
export const taskTitle = (id: string) => tasks.find((t) => t.id === id)?.title ?? id;
export const activeUsers = users.filter((u) => u.status === "active");
export const myTasks = () => tasks.filter((t) => t.ownerId === me.id || me.role !== "member");

export const weighted = (e: Entry) => (e.type === "pipeline" ? e.amount * STAGE_WEIGHT[e.stage] : 0);
export const splitTotal = (split: Credit[]) => split.reduce((s, c) => s + (Number(c.pct) || 0), 0);

/** BR-15: member apni entries (ya jisme credit hai), lead team ki, admin/finance sab. */
export function visible(entries: Entry[]) {
  if (me.role === "admin" || me.role === "finance") return entries;
  if (me.role === "lead") {
    const team = new Set(users.filter((u) => u.team === me.team).map((u) => u.id));
    return entries.filter((e) => team.has(e.createdBy) || e.split.some((c) => team.has(c.userId)));
  }
  return entries.filter((e) => e.createdBy === me.id || e.split.some((c) => c.userId === me.id));
}

export function validate(e: Omit<Entry, "id" | "createdBy" | "createdAt" | "confirmedBy" | "confirmedAt">): Record<string, string> {
  const err: Record<string, string> = {};
  if (!e.client.trim()) err.client = "Client is required";
  if (!(e.amount >= 0) || Number.isNaN(e.amount)) err.amount = "Enter a valid amount";
  if (e.type === "pipeline" && !e.stage) err.stage = "Pick a stage";
  if (e.stage === "lost" && !e.lostReason.trim()) err.lostReason = "Lost deals need a reason (BR-12)";
  if (e.proofUrl && !/^https?:\/\//.test(e.proofUrl)) err.proofUrl = "Proof must be an http(s) link";
  if (e.split.length === 0) err.split = "Add at least one contributor";
  else if (splitTotal(e.split) !== 100) err.split = `Credit must add up to 100% (now ${splitTotal(e.split)}%)`;
  if (new Set(e.split.map((c) => c.userId)).size !== e.split.length) err.split = "Same person added twice";
  return err;
}

export function addEntry(e: Omit<Entry, "id" | "createdBy" | "createdAt" | "confirmedBy" | "confirmedAt">) {
  const entry: Entry = {
    ...e, id: "r" + Date.now(), createdBy: me.id, createdAt: new Date().toISOString(), confirmedBy: null, confirmedAt: null,
    confidence: e.confidence === "confirmed" ? "likely" : e.confidence, // sirf reviewer confirm kar sakta hai
  };
  if (entry.stage === "won" && entry.type === "pipeline") entry.type = "earned";
  set([entry, ...state]);
  if (LIVE) persist(saveEntryRemote(entry), { refresh: true, ok: "Entry saved" });
}

async function saveEntryRemote(e: Entry): Promise<string | null> {
  const { data, error } = await supabase.from("revenue_entries").insert({
    type: e.type, amount: e.amount, recurring: e.recurring, client: e.client, partner: e.partner || null, stage: e.stage,
    confidence: e.confidence, proof_url: e.proofUrl || null, lost_reason: e.lostReason || null, created_by: me.id,
  }).select("id").single();
  if (error) return errText(error);
  const err = await rpc("set_revenue_credit", { p_revenue: data.id, p_credit: e.split.map((c) => ({ user_id: c.userId, share_pct: c.pct })) });
  if (err) return err;
  if (e.linkedTasks.length) {
    const { error: e2 } = await supabase.from("revenue_links").insert(e.linkedTasks.map((t) => ({ revenue_id: data.id, task_id: t })));
    if (e2) return errText(e2);
  }
  return null;
}

/** BR-11: lead/admin/finance, proof zaroori, khud ki entry nahi, credit = 100. */
export function canConfirm(e: Entry): string | null {
  if (!["lead", "admin", "finance"].includes(me.role)) return "Only a lead, admin or finance can confirm";
  if (e.createdBy === me.id) return "You can't confirm your own entry";
  if (!e.proofUrl) return "Add a proof link first";
  if (splitTotal(e.split) !== 100) return "Credit split must total 100%";
  if (e.confidence === "confirmed") return "Already confirmed";
  return null;
}
export function confirmEntry(id: string) {
  set(state.map((e) => (e.id === id ? { ...e, confidence: "confirmed", confirmedBy: me.id, confirmedAt: new Date().toISOString() } : e)));
  persist(rpc("confirm_revenue", { p_revenue: id }), { refresh: true });
}

/** BR-12: won → earned (unconfirmed), lost needs reason. */
export function moveStage(id: string, stage: Stage, lostReason = ""): string | null {
  const e = state.find((x) => x.id === id)!;
  if (me.role === "member" && e.createdBy !== me.id) return "Only the creator or a lead can move this deal";
  if (stage === "lost" && !lostReason.trim()) return "Add a reason for losing the deal";
  set(state.map((x) => {
    if (x.id !== id) return x;
    const next: Entry = { ...x, stage, lostReason: stage === "lost" ? lostReason : "" };
    if (stage === "won") { next.type = "earned"; next.confidence = "likely"; next.confirmedBy = null; next.confirmedAt = null; }
    else if (x.type === "earned" && x.stage === "won") next.type = "pipeline";
    return next;
  }));
  persist(rpc("move_stage", { p_revenue: id, p_stage: stage, p_lost_reason: lostReason || null }), { refresh: true });
  return null;
}
export function updateProof(id: string, proofUrl: string) {
  set(state.map((e) => (e.id === id ? { ...e, proofUrl } : e)));
  persist(supabase?.from("revenue_entries").update({ proof_url: proofUrl }).eq("id", id), { ok: "Proof saved" });
}
export function deleteEntry(id: string) { set(state.filter((e) => e.id !== id)); }
void refresh; void toast;
