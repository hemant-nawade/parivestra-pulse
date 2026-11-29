// Login / Signup ka common split-screen layout.
import type { ReactNode } from "react";
import { CheckCircle2 } from "lucide-react";
import { Logo } from "../../layouts/ui";

const points = [
  "Plan your day and report in under 7 minutes",
  "Score the impact of every task",
  "Link work to real revenue",
  "Clear blockers before they slow the team",
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-white">
      <div className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-gradient-to-br from-navy-900 via-navy-950 to-[#04252a] p-12 text-white">
        <div className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 h-96 w-96 rounded-full bg-gold-500/10 blur-3xl" />
        <Logo size={40} />
        <div className="relative max-w-md">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight">
            One place for the<br /><span className="text-indigo-300">whole team's pulse.</span>
          </h2>
          <p className="mt-4 text-slate-400">Daily plans, end-of-day reports, impact, revenue and blockers, all measurable week to week.</p>
          <ul className="mt-8 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm text-slate-200"><CheckCircle2 size={18} className="text-indigo-300 shrink-0" />{p}</li>
            ))}
          </ul>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[["94%", "reports on time"], ["142", "tasks done / wk"], ["₹3.4L", "revenue linked"]].map(([v, l]) => (
              <div key={l} className="rounded-xl bg-white/5 ring-1 ring-white/10 p-3">
                <div className="text-xl font-bold">{v}</div><div className="text-[11px] text-slate-400">{l}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="relative text-xs text-slate-500">Parivestra Ventures · Future. Intelligent. Impactful.</div>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-12 bg-slate-50 lg:bg-white">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8"><Logo light={false} /></div>
          {children}
        </div>
      </div>
    </div>
  );
}
