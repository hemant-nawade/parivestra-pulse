// Owner: Member 2 — Settings (FR-54)
import { useState } from "react";
import { X } from "lucide-react";
import { PageHeader, Card, Button } from "../../layouts/ui";
import { useStore, saveSettings, resetDemoData, type Settings } from "./store";
import { LIVE } from "../../lib/supabase";

const field = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none focus:border-indigo-500";

export default function AdminSettings() {
  const { settings } = useStore();
  const [s, setS] = useState<Settings>(settings);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(settings);

  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true); setErr("");
    const e = await saveSettings(s);
    setBusy(false);
    if (e) { setErr(e); return; }
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Join code, approval, deadlines, teams, projects, stage weights, holidays"
        action={<div className="flex items-center gap-3">{saved && <span className="text-sm text-emerald-600">Saved ✓</span>}{busy && <span className="text-sm text-slate-500">Saving…</span>}
          <Button variant="ghost" onClick={() => setS(settings)}>Discard</Button><Button onClick={save}>{dirty ? "Save changes" : "Save"}</Button></div>}
      />

      {err && <div className="rounded-xl bg-rose-50 text-rose-700 text-sm px-4 py-3">{err}</div>}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="space-y-4">
          <div className="font-medium">Sign-up access</div>
          <label className="block text-sm">Join code
            <input className={field} value={s.joinCode} onChange={(e) => setS({ ...s, joinCode: e.target.value })} />
            <span className="text-xs text-slate-400">Share this in the team group. Change it anytime to stop new sign-ups.</span>
          </label>
          <label className="flex items-center justify-between text-sm">
            <span>Require admin approval for new accounts<br /><span className="text-xs text-slate-400">Off: correct join code activates the account at once</span></span>
            <button type="button" onClick={() => setS({ ...s, requireApproval: !s.requireApproval })}
              className={`w-11 h-6 rounded-full relative transition ${s.requireApproval ? "bg-indigo-600" : "bg-slate-300"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition ${s.requireApproval ? "left-5.5" : "left-0.5"}`} />
            </button>
          </label>
        </Card>

        <Card className="space-y-4">
          <div className="font-medium">Report deadlines (IST)</div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">Morning plan<input type="time" className={field} value={s.planDeadline} onChange={(e) => setS({ ...s, planDeadline: e.target.value })} /></label>
            <label className="block text-sm">End of day<input type="time" className={field} value={s.eodDeadline} onChange={(e) => setS({ ...s, eodDeadline: e.target.value })} /></label>
          </div>
          <label className="block text-sm">Monthly revenue goal (₹)
            <input type="number" className={field} value={s.monthlyRevenueGoal} onChange={(e) => setS({ ...s, monthlyRevenueGoal: e.target.value })} placeholder="Optional" />
          </label>
        </Card>

        <ListEditor title="Teams" items={s.teams} onChange={(teams) => setS({ ...s, teams })} placeholder="New team" />
        <ListEditor title="Projects" items={s.projects} onChange={(projects) => setS({ ...s, projects })} placeholder="New project" />

        <Card className="space-y-3">
          <div className="font-medium">Pipeline stage weights</div>
          <div className="grid grid-cols-3 gap-3">
            {Object.entries(s.stageWeights).map(([stage, w]) => (
              <label key={stage} className="block text-sm capitalize">{stage}
                <div className="relative">
                  <input type="number" min={0} max={100} className={field + " pr-7"} value={w}
                    onChange={(e) => setS({ ...s, stageWeights: { ...s.stageWeights, [stage]: Math.max(0, Math.min(100, Number(e.target.value))) } })} />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 mt-0.5 text-slate-400 text-sm">%</span>
                </div>
              </label>
            ))}
          </div>
        </Card>

        <HolidayEditor items={s.holidays} onChange={(holidays) => setS({ ...s, holidays })} />
      </div>

      {!LIVE && <Card className="flex items-center justify-between">
        <div><div className="font-medium">Reset demo data</div><div className="text-xs text-slate-400">Restores dummy users and settings (only for testing)</div></div>
        <Button variant="ghost" onClick={() => { resetDemoData(); window.location.reload(); }}>Reset</Button>
      </Card>}
    </div>
  );
}

function ListEditor({ title, items, onChange, placeholder }: { title: string; items: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [v, setV] = useState("");
  const add = () => { const t = v.trim(); if (t && !items.includes(t)) onChange([...items, t]); setV(""); };
  return (
    <Card className="space-y-3">
      <div className="font-medium">{title}</div>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <span key={i} className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-sm">
            {i}<button onClick={() => onChange(items.filter((x) => x !== i))} className="text-slate-400 hover:text-rose-600"><X size={13} /></button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <input className={field + " mt-0"} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder={placeholder} />
        <Button variant="ghost" onClick={add}>Add</Button>
      </div>
    </Card>
  );
}

function HolidayEditor({ items, onChange }: { items: { day: string; name: string }[]; onChange: (v: { day: string; name: string }[]) => void }) {
  const [day, setDay] = useState("");
  const [name, setName] = useState("");
  const add = () => {
    if (!day || items.some((h) => h.day === day)) return;
    onChange([...items, { day, name: name.trim() || "Holiday" }].sort((a, b) => a.day.localeCompare(b.day)));
    setDay(""); setName("");
  };
  return (
    <Card className="space-y-3">
      <div className="font-medium">Holidays</div>
      <ul className="text-sm divide-y divide-slate-100">
        {items.map((h) => (
          <li key={h.day} className="py-1.5 flex justify-between">
            <span>{new Date(h.day).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })} · {h.name}</span>
            <button onClick={() => onChange(items.filter((x) => x.day !== h.day))} className="text-slate-400 hover:text-rose-600"><X size={14} /></button>
          </li>
        ))}
        {items.length === 0 && <li className="py-1.5 text-slate-400">No holidays added</li>}
      </ul>
      <div className="flex gap-2">
        <input type="date" className={field + " mt-0"} value={day} onChange={(e) => setDay(e.target.value)} />
        <input className={field + " mt-0"} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
        <Button variant="ghost" onClick={add}>Add</Button>
      </div>
    </Card>
  );
}
