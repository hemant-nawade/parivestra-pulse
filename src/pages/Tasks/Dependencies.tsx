// Owner: Member 4 — Dependencies / blockers (FR-40, FR-41, FR-42) · BR-06, BR-13, BR-14, BR-15
import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { PageHeader, Card, Badge } from "../../layouts/ui";
import { users } from "../../data/dummy";
import {
  MAX_NEEDED_BY_DAYS, actingUser, addComment, advanceDependency, canActOnDep, daysOverdue, defaultNeededBy,
  addDays, escalationLevel, fmtDate, fmtDateTime, isOpenDep, nameOf, raiseDependency, todayIST, useStore,
  visibleDeps, SLA_DAYS, type DepRow, type Priority,
} from "./data";
import { Btn, Drawer, EmptyState, Field, Tabs, ViewAs, depLabel, depTone, inputCls } from "./parts";

type Tab = "raised" | "owned" | "team";

const LEVEL_TEXT: Record<number, string> = { 1: "L1 · owner reminded", 2: "L2 · lead notified", 3: "L3 · admin notified" };
const prioTone = { P1: "red", P2: "amber", P3: "slate" } as const;

export default function Dependencies() {
  const s = useStore();
  const me = actingUser(s);
  const [tab, setTab] = useState<Tab>("raised");
  const [raising, setRaising] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  const all = useMemo(() => visibleDeps(s), [s]);
  const tabs = useMemo(() => {
    const t: { id: Tab; label: string; count: number }[] = [
      { id: "raised", label: "Raised by me", count: all.filter((d) => d.raisedBy === me.id && isOpenDep(d)).length },
      { id: "owned", label: "Owned by me", count: all.filter((d) => d.ownerId === me.id && isOpenDep(d)).length },
    ];
    if (me.role === "lead" || me.role === "admin") {
      t.push({ id: "team", label: me.role === "admin" ? "Everyone" : "Team", count: all.filter(isOpenDep).length });
    }
    return t;
  }, [all, me]);

  // If the demo user changes, the "team" tab may disappear.
  const activeTab: Tab = tabs.some((t) => t.id === tab) ? tab : "raised";

  const list = useMemo(() => {
    const base = all.filter((d) =>
      activeTab === "raised" ? d.raisedBy === me.id : activeTab === "owned" ? d.ownerId === me.id : true,
    );
    const open = base.filter(isOpenDep).sort((a, b) => a.neededBy.localeCompare(b.neededBy));
    const closed = base.filter((d) => !isOpenDep(d));
    return { open, closed };
  }, [all, activeTab, me.id]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Blockers"
        subtitle="What you need from others, with an owner and a deadline."
        action={
          <div className="flex items-center gap-3">
            <ViewAs />
            {me.role !== "finance" && <Btn onClick={() => setRaising(true)}>Raise blocker</Btn>}
          </div>
        }
      />

      {me.role === "finance" ? (
        <Card><EmptyState title="Blockers are not part of your view" hint="Finance sees revenue only." /></Card>
      ) : (
        <>
          <Tabs tabs={tabs} value={activeTab} onChange={setTab} />

          {list.open.length === 0 ? (
            <Card>
              <EmptyState
                title={activeTab === "owned" ? "Nobody is waiting on you" : "No open blockers"}
                hint={activeTab === "owned" ? "Blockers assigned to you will show up here." : "Stuck on something? Raise a blocker so the right person is told."}
                action={activeTab !== "owned" ? <Btn onClick={() => setRaising(true)}>Raise blocker</Btn> : undefined}
              />
            </Card>
          ) : (
            <div className="grid md:grid-cols-2 gap-4">
              {list.open.map((d) => <DepCard key={d.id} d={d} />)}
            </div>
          )}

          {list.closed.length > 0 && (
            <div>
              <button className="text-sm text-slate-500 hover:text-slate-800" onClick={() => setShowClosed((v) => !v)}>
                {showClosed ? "Hide" : "Show"} closed ({list.closed.length})
              </button>
              {showClosed && (
                <div className="grid md:grid-cols-2 gap-4 mt-3">
                  {list.closed.map((d) => <DepCard key={d.id} d={d} />)}
                </div>
              )}
            </div>
          )}
        </>
      )}

      <RaiseDrawer open={raising} onClose={() => setRaising(false)} />
    </div>
  );
}

function DepCard({ d }: { d: DepRow }) {
  const s = useStore();
  const [mode, setMode] = useState<"none" | "resolve" | "wont_do">("none");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [showComments, setShowComments] = useState(false);

  const open = isOpenDep(d);
  const level = escalationLevel(d);
  const overdue = daysOverdue(d);
  const can = canActOnDep(s, d);
  const linked = d.linkedTasks.map((id) => s.tasks.find((t) => t.id === id)).filter(Boolean);
  const comments = s.comments.filter((c) => c.entity === "dependency" && c.entityId === d.id);
  const ownerLabel = d.ownerId ? nameOf(d.ownerId) : `${d.externalParty} (external)`;
  const dueToday = open && d.neededBy === todayIST();

  const move = (to: "acknowledged" | "in_progress") => setErr(advanceDependency(d.id, to));
  const close = () => {
    const e = advanceDependency(d.id, mode === "resolve" ? "resolved" : "wont_do", note);
    setErr(e);
    if (!e) { setMode("none"); setNote(""); }
  };

  return (
    <Card>
      <div className="flex justify-between items-start gap-3">
        <div className="min-w-0">
          <div className="font-medium">{d.title}</div>
          {d.details && <p className="text-sm text-slate-500 mt-0.5">{d.details}</p>}
        </div>
        <Badge tone={depTone[d.status]}>{depLabel[d.status]}</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mt-3">
        <Badge tone={prioTone[d.priority]}>{d.priority}</Badge>
        {overdue > 0 && <Badge tone="red">{overdue} {overdue === 1 ? "day" : "days"} overdue</Badge>}
        {dueToday && <Badge tone="amber">Due today</Badge>}
        {level > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> {LEVEL_TEXT[level]}
          </span>
        )}
      </div>

      <div className="text-xs text-slate-500 mt-2 space-y-0.5">
        <div>Raised by {nameOf(d.raisedBy)} · Owner: {ownerLabel}</div>
        <div>Needed by {fmtDate(d.neededBy)}{d.acknowledgedAt ? ` · Acknowledged ${fmtDateTime(d.acknowledgedAt)}` : open ? " · Not acknowledged yet" : ""}</div>
        {!open && d.resolvedAt && <div>{d.status === "resolved" ? "Resolved" : "Closed"} {fmtDateTime(d.resolvedAt)}{d.resolutionNote ? `: “${d.resolutionNote}”` : ""}</div>}
      </div>

      {linked.length > 0 && (
        <div className="mt-3 text-xs">
          <span className="text-slate-500">{open ? "Blocking: " : "Was blocking: "}</span>
          {linked.map((t) => <span key={t!.id} className="inline-block mr-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{t!.title}</span>)}
        </div>
      )}

      {open && can && mode === "none" && (
        <div className="mt-4 flex flex-wrap gap-2">
          {d.status === "open" && <Btn small onClick={() => move("acknowledged")}>Acknowledge</Btn>}
          {(d.status === "open" || d.status === "acknowledged") && <Btn small variant="ghost" onClick={() => move("in_progress")}>Start work</Btn>}
          <Btn small variant="ghost" onClick={() => setMode("resolve")}>Resolve</Btn>
          <Btn small variant="danger" onClick={() => setMode("wont_do")}>Won't do</Btn>
        </div>
      )}
      {open && !can && <p className="mt-3 text-xs text-slate-400">Only {ownerLabel} can update this blocker.</p>}

      {mode !== "none" && (
        <div className="mt-3 space-y-2">
          <Field label={mode === "resolve" ? "Resolution note (required)" : "Why won't this be done? (required)"} error={err}>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex gap-2">
            <Btn small onClick={close}>{mode === "resolve" ? "Mark resolved" : "Close blocker"}</Btn>
            <Btn small variant="ghost" onClick={() => { setMode("none"); setErr(null); setNote(""); }}>Cancel</Btn>
          </div>
        </div>
      )}
      {mode === "none" && err && <div role="alert" className="mt-2 text-xs text-rose-600">{err}</div>}

      <div className="mt-3 border-t border-slate-100 pt-2">
        <button className="text-xs text-slate-500 hover:text-slate-800" onClick={() => setShowComments((v) => !v)}>
          Comments ({comments.length})
        </button>
        {showComments && (
          <div className="mt-2 space-y-2">
            {comments.map((c) => (
              <div key={c.id} className="text-sm"><span className="font-medium">{nameOf(c.userId)}</span> <span className="text-xs text-slate-400">{fmtDateTime(c.at)}</span><div>{c.body}</div></div>
            ))}
            <form
              className="flex gap-2"
              onSubmit={(e) => { e.preventDefault(); if (!addComment("dependency", d.id, comment)) setComment(""); }}
            >
              <input aria-label="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} className={inputCls} placeholder="Add a comment" />
              <Btn type="submit" variant="ghost" small>Post</Btn>
            </form>
          </div>
        )}
      </div>
    </Card>
  );
}

/** FR-40 + BR-13. */
function RaiseDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Drawer open={open} title="Raise a blocker" onClose={onClose}>
      {/* Body is mounted only while open so the form resets every time. */}
      <RaiseForm onClose={onClose} />
    </Drawer>
  );
}

function RaiseForm({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const me = actingUser(s);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [priority, setPriority] = useState<Priority>("P2");
  const [neededBy, setNeededBy] = useState(defaultNeededBy("P2"));
  const [ownerKind, setOwnerKind] = useState<"person" | "external">("person");
  const [ownerId, setOwnerId] = useState("");
  const [externalParty, setExternalParty] = useState("");
  const [linked, setLinked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const myTasks = s.tasks.filter((t) => t.ownerId === me.id && t.status !== "done" && t.status !== "dropped");
  const today = todayIST();
  const maxDate = addDays(today, MAX_NEEDED_BY_DAYS);

  const changePriority = (p: Priority) => {
    setPriority(p);
    setNeededBy(defaultNeededBy(p)); // BR-13: SLA default follows priority
  };
  const toggle = (id: string) => setLinked((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  const submit = () => {
    const err = raiseDependency({ title, details, priority, ownerKind, ownerId, externalParty, neededBy, linkedTasks: linked });
    setError(err);
    if (!err) onClose();
  };

  return (
    <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Field label="What do you need?">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} placeholder="e.g. Images for course video 3" autoFocus />
      </Field>
      <Field label="Details (optional)">
        <textarea rows={2} value={details} onChange={(e) => setDetails(e.target.value)} className={inputCls} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Priority" hint={`Default deadline: +${SLA_DAYS[priority]} ${SLA_DAYS[priority] === 1 ? "day" : "days"}`}>
          <select value={priority} onChange={(e) => changePriority(e.target.value as Priority)} className={inputCls}>
            <option value="P1">P1 · urgent</option>
            <option value="P2">P2 · normal</option>
            <option value="P3">P3 · can wait</option>
          </select>
        </Field>
        <Field label="Needed by" hint={`Up to ${MAX_NEEDED_BY_DAYS} days from today`}>
          <input type="date" value={neededBy} min={today} max={maxDate} onChange={(e) => setNeededBy(e.target.value)} className={inputCls} />
        </Field>
      </div>

      <fieldset>
        <legend className="text-xs font-medium text-slate-600 mb-1">Who owns it?</legend>
        <div className="flex gap-4 text-sm mb-2">
          <label className="flex items-center gap-1.5"><input type="radio" checked={ownerKind === "person"} onChange={() => setOwnerKind("person")} /> Someone in Pulse</label>
          <label className="flex items-center gap-1.5"><input type="radio" checked={ownerKind === "external"} onChange={() => setOwnerKind("external")} /> External party</label>
        </div>
        {ownerKind === "person" ? (
          <select aria-label="Owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={inputCls}>
            <option value="">Choose a person</option>
            {users.filter((u) => u.status === "active" && u.id !== me.id).map((u) => (
              <option key={u.id} value={u.id}>{u.name} · {u.team}</option>
            ))}
          </select>
        ) : (
          <input aria-label="External party" value={externalParty} onChange={(e) => setExternalParty(e.target.value)} className={inputCls} placeholder="e.g. Nashik school office" />
        )}
      </fieldset>

      <fieldset>
        <legend className="text-xs font-medium text-slate-600 mb-1">Tasks this is blocking</legend>
        {myTasks.length === 0 ? (
          <p className="text-sm text-slate-500">You have no open tasks to link.</p>
        ) : (
          <div className="space-y-1.5">
            {myTasks.map((t) => (
              <label key={t.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={linked.includes(t.id)} onChange={() => toggle(t.id)} /> {t.title}
              </label>
            ))}
            <p className="text-xs text-slate-400">Linked tasks show as blocked until this is resolved.</p>
          </div>
        )}
      </fieldset>

      {error && <div role="alert" className="text-sm text-rose-600">{error}</div>}
      <div className="flex gap-2">
        <Btn type="submit">Raise blocker</Btn>
        <Btn variant="ghost" onClick={onClose}>Cancel</Btn>
      </div>
      <p className="text-xs text-slate-400">The owner is notified. If it is not acknowledged in 24 hours, or runs past the deadline, it escalates to their lead and then the admin.</p>
    </form>
  );
}

