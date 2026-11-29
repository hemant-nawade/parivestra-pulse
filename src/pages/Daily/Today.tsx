// Owner: Member 3 — Morning plan + Leave (FR-10, FR-11, FR-15)
import { useEffect, useState } from "react";
import { PageHeader, Card, Badge, Button } from "../../layouts/ui";
import { tasks, currentUser, projects } from "../../data/dummy";
import LeaveModal, { type Leave } from "./LeaveModal";

type PlanItem = { id: string; title: string; project: string; selected: boolean; carried: boolean; status?: string };
type Draft = { items: PlanItem[]; top: string | null; mode: "office" | "remote"; leaves: Leave[] };

const KEY = "pulse.today.draft";

const initialItems = (): PlanItem[] =>
  tasks
    .filter((t) => t.ownerId === currentUser.id && t.status !== "done")
    .map((t) => ({ id: t.id, title: t.title, project: t.project, selected: true, carried: true, status: t.status }));

function load(): Draft {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Draft;
  } catch { /* ignore */ }
  return { items: initialItems(), top: null, mode: "office", leaves: [] };
}

export default function Today() {
  const [draft, setDraft] = useState<Draft>(load);
  const [title, setTitle] = useState("");
  const [project, setProject] = useState(projects[0]);
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(draft)); } catch { /* ignore */ } }, [draft]);

  const { items, top, mode, leaves } = draft;
  const selected = items.filter((i) => i.selected);
  const patch = (p: Partial<Draft>) => { setDraft({ ...draft, ...p }); setSaved(false); };

  const toggle = (id: string) =>
    patch({
      items: items.map((i) => (i.id === id ? { ...i, selected: !i.selected } : i)),
      top: top === id ? null : top,
    });

  const addTask = () => {
    if (!title.trim()) return;
    patch({ items: [...items, { id: "n" + Date.now(), title: title.trim(), project, selected: true, carried: false }] });
    setTitle("");
  };

  const remove = (id: string) => patch({ items: items.filter((i) => i.id !== id), top: top === id ? null : top });

  const save = () => {
    const e: string[] = [];
    if (selected.length < 3 || selected.length > 6) e.push(`Plan 3 to 6 tasks (you have ${selected.length}).`);
    if (!top || !selected.some((i) => i.id === top)) e.push("Choose exactly one top priority from your selected tasks.");
    setErrors(e);
    setSaved(e.length === 0);
  };

  const cancelLeave = (id: string) => patch({ leaves: leaves.filter((l) => l.id !== id) });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Today's plan"
        subtitle="Plan 3-6 tasks and choose one top priority. Deadline 10:00 AM IST"
        owner="Member 3"
        action={<div className="flex gap-2"><Button variant="ghost" onClick={() => setLeaveOpen(true)}>Mark leave</Button><Button onClick={save}>Save plan</Button></div>}
      />

      <Card>
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium">Your plan <span className="text-slate-400">({selected.length} selected)</span></div>
          <div className="flex items-center gap-2 text-sm">
            Work mode:
            <select className="rounded-lg border border-slate-300 px-2 py-1" value={mode} onChange={(e) => patch({ mode: e.target.value as "office" | "remote" })}>
              <option value="office">Office</option>
              <option value="remote">Remote</option>
            </select>
          </div>
        </div>
        {items.length === 0 && <p className="text-sm text-slate-500">Nothing yet. Add a task below.</p>}
        <ul className="space-y-2">
          {items.map((i) => (
            <li key={i.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2">
              <label className="flex items-center gap-2 text-sm flex-1">
                <input type="checkbox" checked={i.selected} onChange={() => toggle(i.id)} />
                {i.title}
                <span className="text-xs text-slate-400">{i.project}</span>
              </label>
              {i.carried && <Badge tone={i.status === "blocked" ? "red" : "indigo"}>carried · {i.status}</Badge>}
              <label className={`flex items-center gap-1 text-xs ${i.selected ? "" : "opacity-40"}`}>
                <input type="radio" name="top" disabled={!i.selected} checked={top === i.id} onChange={() => patch({ top: i.id })} /> Top priority
              </label>
              {!i.carried && <button className="text-xs text-slate-400 hover:text-rose-600" onClick={() => remove(i.id)}>Remove</button>}
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-wrap gap-2">
          <input className="flex-1 min-w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm" placeholder="New task title" value={title}
            onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addTask()} />
          <select className="rounded-lg border border-slate-300 px-3 py-2 text-sm" value={project} onChange={(e) => setProject(e.target.value)}>
            {projects.map((p) => <option key={p}>{p}</option>)}
          </select>
          <Button variant="ghost" onClick={addTask}>Add task</Button>
        </div>

        {errors.length > 0 && <ul className="mt-4 list-disc pl-5 text-sm text-rose-600">{errors.map((e) => <li key={e}>{e}</li>)}</ul>}
        {saved && <p className="mt-4 text-sm text-emerald-600">Plan saved for today ({mode}).</p>}
      </Card>

      {leaves.length > 0 && (
        <Card>
          <div className="text-sm font-medium mb-3">Your leave</div>
          <ul className="space-y-2">
            {leaves.map((l) => (
              <li key={l.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">
                <span>
                  {l.from === l.to ? l.from : `${l.from} to ${l.to}`} · {l.kind === "half" ? `half day (${l.session})` : "full day"} · {l.reason}
                </span>
                <Button variant="ghost" onClick={() => cancelLeave(l.id)}>Cancel leave</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {leaveOpen && <LeaveModal onClose={() => setLeaveOpen(false)} onSave={(l) => { patch({ leaves: [...leaves, l] }); setLeaveOpen(false); }} />}
    </div>
  );
}
