// Owner: Member 4 — Lead review queue (FR-21) · BR-08, BR-16, BR-17
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader, Card, Badge } from "../../layouts/ui";
import {
  actingUser, effectiveImpact, fmtDate, nameOf, reviewReport, unlockReport, useStore, userById,
  visibleReports, visibleTasks, type ReportRow,
} from "./data";
import { Btn, EmptyState, Field, ImpactDots, ImpactReview, Tabs, ViewAs, inputCls } from "./parts";
import TaskDetail from "./TaskDetail";

type Tab = "impact" | "reports";

export default function Review() {
  const s = useStore();
  const me = actingUser(s);
  const [tab, setTab] = useState<Tab>("impact");
  const [openId, setOpenId] = useState<string | null>(null);

  const allowed = me.role === "lead" || me.role === "admin";

  // Impact scores waiting for a lead: member suggested, nobody confirmed, some work was logged.
  const pendingTasks = useMemo(
    () => visibleTasks(s).filter((t) => t.impactConfirmed === null && t.impactSuggested !== null && t.pct > 0),
    [s],
  );
  // Reports that need a lead's eye: late / missed first, then submitted-but-unreviewed.
  const reports = useMemo(() => {
    const rank = { missed: 0, late: 1, on_time: 2, pending: 3, leave: 4 } as const;
    return visibleReports(s)
      .filter((r) => r.status !== "leave" && (r.status !== "on_time" || !r.reviewedBy))
      .sort((a, b) => rank[a.status] - rank[b.status]);
  }, [s]);

  const scope = me.role === "admin" ? "all teams" : `team ${me.team}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Review queue"
        subtitle={allowed ? `Confirm impact scores and check reports for ${scope}.` : "Only team leads and admins can review."}
        action={<ViewAs />}
      />

      {!allowed ? (
        <Card>
          <EmptyState
            title="Nothing to review here"
            hint="The review queue is for team leads and admins. Switch the demo user to a lead to try it."
            action={<Link to="/tasks" className="text-sm font-medium text-indigo-600 hover:underline">Go to my tasks</Link>}
          />
        </Card>
      ) : (
        <>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "impact", label: "Impact to confirm", count: pendingTasks.length },
              { id: "reports", label: "Reports", count: reports.length },
            ]}
          />

          {tab === "impact" && (
            pendingTasks.length === 0 ? (
              <Card><EmptyState title="All caught up" hint="No impact scores are waiting for confirmation." /></Card>
            ) : (
              <div className="space-y-3">
                {pendingTasks.map((t) => (
                  <Card key={t.id}>
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0">
                        <button className="font-medium text-left hover:text-indigo-700 focus:outline-none focus:underline" onClick={() => setOpenId(t.id)}>{t.title}</button>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {nameOf(t.ownerId)} · {t.project} · {t.pct}% done · {t.hours} h
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <span className="text-xs text-slate-500">{nameOf(t.ownerId).split(" ")[0]} suggested</span>
                          <ImpactDots value={effectiveImpact(t)} />
                        </div>
                      </div>
                      <div className="sm:w-72 shrink-0 sm:flex sm:justify-end"><ImpactReview task={t} compact /></div>
                    </div>
                  </Card>
                ))}
              </div>
            )
          )}

          {tab === "reports" && (
            reports.length === 0 ? (
              <Card><EmptyState title="No reports to review" hint="Late, missed and unreviewed reports will show up here." /></Card>
            ) : (
              <div className="space-y-3">
                {reports.map((r) => <ReportCard key={r.userId + r.date} r={r} />)}
              </div>
            )
          )}

          <p className="text-xs text-slate-500">
            Revenue entries waiting for confirmation are reviewed in <Link to="/revenue" className="text-indigo-600 hover:underline">Revenue</Link>.
          </p>
        </>
      )}

      <TaskDetail taskId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

const reportTone = { missed: "red", late: "amber", on_time: "green", pending: "slate", leave: "indigo" } as const;
const reportLabel = { missed: "Missed", late: "Late", on_time: "On time", pending: "Pending", leave: "On leave" } as const;

function ReportCard({ r }: { r: ReportRow }) {
  useStore();
  const [mode, setMode] = useState<"none" | "unlock" | "review">("none");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const submit = () => {
    const e = mode === "unlock" ? unlockReport(r.userId, r.date, text) : reviewReport(r.userId, r.date, text);
    setErr(e);
    if (!e) { setMode("none"); setText(""); }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-medium">{nameOf(r.userId)} <span className="text-slate-400 font-normal">· {userById(r.userId)?.team}</span></div>
          <div className="text-xs text-slate-500 mt-0.5">Report for {fmtDate(r.date)} · {r.hours} h</div>
          {r.reviewedBy && (
            <div className="text-xs text-emerald-700 mt-1">Reviewed by {nameOf(r.reviewedBy)}{r.reviewComment ? `: “${r.reviewComment}”` : ""}</div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={reportTone[r.status]}>{reportLabel[r.status]}</Badge>
          {r.locked && <Badge tone="slate">Locked</Badge>}
        </div>
      </div>

      {mode === "none" ? (
        <div className="mt-3 flex gap-2">
          {r.locked && <Btn small variant="ghost" onClick={() => setMode("unlock")}>Unlock with comment</Btn>}
          {!r.locked && !r.reviewedBy && r.status !== "pending" && <Btn small onClick={() => setMode("review")}>Mark reviewed</Btn>}
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <Field
            label={mode === "unlock" ? "Why are you unlocking this report? (required)" : "Comment (optional)"}
            error={err}
          >
            <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} className={inputCls} />
          </Field>
          <div className="flex gap-2">
            <Btn small onClick={submit}>{mode === "unlock" ? "Unlock report" : "Save review"}</Btn>
            <Btn small variant="ghost" onClick={() => { setMode("none"); setErr(null); setText(""); }}>Cancel</Btn>
          </div>
        </div>
      )}
    </Card>
  );
}
