// Revenue impact (FR-30 to FR-33). HR ki "Incremental Revenue | Team" sheet ka replacement.
import { useMemo, useState } from "react";
import { Plus, Search, CheckCircle2, ExternalLink, ChevronLeft, ChevronRight, X, Download } from "lucide-react";
import { PageHeader, Card, Kpi, Badge, Button, inr } from "../../layouts/ui";
import AddEntryModal from "./AddEntryModal";
import {
  useEntries, visible, weighted, canConfirm, confirmEntry, moveStage, updateProof, userName, taskTitle, me,
  STAGES, STAGE_WEIGHT, TYPE_LABEL, type Entry, type RevType, type Stage,
} from "./store";

type Tab = "all" | "pipeline" | "credit";
const typeTone: Record<RevType, "green" | "indigo" | "red" | "amber"> = { earned: "green", pipeline: "indigo", at_risk: "red", cost_saved: "amber" };
const confTone = { confirmed: "green", likely: "indigo", estimated: "slate" } as const;

export default function Revenue() {
  const all = useEntries();
  const entries = useMemo(() => visible(all), [all]);
  const [tab, setTab] = useState<Tab>("all");
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState<"" | RevType>("");
  const [open, setOpen] = useState<Entry | null>(null);
  const [lost, setLost] = useState<Entry | null>(null);
  const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null);
  const flash = (t: string, bad = false) => { setToast({ t, bad }); setTimeout(() => setToast(null), 2600); };

  // BR-09: totals sirf entries se, links se nahi
  const earned = entries.filter((e) => e.type === "earned" && e.confidence === "confirmed").reduce((s, e) => s + e.amount, 0);
  const earnedPending = entries.filter((e) => e.type === "earned" && e.confidence !== "confirmed").reduce((s, e) => s + e.amount, 0);
  const pipeline = entries.reduce((s, e) => s + weighted(e), 0);
  const atRisk = entries.filter((e) => e.type === "at_risk").reduce((s, e) => s + e.amount, 0);
  const saved = entries.filter((e) => e.type === "cost_saved").reduce((s, e) => s + e.amount, 0);

  const rows = entries.filter((e) =>
    (!type || e.type === type) && (!q || (e.client + e.partner).toLowerCase().includes(q.toLowerCase())));

  function confirm(e: Entry) {
    const why = canConfirm(e);
    if (why) return flash(why, true);
    confirmEntry(e.id); flash(`${e.client} confirmed`);
    setOpen(null);
  }
  function move(e: Entry, stage: Stage) {
    if (stage === "lost") return setLost(e);
    const err = moveStage(e.id, stage);
    err ? flash(err, true) : flash(stage === "won" ? `${e.client} won 🎉 now waiting for confirmation` : `Moved to ${stage}`);
  }
  function exportCsv() {
    const head = ["Client", "Partner", "Type", "Stage", "Amount", "Weighted", "Confidence", "Created by", "Credit"];
    const lines = rows.map((e) => [e.client, e.partner, TYPE_LABEL[e.type], e.stage, e.amount, weighted(e), e.confidence, userName(e.createdBy),
      e.split.map((c) => `${userName(c.userId)} ${c.pct}%`).join(" / ")].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const blob = new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "pulse-revenue.csv"; a.click();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Revenue impact" subtitle="Deals, pipeline and savings linked to the team's work"
        action={<div className="flex gap-2"><Button variant="ghost" onClick={exportCsv}><Download size={15} /> Export</Button><Button onClick={() => setAdding(true)}><Plus size={16} /> Add entry</Button></div>} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Kpi label="Earned (confirmed)" value={inr(earned)} note={earnedPending ? `+ ${inr(earnedPending)} awaiting proof check` : undefined} />
        <Kpi label="Weighted pipeline" value={inr(pipeline)} />
        <Kpi label="At risk" value={inr(atRisk)} />
        <Kpi label="Cost saved" value={inr(saved)} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-200/60 p-1">
          {([["all", "All entries"], ["pipeline", "Pipeline board"], ["credit", "Credit by person"]] as [Tab, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold ${tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"}`}>{l}</button>
          ))}
        </div>
        {tab === "all" && (
          <div className="flex gap-2">
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client or partner"
                className="w-56 rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm" />
            </div>
            <select value={type} onChange={(e) => setType(e.target.value as "" | RevType)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All types</option>{(Object.keys(TYPE_LABEL) as RevType[]).map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
            </select>
          </div>
        )}
      </div>

      {tab === "all" && (
        <Card className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-left">
              <tr><th className="p-3 pl-5">Client</th><th>Type</th><th>Stage</th><th className="text-right">Amount</th><th>Credit</th><th>Status</th><th className="pr-5 text-right"></th></tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="border-t border-slate-100 hover:bg-slate-50/60 cursor-pointer" onClick={() => setOpen(e)}>
                  <td className="p-3 pl-5">
                    <div className="font-semibold text-slate-900">{e.client}</div>
                    {e.partner && <div className="text-xs text-slate-500">via {e.partner}</div>}
                  </td>
                  <td><Badge tone={typeTone[e.type]}>{TYPE_LABEL[e.type]}</Badge></td>
                  <td className="capitalize text-slate-600">{e.type === "pipeline" ? `${e.stage} · ${STAGE_WEIGHT[e.stage] * 100}%` : e.stage === "lost" ? "lost" : "—"}</td>
                  <td className="text-right font-semibold tabular-nums">{inr(e.amount)}{e.recurring === "monthly" && <span className="text-xs font-normal text-slate-400">/mo</span>}</td>
                  <td>
                    <div className="flex -space-x-1.5 pl-2">
                      {e.split.map((c) => (
                        <span key={c.userId} title={`${userName(c.userId)} ${c.pct}%`}
                          className="grid h-7 w-7 place-items-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-800 ring-2 ring-white">
                          {userName(c.userId).split(" ").map((p) => p[0]).join("").slice(0, 2)}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td><Badge tone={confTone[e.confidence]}>{e.confidence}</Badge></td>
                  <td className="pr-5 text-right" onClick={(ev) => ev.stopPropagation()}>
                    {e.confidence !== "confirmed" && ["lead", "admin", "finance"].includes(me.role) && e.createdBy !== me.id && (
                      <button onClick={() => confirm(e)} className="text-xs font-semibold text-indigo-600 hover:text-indigo-800">Confirm</button>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="p-10 text-center text-slate-400">No entries yet. Add your first deal or saving.</td></tr>}
            </tbody>
          </table>
        </Card>
      )}

      {tab === "pipeline" && <Board entries={entries} onMove={move} onOpen={setOpen} />}
      {tab === "credit" && <CreditTable entries={entries} />}

      {adding && <AddEntryModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); flash("Entry added"); }} />}
      {open && <Detail entry={all.find((x) => x.id === open.id) ?? open} onClose={() => setOpen(null)} onConfirm={confirm} />}
      {lost && <LostModal entry={lost} onClose={() => setLost(null)} onDone={(err) => { if (err) flash(err, true); else { flash("Marked as lost"); setLost(null); } }} />}
      {toast && <div className={`fixed bottom-6 right-6 z-[60] rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ${toast.bad ? "bg-rose-600" : "bg-navy-900"}`}>{toast.t}</div>}
    </div>
  );
}

function Board({ entries, onMove, onOpen }: { entries: Entry[]; onMove: (e: Entry, s: Stage) => void; onOpen: (e: Entry) => void }) {
  const deals = entries.filter((e) => e.type === "pipeline" || (e.type === "earned" && e.stage === "won"));
  const [drag, setDrag] = useState<string | null>(null);
  return (
    <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${STAGES.length}, minmax(170px, 1fr))` }}>
      {STAGES.map((s, si) => {
        const col = deals.filter((d) => d.stage === s);
        const sum = col.reduce((t, d) => t + d.amount, 0);
        return (
          <div key={s} onDragOver={(e) => e.preventDefault()}
            onDrop={() => { const d = deals.find((x) => x.id === drag); if (d && d.stage !== s) onMove(d, s); setDrag(null); }}
            className={`rounded-2xl p-3 min-h-64 ${s === "won" ? "bg-emerald-50/70" : s === "lost" ? "bg-rose-50/60" : "bg-slate-100/80"}`}>
            <div className="mb-3 flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">{s} <span className="text-slate-400">· {STAGE_WEIGHT[s] * 100}%</span></div>
              <span className="rounded-full bg-white px-2 text-xs font-semibold text-slate-600">{col.length}</span>
            </div>
            <div className="mb-3 text-xs text-slate-500">{inr(sum)}</div>
            <div className="space-y-2">
              {col.map((d) => (
                <div key={d.id} draggable onDragStart={() => setDrag(d.id)} onClick={() => onOpen(d)}
                  className="cursor-grab rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 hover:ring-indigo-300 active:cursor-grabbing">
                  <div className="font-semibold text-sm text-slate-900">{d.client}</div>
                  {d.partner && <div className="text-xs text-slate-500 truncate">via {d.partner}</div>}
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-bold tabular-nums">{inr(d.amount)}</span>
                    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                      <button disabled={si === 0} onClick={() => onMove(d, STAGES[si - 1])} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 disabled:opacity-20" aria-label="Previous stage"><ChevronLeft size={16} /></button>
                      <button disabled={si === STAGES.length - 1} onClick={() => onMove(d, STAGES[si + 1])} className="rounded p-0.5 text-slate-400 hover:bg-slate-100 disabled:opacity-20" aria-label="Next stage"><ChevronRight size={16} /></button>
                    </div>
                  </div>
                  {d.stage === "won" && <div className="mt-1.5"><Badge tone={confTone[d.confidence]}>{d.confidence}</Badge></div>}
                  {d.stage === "lost" && d.lostReason && <div className="mt-1.5 text-xs text-rose-600">{d.lostReason}</div>}
                </div>
              ))}
              {col.length === 0 && <div className="rounded-xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">Drop here</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CreditTable({ entries }: { entries: Entry[] }) {
  const map = new Map<string, { earned: number; pipeline: number; deals: number }>();
  entries.forEach((e) => e.split.forEach((c) => {
    const r = map.get(c.userId) ?? { earned: 0, pipeline: 0, deals: 0 };
    if (e.type === "earned" && e.confidence === "confirmed") r.earned += (e.amount * c.pct) / 100; // BR-10
    r.pipeline += (weighted(e) * c.pct) / 100;
    r.deals += 1;
    map.set(c.userId, r);
  }));
  const rows = [...map.entries()].sort((a, b) => b[1].earned + b[1].pipeline - (a[1].earned + a[1].pipeline));
  const max = Math.max(1, ...rows.map(([, r]) => r.earned + r.pipeline));
  return (
    <Card className="p-0 overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-left"><tr><th className="p-3 pl-5">Person</th><th>Deals</th><th className="text-right">Earned credit</th><th className="text-right">Pipeline credit</th><th className="w-1/3 pr-5"></th></tr></thead>
        <tbody>
          {rows.map(([uid, r]) => (
            <tr key={uid} className="border-t border-slate-100">
              <td className="p-3 pl-5 font-semibold">{userName(uid)}</td>
              <td>{r.deals}</td>
              <td className="text-right tabular-nums font-semibold text-emerald-700">{inr(r.earned)}</td>
              <td className="text-right tabular-nums">{inr(r.pipeline)}</td>
              <td className="pr-5 pl-4">
                <div className="flex h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="bg-emerald-500" style={{ width: `${(r.earned / max) * 100}%` }} />
                  <div className="bg-indigo-400" style={{ width: `${(r.pipeline / max) * 100}%` }} />
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function Detail({ entry: e, onClose, onConfirm }: { entry: Entry; onClose: () => void; onConfirm: (e: Entry) => void }) {
  const [proof, setProof] = useState(e.proofUrl);
  const why = canConfirm(e);
  const canEditProof = e.createdBy === me.id && e.confidence !== "confirmed";
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40" onClick={onClose}>
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl" onClick={(ev) => ev.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <div className="flex gap-2"><Badge tone={typeTone[e.type]}>{TYPE_LABEL[e.type]}</Badge><Badge tone={confTone[e.confidence]}>{e.confidence}</Badge></div>
            <h2 className="mt-2 text-xl font-bold">{e.client}</h2>
            {e.partner && <div className="text-sm text-slate-500">via {e.partner}</div>}
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close"><X size={20} /></button>
        </div>
        <div className="mt-5 text-3xl font-extrabold tabular-nums">{inr(e.amount)}{e.recurring === "monthly" && <span className="text-base font-medium text-slate-400"> / month</span>}</div>
        {e.type === "pipeline" && <div className="text-sm text-slate-500 capitalize">{e.stage} stage · weighted {inr(weighted(e))}</div>}

        <dl className="mt-6 space-y-3 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">Added by</dt><dd className="font-medium">{userName(e.createdBy)}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">Added on</dt><dd>{new Date(e.createdAt).toLocaleDateString("en-IN")}</dd></div>
          {e.confirmedBy && <div className="flex justify-between"><dt className="text-slate-500">Confirmed by</dt><dd className="font-medium text-emerald-700">{userName(e.confirmedBy)}</dd></div>}
          {e.lostReason && <div className="flex justify-between"><dt className="text-slate-500">Lost reason</dt><dd className="text-rose-600">{e.lostReason}</dd></div>}
        </dl>

        <div className="mt-6">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Credit split</div>
          {e.split.map((c) => (
            <div key={c.userId} className="mb-2">
              <div className="flex justify-between text-sm"><span>{userName(c.userId)}</span><span className="font-semibold">{c.pct}% · {inr((e.amount * c.pct) / 100)}</span></div>
              <div className="mt-1 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${c.pct}%` }} /></div>
            </div>
          ))}
        </div>

        {e.linkedTasks.length > 0 && (
          <div className="mt-6">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Linked tasks</div>
            <div className="flex flex-wrap gap-2">{e.linkedTasks.map((t) => <span key={t} className="rounded-full bg-slate-100 px-3 py-1 text-xs">{taskTitle(t)}</span>)}</div>
          </div>
        )}

        <div className="mt-6">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Proof</div>
          {canEditProof ? (
            <div className="flex gap-2">
              <input className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" value={proof} onChange={(ev) => setProof(ev.target.value)} placeholder="https://..." />
              <Button variant="ghost" onClick={() => /^https?:\/\//.test(proof) && updateProof(e.id, proof)}>Save</Button>
            </div>
          ) : e.proofUrl ? (
            <a href={e.proofUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 break-all">{e.proofUrl} <ExternalLink size={13} /></a>
          ) : <div className="text-sm text-slate-400">No proof added yet</div>}
        </div>

        {e.confidence !== "confirmed" && ["lead", "admin", "finance"].includes(me.role) && (
          <div className="mt-8 rounded-xl bg-slate-50 p-4">
            <Button onClick={() => onConfirm(e)} disabled={!!why}><CheckCircle2 size={16} /> Confirm revenue</Button>
            {why && <div className="mt-2 text-xs text-slate-500">{why}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

function LostModal({ entry, onClose, onDone }: { entry: Entry; onClose: () => void; onDone: (err: string | null) => void }) {
  const [reason, setReason] = useState("");
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/50 p-4" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-bold">Mark {entry.client} as lost</h2>
        <textarea className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why was this deal lost?" />
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={() => onDone(moveStage(entry.id, "lost", reason))}>Mark lost</Button></div>
      </div>
    </div>
  );
}
