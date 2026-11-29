// Owner: Member 3 — Mark leave modal (FR-15)
import { useState } from "react";
import { Button } from "../../layouts/ui";

export type Leave = {
  id: string;
  from: string;
  to: string;
  kind: "full" | "half";
  session?: "morning" | "afternoon";
  reason: string;
};

export default function LeaveModal({ onSave, onClose }: { onSave: (l: Leave) => void; onClose: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [kind, setKind] = useState<"full" | "half">("full");
  const [session, setSession] = useState<"morning" | "afternoon">("morning");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");

  const submit = () => {
    if (!from || !to) return setErr("Dates are required.");
    if (to < from) return setErr("End date cannot be before start date.");
    if (kind === "half" && from !== to) return setErr("Half day works for a single date only.");
    if (from < today) return setErr("Past dates can only be marked by your lead.");
    onSave({ id: crypto.randomUUID(), from, to, kind, session: kind === "half" ? session : undefined, reason: reason.trim() });
  };

  const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl bg-white p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold">Mark leave</h2>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm">From<input type="date" className={input} value={from} min={today} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} /></label>
          <label className="text-sm">To<input type="date" className={input} value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        <div className="flex gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" checked={kind === "full"} onChange={() => setKind("full")} /> Full day</label>
          <label className="flex items-center gap-2"><input type="radio" checked={kind === "half"} onChange={() => { setKind("half"); setTo(from); }} /> Half day</label>
        </div>
        {kind === "half" && (
          <select className={input} value={session} onChange={(e) => setSession(e.target.value as "morning" | "afternoon")}>
            <option value="morning">Morning off</option>
            <option value="afternoon">Afternoon off</option>
          </select>
        )}
        <label className="text-sm block">Reason <span className="text-slate-400">(optional)</span>
          <textarea className={input} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit}>Save leave</Button>
        </div>
      </div>
    </div>
  );
}
