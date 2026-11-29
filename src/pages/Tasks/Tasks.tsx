// Owner: Member 4 — Task list (FR-20, FR-21, FR-22) · BR-05, BR-06, BR-07, BR-08, BR-15
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Filter } from "lucide-react";
import { PageHeader, Card, Kpi, Badge } from "../../layouts/ui";
import { projects, users } from "../../data/dummy";
import {
  actingUser, blockingDeps, displayStatus, effectiveImpact, fmtDate, needsProof, nameOf, taskPoints,
  userById, useStore, visibleTasks, type TaskRow,
} from "./data";
import { Btn, EmptyState, ImpactDots, StatusBadge, ViewAs, inputCls } from "./parts";
import TaskDetail from "./TaskDetail";

const ALL = "all";
const STATUSES = ["planned", "in_progress", "blocked", "done", "dropped"] as const;
const STATUS_LABEL: Record<string, string> = {
  planned: "Planned", in_progress: "In progress", blocked: "Blocked", done: "Done", dropped: "Dropped",
};

export default function Tasks() {
  const s = useStore();
  const me = actingUser(s);
  const [status, setStatus] = useState(ALL);
  const [project, setProject] = useState(ALL);
  const [owner, setOwner] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const scoped = useMemo(() => visibleTasks(s), [s]); // BR-15
  const ownerOptions = useMemo(
    () => users.filter((u) => scoped.some((t) => t.ownerId === u.id)),
    [scoped],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scoped.filter((t) => {
      const st = displayStatus(s, t); // BR-06: linked to an open blocker -> shows blocked
      if (status !== ALL && st !== status) return false;
      if (project !== ALL && t.project !== project) return false;
      if (owner !== ALL && t.ownerId !== owner) return false;
      if (from && t.date < from) return false;
      if (to && t.date > to) return false;
      if (q && !t.title.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [scoped, s, status, project, owner, from, to, query]);

  const filtersOn = status !== ALL || project !== ALL || owner !== ALL || !!from || !!to || !!query;
  const clear = () => { setStatus(ALL); setProject(ALL); setOwner(ALL); setFrom(""); setTo(""); setQuery(""); };

  const kpi = useMemo(() => {
    const done = rows.filter((t) => displayStatus(s, t) === "done").length;
    const blocked = rows.filter((t) => displayStatus(s, t) === "blocked").length;
    const pts = rows.reduce((sum, t) => sum + taskPoints(s, t), 0);
    return { total: rows.length, done, blocked, pts };
  }, [rows, s]);

  const scopeNote =
    me.role === "admin" ? "All tasks, all teams" : me.role === "lead" ? `Your team: ${me.team}` : "Your tasks";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tasks"
        subtitle={`${scopeNote}. Impact with a ✓ is confirmed by a lead, otherwise it is the member's suggestion.`}
        action={<ViewAs />}
      />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Kpi label="Tasks" value={String(kpi.total)} />
        <Kpi label="Done" value={String(kpi.done)} />
        <Kpi label="Blocked" value={String(kpi.blocked)} />
        <Kpi label="Impact points" value={kpi.pts.toFixed(1)} />
      </div>

      <Card>
        <div className="flex items-center gap-2 text-sm font-medium mb-3"><Filter className="h-4 w-4 text-slate-400" aria-hidden /> Filters</div>
        <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
          <label className="col-span-2 md:col-span-2">
            <span className="sr-only">Search tasks</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks" className={inputCls} />
          </label>
          <label>
            <span className="sr-only">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
              <option value={ALL}>All status</option>
              {STATUSES.map((x) => <option key={x} value={x}>{STATUS_LABEL[x]}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Project</span>
            <select value={project} onChange={(e) => setProject(e.target.value)} className={inputCls}>
              <option value={ALL}>All projects</option>
              {projects.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          {me.role !== "member" && (
            <label>
              <span className="sr-only">Owner</span>
              <select value={owner} onChange={(e) => setOwner(e.target.value)} className={inputCls}>
                <option value={ALL}>All owners</option>
                {ownerOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
            </label>
          )}
          <label>
            <span className="sr-only">From date</span>
            <input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
          </label>
          <label>
            <span className="sr-only">To date</span>
            <input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
          </label>
        </div>
        {filtersOn && <div className="mt-3"><Btn small variant="ghost" onClick={clear}>Clear filters</Btn></div>}
      </Card>

      <Card className="p-0 overflow-x-auto">
        {rows.length === 0 ? (
          scoped.length === 0 ? (
            <EmptyState
              title="No tasks yet"
              hint="Tasks appear here once you add them in your morning plan."
              action={<Link to="/today" className="text-sm font-medium text-indigo-600 hover:underline">Plan your day</Link>}
            />
          ) : (
            <EmptyState title="No tasks match these filters" hint="Try a different status, project or date range." action={<Btn variant="ghost" onClick={clear}>Clear filters</Btn>} />
          )
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-slate-500 text-left text-xs uppercase tracking-wide">
              <tr>
                <th className="p-3 font-medium">Task</th>
                <th className="font-medium hidden md:table-cell">Project</th>
                {me.role !== "member" && <th className="font-medium hidden sm:table-cell">Owner</th>}
                <th className="font-medium">Status</th>
                <th className="font-medium hidden sm:table-cell">Done</th>
                <th className="font-medium">Impact</th>
                <th className="font-medium hidden md:table-cell text-right">Points</th>
                <th className="font-medium hidden lg:table-cell pr-3 text-right">Updated</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((t) => <Row key={t.id} t={t} onOpen={() => setOpenId(t.id)} />)}
            </tbody>
          </table>
        )}
      </Card>

      <TaskDetail taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function Row({ t, onOpen }: { t: TaskRow; onOpen: () => void }) {
  const s = useStore();
  const me = actingUser(s);
  const st = displayStatus(s, t);
  const blockers = blockingDeps(s, t.id);
  const eff = effectiveImpact(t);
  return (
    <tr className="border-t border-slate-100 hover:bg-slate-50/70 cursor-pointer transition-colors duration-150" onClick={onOpen}>
      <td className="p-3">
        <button className="text-left font-medium hover:text-indigo-700 focus:outline-none focus:underline" onClick={onOpen}>{t.title}</button>
        <div className="flex flex-wrap gap-1.5 mt-1">
          {blockers.length > 0 && <span className="text-xs text-rose-600">Waiting on: {blockers.map((b) => b.title).join(", ")}</span>}
          {needsProof(t) && <Badge tone="amber">Proof needed</Badge>}
        </div>
        <div className="md:hidden text-xs text-slate-500 mt-0.5">{t.project}{me.role !== "member" ? ` · ${nameOf(t.ownerId)}` : ""}</div>
      </td>
      <td className="hidden md:table-cell text-slate-600">{t.project}</td>
      {me.role !== "member" && (
        <td className="hidden sm:table-cell text-slate-600">{userById(t.ownerId)?.name}</td>
      )}
      <td><StatusBadge status={st} /></td>
      <td className="hidden sm:table-cell">
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-16 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-indigo-500" style={{ width: `${t.pct}%` }} /></div>
          <span className="tabular-nums text-xs text-slate-500">{t.pct}%</span>
        </div>
      </td>
      <td><ImpactDots value={eff} confirmed={t.impactConfirmed !== null} /></td>
      <td className="hidden md:table-cell text-right tabular-nums">{taskPoints(s, t).toFixed(1)}</td>
      <td className="hidden lg:table-cell pr-3 text-right text-slate-500">{fmtDate(t.date)}</td>
    </tr>
  );
}
