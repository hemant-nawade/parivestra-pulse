// Shared components — poori app inhi se common look paati hai.
import type { ReactNode } from "react";

export function Logo({ light = true, size = 32 }: { light?: boolean; size?: number }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
        <rect width="64" height="64" rx="16" fill={light ? "#12233d" : "#0b1629"} />
        <path d="M10 34h11l5-13 8 26 6-17 4 4h10" fill="none" stroke="#27c1c4" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="leading-tight">
        <div className={`font-bold tracking-tight ${light ? "text-white" : "text-slate-900"}`}>Parivestra</div>
        <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-indigo-400">Pulse</div>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: {
  title: string; subtitle?: string; owner?: string; action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between mb-6 gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="text-slate-500 text-sm mt-1">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`bg-white rounded-2xl border border-slate-200/80 p-5 ${className}`}>{children}</div>;
}

export function Kpi({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="relative overflow-hidden bg-white rounded-2xl border border-slate-200/80 p-5">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-500 to-indigo-300" />
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</div>
      <div className="text-[1.65rem] font-bold tracking-tight mt-1.5 text-slate-900">{value}</div>
      {note && <div className="text-xs font-medium text-emerald-600 mt-1">{note}</div>}
    </div>
  );
}

export function Badge({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "green" | "amber" | "red" | "indigo" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700 ring-slate-200",
    green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    amber: "bg-amber-50 text-amber-700 ring-amber-200",
    red: "bg-rose-50 text-rose-700 ring-rose-200",
    indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  };
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset capitalize ${tones[tone]}`}>{children}</span>;
}

export function Button({ children, onClick, variant = "primary", type = "button", disabled }: {
  children: ReactNode; onClick?: () => void; variant?: "primary" | "ghost"; type?: "button" | "submit"; disabled?: boolean;
}) {
  const cls = variant === "primary"
    ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700"
    : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50";
  return (
    <button type={type} onClick={onClick} disabled={disabled}
      className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-50 ${cls}`}>
      {children}
    </button>
  );
}

/** Development ke time ka "To build" box. Final app mein nahi dikhta. */
export function TodoBox(_: { items: string[] }) {
  return null;
}

export const inr = (n: number) => "₹ " + Math.round(n).toLocaleString("en-IN");
