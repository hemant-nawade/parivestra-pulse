// Owner: Member 4 — Task detail sheet (FR-20, FR-21, FR-22, BR-05, BR-06, BR-07, BR-08)
import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "../../layouts/ui";
import {
  actingUser, addComment, blockingDeps, canConfirmImpact, displayStatus, effectiveImpact, fmtDate, fmtDateTime,
  needsProof, nameOf, setProof, suggestImpact, taskPoints, useStore, type TaskRow,
} from "./data";
import { Btn, Drawer, Field, ImpactDots, ImpactReview, StatusBadge, inputCls, depLabel } from "./parts";

export default function TaskDetail({ taskId, onClose }: { taskId: string | null; onClose: () => void }) {
  const s = useStore();
  const task = s.tasks.find((t) => t.id === taskId) ?? null;
  return (
    <Drawer open={!!task} title={task?.title ?? ""} onClose={onClose}>
      {task && <Body task={task} />}
    </Drawer>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-2">{title}</h3>
      {children}
    </section>
  );
}

function Body({ task }: { task: TaskRow }) {
  const s = useStore();
  const me = actingUser(s);
  const isOwner = task.ownerId === me.id;
  const status = displayStatus(s, task);
  const blockers = blockingDeps(s, task.id);
  const logs = [...(s.logs[task.id] ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const comments = s.comments.filter((c) => c.entity === "task" && c.entityId === task.id);
  const eff = effectiveImpact(task);
  const canConfirm = canConfirmImpact(s, task);

  const [proof, setProofText] = useState(task.proofUrl);
  const [proofErr, setProofErr] = useState<string | null>(null);
  const [comment, setComment] = useState("");
  const [commentErr, setCommentErr] = useState<string | null>(null);
  const [impactErr, setImpactErr] = useState<string | null>(null);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={status} />
        <Badge>{task.project}</Badge>
        <span className="text-xs text-slate-500">{nameOf(task.ownerId)} · {fmtDate(task.date)}</span>
      </div>

      {task.description && <p className="text-sm text-slate-600">{task.description}</p>}

      <div className="grid grid-cols-3 gap-3">
        {[
          ["Done", `${task.pct}%`],
          ["Hours", String(task.hours)],
          ["Points", taskPoints(s, task).toFixed(1)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg border border-slate-200 px-3 py-2">
            <div className="text-xs text-slate-500">{k}</div>
            <div className="text-lg font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      {blockers.length > 0 && (
        <Section title="Blocked by">
          <ul className="space-y-2">
            {blockers.map((d) => (
              <li key={d.id} className="rounded-lg border border-rose-100 bg-rose-50/60 px-3 py-2 text-sm">
                <div className="font-medium text-rose-800">{d.title}</div>
                <div className="text-xs text-rose-700/80">{depLabel[d.status]} · needed by {fmtDate(d.neededBy)}</div>
              </li>
            ))}
          </ul>
          <Link to="/dependencies" className="mt-2 inline-block text-xs text-indigo-600 hover:underline">Open blockers</Link>
        </Section>
      )}

      <Section title="Impact (1-5)">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">{task.impactConfirmed !== null ? "Confirmed by lead" : "Suggested by member"}</div>
              {isOwner && task.impactConfirmed === null ? (
                <ImpactDots value={task.impactSuggested} onChange={(v) => setImpactErr(suggestImpact(task.id, v))} />
              ) : (
                <ImpactDots value={eff} confirmed={task.impactConfirmed !== null} />
              )}
            </div>
            {task.impactConfirmed !== null && task.impactSuggested !== null && task.impactSuggested !== task.impactConfirmed && (
              <span className="text-xs text-slate-500">Suggested {task.impactSuggested}</span>
            )}
          </div>
          {impactErr && <div role="alert" className="text-xs text-rose-600">{impactErr}</div>}
          {task.impactNote && <p className="text-sm text-slate-600 rounded-lg bg-slate-50 px-3 py-2">“{task.impactNote}”</p>}
          {canConfirm && task.impactConfirmed === null && task.impactSuggested !== null && <ImpactReview task={task} />}
          {canConfirm && task.impactConfirmed !== null && <ReconfirmHint />}
          {isOwner && task.impactConfirmed === null && !task.impactSuggested && (
            <p className="text-xs text-slate-500">Pick a score so your lead can confirm it.</p>
          )}
        </div>
      </Section>

      <Section title="Proof">
        {needsProof(task) && (
          <div role="alert" className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800">
            BR-05: impact 3 or more on a done task needs a proof link.
          </div>
        )}
        <form
          className="flex gap-2 items-start"
          onSubmit={(e) => { e.preventDefault(); setProofErr(setProof(task.id, proof)); }}
        >
          <div className="flex-1">
            <Field label="Proof link" error={proofErr}>
              <input value={proof} onChange={(e) => setProofText(e.target.value)} className={inputCls} placeholder="https://…" disabled={!isOwner && !canConfirm} />
            </Field>
          </div>
          {(isOwner || canConfirm) && <div className="pt-[22px]"><Btn type="submit" variant="ghost">Save</Btn></div>}
        </form>
        {task.proofUrl && (
          <a href={task.proofUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-indigo-600 hover:underline">Open proof</a>
        )}
      </Section>

      <Section title="Daily progress">
        {logs.length === 0 ? (
          <p className="text-sm text-slate-500">No end-of-day log yet. Progress shows here once the task is reported.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
            {logs.map((l) => (
              <li key={l.date} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>{fmtDate(l.date)}</span>
                <span className="text-slate-500 tabular-nums">{l.pct}% · {l.hours} h</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Comments">
        <ul className="space-y-3 mb-3">
          {comments.length === 0 && <li className="text-sm text-slate-500">No comments yet.</li>}
          {comments.map((c) => (
            <li key={c.id} className="text-sm">
              <div className="text-xs text-slate-500"><span className="font-medium text-slate-700">{nameOf(c.userId)}</span> · {fmtDateTime(c.at)}</div>
              <div className="mt-0.5">{c.body}</div>
            </li>
          ))}
        </ul>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const err = addComment("task", task.id, comment);
            setCommentErr(err);
            if (!err) setComment("");
          }}
          className="space-y-2"
        >
          <Field label="Add a comment" error={commentErr}>
            <textarea rows={2} value={comment} onChange={(e) => setComment(e.target.value)} className={inputCls} />
          </Field>
          <Btn type="submit" variant="ghost">Comment</Btn>
        </form>
      </Section>
    </>
  );
}

function ReconfirmHint() {
  return <p className="text-xs text-slate-400">Already confirmed. Changes are written to the audit log.</p>;
}
