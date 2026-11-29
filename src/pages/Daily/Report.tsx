// Owner: Member 3 — End-of-day report (FR-12, FR-13, FR-14)
import { useEffect, useState } from "react";
import { PageHeader, Card, Button } from "../../layouts/ui";
import { tasks, currentUser } from "../../data/dummy";
import { LIVE, rpc, supabase, errText } from "../../lib/supabase";
import { extras, refresh, toast } from "../../lib/live";

const STATUSES = ["planned", "in_progress", "done", "blocked", "dropped"] as const;
type Status = (typeof STATUSES)[number];
type Row = { id: string; title: string; status: Status; pct: number; hours: number; impact: number; proof: string; reason: string };
type Draft = { rows: Row[]; unplanned: string; win: string; learning: string; mood: number | null };

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const KEY = "pulse.eod.draft" + (LIVE ? `.live.${currentUser.id}.${today}` : "");
const MOODS = ["😞", "😕", "😐", "🙂", "😄"];

const initial = (): Draft => ({
  rows: tasks
    .filter((t) => t.ownerId === currentUser.id && (!LIVE || extras.todayPlanTaskIds.includes(t.id) || (t.status !== "done" && t.status !== "dropped")))
    .map((t) => ({ id: t.id, title: t.title, status: t.status as Status, pct: t.pct, hours: t.hours, impact: t.impactSuggested, proof: t.proofUrl, reason: "" })),
  unplanned: "", win: "", learning: "", mood: null,
});

function load(): Draft {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Draft;
  } catch { /* ignore */ }
  return initial();
}

export default function Report() {
  const [d, setD] = useState<Draft>(load);
  const [errors, setErrors] = useState<string[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [savedAt, setSavedAt] = useState("");

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(d)); setSavedAt(new Date().toLocaleTimeString()); } catch { /* ignore */ }
  }, [d]);

  const total = d.rows.reduce((s, r) => s + (Number(r.hours) || 0), 0);

  const edit = (id: string, p: Partial<Row>) => {
    setSubmitted(false);
    setD({
      ...d,
      rows: d.rows.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...p };
        if (p.status === "done") next.pct = 100;
        if (p.pct !== undefined && p.pct < 100 && r.status === "done" && p.status === undefined) next.status = "in_progress";
        return next;
      }),
    });
  };
  const field = (p: Partial<Draft>) => { setSubmitted(false); setD({ ...d, ...p }); };

  const submit = async () => {
    const e: string[] = [];
    d.rows.forEach((r) => {
      if (r.status === "done" && r.pct !== 100) e.push(`"${r.title}": done must be 100%.`);
      if (r.status === "dropped" && !r.reason.trim()) e.push(`"${r.title}": add a reason for dropping it.`);
      if (r.status === "done" && r.impact >= 3 && !r.proof.trim()) e.push(`"${r.title}": impact 3+ and done needs a proof link.`);
    });
    if (total > 16) e.push(`Total hours is ${total}; the limit is 16.`);
    if (d.mood === null) e.push("Pick a mood (1-5).");
    setErrors(e);
    if (e.length || !LIVE) { setSubmitted(e.length === 0); return; }
    // Live: BR-04..07 submit_eod — server same rules dobara check karta hai
    const { data, error } = await supabase.rpc("submit_eod", { payload: {
      report_date: today,
      // sirf aaj ke plan ke tasks, ya jinpe aaj kaam hua (hours/status badla)
      logs: d.rows.filter((r) => extras.todayPlanTaskIds.includes(r.id) || r.hours > 0 || r.status !== tasks.find((t) => t.id === r.id)?.status).map((r) => ({ task_id: r.id, status: r.status, pct_done: r.pct, hours: r.hours, impact_suggested: r.impact,
        proof_url: r.proof.trim() || undefined, drop_reason: r.reason.trim() || undefined })),
      unplanned: d.unplanned.trim() ? [{ title: d.unplanned.trim().slice(0, 140), hours: 0 }] : [],
      mood: d.mood, win: d.win, learning: d.learning,
    } });
    if (error) { setErrors([errText(error)]); return; }
    void rpc;
    setSubmitted(true);
    toast(`Report submitted (${String(data?.status ?? "").replace("_", " ")}) · ${data?.points_today ?? 0} impact points today`);
    await refresh();
  };

  const cell = "rounded border border-slate-300 px-2 py-1 text-sm";
  const area = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";

  return (
    <div className="space-y-6">
      <PageHeader title="End of day" subtitle="What got done today. Deadline 7:00 PM IST" owner="Member 3" action={<Button onClick={submit}>Submit report</Button>} />

      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr><th className="p-3">Task</th><th>Status</th><th>% done</th><th>Hours</th><th>Impact (1-5)</th><th>Proof link</th></tr>
          </thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="p-3">
                  {r.title}
                  {r.status === "dropped" && (
                    <input className={`${cell} mt-2 w-full`} placeholder="Reason for dropping" value={r.reason} onChange={(e) => edit(r.id, { reason: e.target.value })} />
                  )}
                </td>
                <td className="py-2">
                  <select className={cell} value={r.status} onChange={(e) => edit(r.id, { status: e.target.value as Status })}>
                    {STATUSES.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                  </select>
                </td>
                <td className="py-2"><input type="number" min={0} max={100} className={`${cell} w-20`} value={r.pct} onChange={(e) => edit(r.id, { pct: Math.min(100, Math.max(0, Number(e.target.value))) })} /></td>
                <td className="py-2"><input type="number" min={0} step={0.5} className={`${cell} w-20`} value={r.hours} onChange={(e) => edit(r.id, { hours: Math.max(0, Number(e.target.value)) })} /></td>
                <td className="py-2">
                  <select className={cell} value={r.impact} onChange={(e) => edit(r.id, { impact: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </td>
                <td className="py-2 pr-3"><input className={`${cell} w-44`} placeholder="https://..." value={r.proof} onChange={(e) => edit(r.id, { proof: e.target.value })} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50">
              <td className="p-3 font-medium" colSpan={3}>Total hours</td>
              <td className={`font-medium ${total > 16 ? "text-rose-600" : ""}`}>{total}</td>
              <td colSpan={2} className="text-xs text-slate-400">max 16</td>
            </tr>
          </tfoot>
        </table>
      </Card>

      <Card className="space-y-4">
        <label className="block text-sm font-medium">Unplanned work
          <textarea className={`${area} mt-1 font-normal`} rows={2} placeholder="Anything you did that wasn't in the plan" value={d.unplanned} onChange={(e) => field({ unplanned: e.target.value })} />
        </label>
        <label className="block text-sm font-medium">Today's win
          <textarea className={`${area} mt-1 font-normal`} rows={2} value={d.win} onChange={(e) => field({ win: e.target.value })} />
        </label>
        <label className="block text-sm font-medium">Learning
          <textarea className={`${area} mt-1 font-normal`} rows={2} value={d.learning} onChange={(e) => field({ learning: e.target.value })} />
        </label>
        <div>
          <div className="text-sm font-medium mb-1">Mood</div>
          <div className="flex gap-2">
            {MOODS.map((m, i) => (
              <button key={m} type="button" onClick={() => field({ mood: i + 1 })} aria-label={`Mood ${i + 1}`}
                className={`text-2xl rounded-lg border px-2 py-1 ${d.mood === i + 1 ? "border-indigo-500 bg-indigo-50" : "border-slate-200"}`}>{m}</button>
            ))}
          </div>
        </div>
      </Card>

      {errors.length > 0 && <ul className="list-disc pl-5 text-sm text-rose-600">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {submitted && <p className="text-sm text-emerald-600">Report submitted.</p>}
      <p className="text-xs text-slate-400">Draft autosaved{savedAt && ` at ${savedAt}`}.</p>
    </div>
  );
}
