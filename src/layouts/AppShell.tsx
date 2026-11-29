// App ka common layout: sidebar (role ke hisaab se), topbar, mobile menu.
import { useEffect, useState } from "react";
import { NavLink, Outlet, Link, useLocation } from "react-router-dom";
import {
  Sun, FileText, ListChecks, ClipboardCheck, AlertTriangle, IndianRupee,
  BarChart3, Users, Building2, UserCog, Settings, Bell, LogOut, Menu, X,
} from "lucide-react";
import { Logo } from "./ui";
import { hardNavigate } from "../lib/env";
import { notifications } from "../data/dummy";
import { useStore, logout } from "../pages/Admin/store";
import type { Role } from "../data/dummy";

type Item = { to: string; label: string; icon: typeof Sun; roles?: Role[] };
const nav: { section: string; items: Item[] }[] = [
  { section: "My work", items: [
    { to: "/today", label: "Today's plan", icon: Sun, roles: ["member", "lead", "admin"] },
    { to: "/report", label: "End of day", icon: FileText, roles: ["member", "lead", "admin"] },
    { to: "/tasks", label: "Tasks", icon: ListChecks },
    { to: "/dependencies", label: "Blockers", icon: AlertTriangle },
    { to: "/revenue", label: "Revenue", icon: IndianRupee },
    { to: "/analytics/me", label: "My analytics", icon: BarChart3, roles: ["member", "lead", "admin"] },
  ]},
  { section: "Lead", items: [
    { to: "/team", label: "Team", icon: Users, roles: ["lead", "admin"] },
    { to: "/review", label: "Review queue", icon: ClipboardCheck, roles: ["lead", "admin"] },
  ]},
  { section: "Admin", items: [
    { to: "/admin", label: "Company", icon: Building2, roles: ["admin"] },
    { to: "/admin/users", label: "Users", icon: UserCog, roles: ["admin"] },
    { to: "/admin/settings", label: "Settings", icon: Settings, roles: ["admin"] },
  ]},
];

const initials = (n: string) => n.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

function todayLabel() {
  return new Date().toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
}

export default function AppShell() {
  const { users, sessionUserId } = useStore();
  const me = users.find((u) => u.id === sessionUserId)!;
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const unread = notifications.filter((n) => !n.read).length;

  const sections = nav
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.roles || i.roles.includes(me.role)) }))
    .filter((g) => g.items.length);

  const doLogout = async () => { await logout(); hardNavigate("/login"); };
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => { setToast((e as CustomEvent).detail); clearTimeout(t); t = setTimeout(() => setToast(null), 3500); };
    window.addEventListener("pulse-toast", on);
    return () => { window.removeEventListener("pulse-toast", on); clearTimeout(t); };
  }, []);

  const Sidebar = (
    <div className="flex h-full flex-col bg-gradient-to-b from-navy-900 to-navy-950 text-slate-300">
      <div className="flex items-center justify-between px-5 py-5">
        <Logo />
        <button className="md:hidden text-slate-400" onClick={() => setOpen(false)} aria-label="Close menu"><X size={20} /></button>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-6">
        {sections.map((g) => (
          <div key={g.section}>
            <div className="px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">{g.section}</div>
            <div className="space-y-0.5">
              {g.items.map(({ to, label, icon: Icon }) => (
                <NavLink key={to} to={to} end onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      isActive
                        ? "bg-indigo-500/15 text-white ring-1 ring-inset ring-indigo-400/30"
                        : "hover:bg-white/5 hover:text-white"
                    }`}>
                  {({ isActive }) => (<>
                    <Icon size={17} className={isActive ? "text-indigo-300" : "text-slate-500 group-hover:text-slate-300"} />
                    {label}
                  </>)}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-xl bg-white/5 p-3 flex items-center gap-3">
        <div className="h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-indigo-400 to-indigo-700 grid place-items-center text-xs font-bold text-white">{initials(me.name)}</div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{me.name}</div>
          <div className="truncate text-xs capitalize text-slate-400">{me.role} · {me.team}</div>
        </div>
        <button onClick={doLogout} className="text-slate-400 hover:text-white" title="Log out" aria-label="Log out"><LogOut size={17} /></button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      <aside className="hidden md:block w-64 shrink-0 sticky top-0 h-screen">{Sidebar}</aside>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72">{Sidebar}</aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-white/85 backdrop-blur border-b border-slate-200/80 flex items-center justify-between px-4 md:px-8">
          <div className="flex items-center gap-3">
            <button className="md:hidden text-slate-600" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
            <div>
              <div className="text-sm font-semibold text-slate-900">Hi, {me.name.split(" ")[0]} 👋</div>
              <div className="text-xs text-slate-500 hidden sm:block">{todayLabel()}</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Link to="/notifications" aria-label="Notifications"
              className={`relative grid h-10 w-10 place-items-center rounded-xl border transition ${loc.pathname === "/notifications" ? "border-indigo-300 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
              <Bell size={18} />
              {unread > 0 && <span className="absolute -top-1 -right-1 h-5 min-w-5 px-1 rounded-full bg-gold-500 text-[10px] font-bold text-navy-950 grid place-items-center ring-2 ring-white">{unread}</span>}
            </Link>
            <div className="hidden sm:flex items-center gap-2.5 rounded-xl border border-slate-200 py-1.5 pl-1.5 pr-3">
              <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-indigo-400 to-indigo-700 grid place-items-center text-[11px] font-bold text-white">{initials(me.name)}</div>
              <span className="text-xs font-semibold capitalize text-slate-700">{me.role}</span>
            </div>
          </div>
        </header>
        <main className="flex-1 p-4 md:p-8 w-full max-w-[1400px] mx-auto">
          <Outlet />
        </main>
        <footer className="px-8 py-4 text-xs text-slate-400 text-center">Parivestra Ventures · Internal use · Future. Intelligent. Impactful.</footer>
        {toast && (
          <div role="status" className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[70] max-w-[90vw] rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg ${toast.bad ? "bg-rose-600" : "bg-navy-900"}`}>{toast.text}</div>
        )}
      </div>
    </div>
  );
}
