// Owner: Member 4 — small UI pieces used by Tasks, Review and Dependencies.
// Shared look comes from ../../layouts/ui (Card, Badge, ...). These only add what ui.tsx does not have
// (drawer, tabs, impact dots, disabled buttons, form fields).
import { useEffect, useState, type ReactNode } from "react";
import { X, Inbox } from "lucide-react";
import { Badge } from "../../layouts/ui";
import { users, type TaskStatus } from "../../data/dummy";
import {
  actingUser, canConfirmImpact, confirmImpact, effectiveImpact, setActingUser, useStore,
  type DepStatus, type TaskRow,
} from "./data";

export const inputCls =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 " +
  "focus:outline-none focus:ring-2 focus:ring-indigo-500/40 focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400";

export function Btn({ children, onClick, variant = "primary", type = "button", disabled, small }: {
  children: ReactNode; onClick?: () => void; variant?: "primary" | "ghost" | "danger";
  type?: "button" | "submit"; disabled?: boolean; small?: boolean;
}) {
  const cls = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700",
    ghost: "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50",
    danger: "bg-white border border-rose-300 text-rose-700 hover:bg-rose-50",
  }[variant];
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg font-medium transition-colors duration-150 disabled:opacity-50 disabled:cursor-not-allowed ${small ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-sm"} ${cls}`}
    >
      {children}
    </button>
  );
}

export function Field({ label, error, hint, children }: { label: string; error?: string | null; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-slate-600 mb-1">{label}</span>
      {children}
      {hint && !error && <span className="block text-xs text-slate-400 mt-1">{hint}</span>}
      {error && <span role="alert" className="block text-xs text-rose-600 mt-1">{error}</span>}
    </label>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150 ${
            value === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
          }`}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1.5 text-xs text-slate-400">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-12 px-4">
      <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
        <Inbox className="h-6 w-6 text-slate-400" aria-hidden />
      </div>
      <div className="font-medium text-slate-800">{title}</div>
      {hint && <div className="text-sm text-slate-500 mt-1 max-w-sm">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Right-hand sheet. Esc or backdrop click closes it. */
export function Drawer({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} aria-hidden />
      <aside role="dialog" aria-modal="true" aria-label={title} className="relative w-full max-w-md bg-white shadow-xl overflow-y-auto">
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 bg-white border-b border-slate-100 px-5 py-4">
          <h2 className="text-base font-semibold leading-snug">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5 space-y-5">{children}</div>
      </aside>
    </div>
  );
}

/** Impact 1-5 as dots. Pass onChange to make it editable. */
export function ImpactDots({ value, onChange, confirmed }: { value: number | null; onChange?: (v: number) => void; confirmed?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1" role={onChange ? "radiogroup" : "img"} aria-label={value ? `Impact ${value} of 5` : "Impact not scored"}>
      {[1, 2, 3, 4, 5].map((n) => {
        const on = value !== null && n <= value;
        const dot = <span className={`block h-3 w-3 rounded-full ${on ? "bg-indigo-600" : "bg-slate-200"}`} />;
        return onChange ? (
          <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`Impact ${n}`} onClick={() => onChange(n)} className="p-1 -m-0.5 rounded hover:bg-slate-100">
            {dot}
          </button>
        ) : (
          <span key={n}>{dot}</span>
        );
      })}
      {confirmed && <span className="ml-1 text-xs text-emerald-600" title="Confirmed by lead">✓</span>}
    </span>
  );
}

export const statusTone: Record<TaskStatus, "green" | "indigo" | "red" | "slate" | "amber"> = {
  done: "green", in_progress: "indigo", blocked: "red", planned: "slate", dropped: "amber",
};
const statusLabel: Record<TaskStatus, string> = {
  done: "Done", in_progress: "In progress", blocked: "Blocked", planned: "Planned", dropped: "Dropped",
};
export const StatusBadge = ({ status }: { status: TaskStatus }) => <Badge tone={statusTone[status]}>{statusLabel[status]}</Badge>;

export const depTone: Record<DepStatus, "green" | "indigo" | "red" | "slate" | "amber"> = {
  open: "red", acknowledged: "amber", in_progress: "indigo", resolved: "green", wont_do: "slate",
};
export const depLabel: Record<DepStatus, string> = {
  open: "Open", acknowledged: "Acknowledged", in_progress: "In progress", resolved: "Resolved", wont_do: "Won't do",
};

const SHOW_VIEW_AS = false;

/**
 * DEMO ONLY. Login (Member 2) aane tak role badal ke BR-08 / BR-15 test karne ke liye.
 * Jab useAuth ready ho, ye component hata do aur actingUser() ko real user se replace karo.
 */
export function ViewAs() {
  // Real login aa gaya hai, isliye demo switch band hai. Wapas chahiye toh ye line hata do.
  if (!SHOW_VIEW_AS) return null;
  const s = useStore();
  const me = actingUser(s);
  return (
    <label className="flex items-center gap-2 text-xs text-slate-500">
      <span className="hidden sm:inline">Demo: view as</span>
      <select
        aria-label="View as user"
        value={me.id}
        onChange={(e) => setActingUser(e.target.value)}
        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700"
      >
        {users.filter((u) => u.status === "active").map((u) => (
          <option key={u.id} value={u.id}>{u.name} · {u.role}</option>
        ))}
      </select>
    </label>
  );
}

/**
 * FR-21 / BR-08: lead or admin confirms the member's impact score.
 * Same score = one-tap confirm. Different score = note is required.
 */
export function ImpactReview({ task, onDone, compact }: { task: TaskRow; onDone?: () => void; compact?: boolean }) {
  const s = useStore();
  const suggested = effectiveImpact(task) ?? 3;
  const [score, setScore] = useState<number>(suggested);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);

  if (!canConfirmImpact(s, task)) return null;
  const changed = score !== suggested;

  const submit = (sc: number, n: string) => {
    const err = confirmImpact(task.id, sc, n);
    setError(err);
    if (!err) { setChanging(false); onDone?.(); }
  };

  if (!changing && !compact) {
    return (
      <div className="space-y-2">
        <div className="flex gap-2">
          <Btn small onClick={() => submit(suggested, "")}>Confirm {suggested}</Btn>
          <Btn small variant="ghost" onClick={() => setChanging(true)}>Change score</Btn>
        </div>
        {error && <div role="alert" className="text-xs text-rose-600">{error}</div>}
      </div>
    );
  }
  if (!changing && compact) {
    return (
      <div className="flex flex-col items-end gap-1">
        <div className="flex gap-2">
          <Btn small variant="ghost" onClick={() => setChanging(true)}>Change</Btn>
          <Btn small onClick={() => submit(suggested, "")}>Confirm</Btn>
        </div>
        {error && <div role="alert" className="text-xs text-rose-600">{error}</div>}
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3 w-full">
      <div className="flex items-center gap-3">
        <span className="text-xs text-slate-500">Your score</span>
        <ImpactDots value={score} onChange={setScore} />
      </div>
      <Field label={changed ? "Note (required, you changed the score)" : "Note (optional)"} error={error}>
        <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Why this score?" />
      </Field>
      <div className="flex gap-2">
        <Btn small onClick={() => submit(score, note)}>Confirm {score}</Btn>
        <Btn small variant="ghost" onClick={() => { setChanging(false); setScore(suggested); setError(null); }}>Cancel</Btn>
      </div>
    </div>
  );
}
