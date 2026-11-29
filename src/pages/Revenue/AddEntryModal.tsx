// Add revenue entry form (FR-30, FR-31)
import { useState } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { Button } from "../../layouts/ui";
import {
  addEntry, validate, splitTotal, activeUsers, myTasks, me, STAGES, TYPE_LABEL,
  type RevType, type Stage, type Confidence, type Credit,
} from "./store";

const field = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm";
const label = "block text-sm font-medium text-slate-700";

export default function AddEntryModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [type, setType] = useState<RevType>("pipeline");
  const [client, setClient] = useState("");
  const [partner, setPartner] = useState("");
  const [amount, setAmount] = useState("");
  const [recurring, setRecurring] = useState<"one_time" | "monthly">("one_time");
  const [stage, setStage] = useState<Stage>("lead");
  const [confidence, setConfidence] = useState<Confidence>("estimated");
  const [proofUrl, setProofUrl] = useState("");
  const [lostReason, setLostReason] = useState("");
  const [linked, setLinked] = useState<string[]>([]);
  const [split, setSplit] = useState<Credit[]>([{ userId: me.id, pct: 100 }]);
  const [err, setErr] = useState<Record<string, string>>({});

  const total = splitTotal(split);
  const tasks = myTasks();

  function save() {
    const data = { type, client, partner, amount: Number(amount), recurring, stage: type === "pipeline" ? stage : type === "earned" ? "won" as Stage : stage,
      confidence, proofUrl: proofUrl.trim(), lostReason, linkedTasks: linked, split };
    const e = validate(data);
    if (amount === "") e.amount = "Enter an amount";
    setErr(e);
    if (Object.keys(e).length) return;
    addEntry(data);
    onSaved();
  }

  const splitEvenly = () => {
    const n = split.length; const base = Math.floor(100 / n);
    setSplit(split.map((c, i) => ({ ...c, pct: i === 0 ? 100 - base * (n - 1) : base })));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto bg-slate-900/50 p-4" onClick={onClose}>
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div><h2 className="text-lg font-bold">Add revenue entry</h2><p className="text-xs text-slate-500">One deal or saving = one entry. Link the tasks that made it happen.</p></div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close"><X size={20} /></button>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div>
            <div className={label}>Type</div>
            <div className="mt-1 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(Object.keys(TYPE_LABEL) as RevType[]).map((t) => (
                <button key={t} type="button" onClick={() => setType(t)}
                  className={`rounded-xl border px-3 py-2 text-sm font-semibold ${type === t ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
                  {TYPE_LABEL[t]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <label className={label}>Client / brand (demand)
              <input className={field} value={client} onChange={(e) => setClient(e.target.value)} placeholder="e.g. Myntra" />
              {err.client && <span className="text-xs text-rose-600">{err.client}</span>}
            </label>
            <label className={label}>Partner (supply) <span className="font-normal text-slate-400">optional</span>
              <input className={field} value={partner} onChange={(e) => setPartner(e.target.value)} placeholder="e.g. Pantech" />
            </label>
            <label className={label}>Amount (₹)
              <input type="number" min={0} className={field} value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="50000" />
              {err.amount && <span className="text-xs text-rose-600">{err.amount}</span>}
            </label>
            <label className={label}>Billing
              <select className={field} value={recurring} onChange={(e) => setRecurring(e.target.value as "one_time" | "monthly")}>
                <option value="one_time">One time</option><option value="monthly">Monthly</option>
              </select>
            </label>
            {type === "pipeline" && (
              <label className={label}>Stage
                <select className={field + " capitalize"} value={stage} onChange={(e) => setStage(e.target.value as Stage)}>
                  {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
            )}
            <label className={label}>Confidence
              <select className={field} value={confidence} onChange={(e) => setConfidence(e.target.value as Confidence)}>
                <option value="estimated">Estimated</option><option value="likely">Likely</option>
              </select>
              <span className="text-[11px] text-slate-400">"Confirmed" is set by a lead, admin or finance.</span>
            </label>
            <label className={`${label} sm:col-span-2`}>Proof link <span className="font-normal text-slate-400">(invoice, payment, signed MoU)</span>
              <input className={field} value={proofUrl} onChange={(e) => setProofUrl(e.target.value)} placeholder="https://..." />
              {err.proofUrl && <span className="text-xs text-rose-600">{err.proofUrl}</span>}
            </label>
            {type === "pipeline" && stage === "lost" && (
              <label className={`${label} sm:col-span-2`}>Lost reason
                <input className={field} value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
                {err.lostReason && <span className="text-xs text-rose-600">{err.lostReason}</span>}
              </label>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between">
              <div className={label}>Credit split</div>
              <div className="flex items-center gap-3 text-xs">
                <button type="button" className="font-semibold text-indigo-600" onClick={splitEvenly}>Split evenly</button>
                <span className={`rounded-full px-2 py-0.5 font-bold ${total === 100 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>{total}% / 100%</span>
              </div>
            </div>
            <div className="mt-2 space-y-2">
              {split.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <select className={field + " mt-0 flex-1"} value={c.userId}
                    onChange={(e) => setSplit(split.map((x, j) => (j === i ? { ...x, userId: e.target.value } : x)))}>
                    {activeUsers.map((u) => <option key={u.id} value={u.id}>{u.name} · {u.team}</option>)}
                  </select>
                  <div className="relative w-28">
                    <input type="number" min={1} max={100} className={field + " mt-0 pr-7"} value={c.pct}
                      onChange={(e) => setSplit(split.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) } : x)))} />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
                  </div>
                  <button type="button" disabled={split.length === 1} onClick={() => setSplit(split.filter((_, j) => j !== i))}
                    className="p-2 text-slate-400 hover:text-rose-600 disabled:opacity-30" aria-label="Remove contributor"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
            <button type="button" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-indigo-600"
              onClick={() => setSplit([...split, { userId: activeUsers.find((u) => !split.some((c) => c.userId === u.id))?.id ?? activeUsers[0].id, pct: 0 }])}>
              <Plus size={15} /> Add contributor
            </button>
            {err.split && <div className="mt-1 text-xs text-rose-600">{err.split}</div>}
          </div>

          {tasks.length > 0 && (
            <div>
              <div className={label}>Linked tasks <span className="font-normal text-slate-400">optional</span></div>
              <div className="mt-2 flex flex-wrap gap-2">
                {tasks.map((t) => {
                  const on = linked.includes(t.id);
                  return (
                    <button key={t.id} type="button" onClick={() => setLinked(on ? linked.filter((x) => x !== t.id) : [...linked, t.id])}
                      className={`rounded-full border px-3 py-1 text-xs font-medium ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600"}`}>
                      {t.title}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save entry</Button>
        </div>
      </div>
    </div>
  );
}
