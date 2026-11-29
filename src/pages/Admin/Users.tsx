// Owner: Member 2 — Admin users (FR-04, BR-17)
import { useMemo, useState } from "react";
import { Search, Lock, X } from "lucide-react";
import { PageHeader, Card, Badge, Button } from "../../layouts/ui";
import {
  useStore, approveUser, setUserStatus, unlockUser, resetPassword, adminUpdateUser, type AppUser,
} from "./store";
import type { Role } from "../../data/dummy";

const roles: Role[] = ["member", "lead", "finance", "admin"];
const statusTone = { active: "green", pending: "amber", disabled: "slate" } as const;
const field = "mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white outline-none focus:border-indigo-500";

export default function AdminUsers() {
  const { users, settings, audit } = useStore();
  const [q, setQ] = useState("");
  const [team, setTeam] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [editing, setEditing] = useState<AppUser | null>(null);
  const [resetting, setResetting] = useState<AppUser | null>(null);
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null);

  const flash = (text: string, bad = false) => { setToast({ text, bad }); setTimeout(() => setToast(null), 2500); };

  const list = useMemo(() => users.filter((u) =>
    (!q || (u.name + u.loginId).toLowerCase().includes(q.toLowerCase())) &&
    (!team || u.team === team) && (!role || u.role === role) && (!status || u.status === status)
  ), [users, q, team, role, status]);

  const pending = users.filter((u) => u.status === "pending").length;
  const isLocked = (u: AppUser) => !!u.lockedUntil && u.lockedUntil > Date.now();

  return (
    <div className="space-y-6">
      <PageHeader title="Users" subtitle={`${users.length} accounts · ${pending} waiting for approval`} />

      <div className="grid sm:grid-cols-4 gap-4">
        {(["active", "pending", "disabled"] as const).map((s) => (
          <Card key={s}><div className="text-xs uppercase text-slate-500">{s}</div><div className="text-2xl font-semibold">{users.filter((u) => u.status === s).length}</div></Card>
        ))}
        <Card><div className="text-xs uppercase text-slate-500">Locked</div><div className="text-2xl font-semibold">{users.filter(isLocked).length}</div></Card>
      </div>

      <Card className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-48">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or user ID"
            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm outline-none focus:border-indigo-500" />
        </div>
        <select value={team} onChange={(e) => setTeam(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All teams</option>{settings.teams.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white capitalize">
          <option value="">All roles</option>{roles.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white">
          <option value="">All status</option><option>active</option><option>pending</option><option>disabled</option>
        </select>
      </Card>

      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-slate-500 text-left">
            <tr><th className="p-3">Name</th><th>User ID</th><th>Team</th><th>Role</th><th>Status</th><th className="text-right pr-4">Actions</th></tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className="border-t border-slate-100">
                <td className="p-3 font-medium">{u.name}</td>
                <td className="text-slate-600">{u.loginId}</td>
                <td>{u.team}</td>
                <td className="capitalize">{u.role}</td>
                <td className="space-x-1">
                  <Badge tone={statusTone[u.status]}>{u.status}</Badge>
                  {isLocked(u) && <Badge tone="red"><Lock size={10} className="inline -mt-0.5" /> locked</Badge>}
                  {u.mustChangePassword && <Badge tone="indigo">temp password</Badge>}
                </td>
                <td className="pr-4">
                  <div className="flex justify-end gap-3 text-xs font-medium whitespace-nowrap">
                    {u.status === "pending" && <button className="text-emerald-600" onClick={async () => { const e = await approveUser(u.id); e ? flash(e, true) : flash(`${u.name} approved`); }}>Approve</button>}
                    {isLocked(u) && <button className="text-rose-600" onClick={async () => { const e = await unlockUser(u.id); e ? flash(e, true) : flash(`${u.name} unlocked`); }}>Unlock</button>}
                    <button className="text-indigo-600" onClick={() => setEditing(u)}>Edit</button>
                    <button className="text-slate-600" onClick={() => setResetting(u)}>Reset password</button>
                    {u.status !== "disabled" ? (
                      <button className="text-slate-500" onClick={async () => { const e = await setUserStatus(u.id, "disabled"); e ? flash(e, true) : flash(`${u.name} disabled`); }}>Disable</button>
                    ) : (
                      <button className="text-emerald-600" onClick={async () => { const e = await setUserStatus(u.id, "active"); e ? flash(e, true) : flash(`${u.name} enabled`); }}>Enable</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-400">No users match these filters</td></tr>}
          </tbody>
        </table>
      </Card>

      <Card>
        <div className="font-medium mb-3">Audit log</div>
        {audit.length === 0 ? <div className="text-sm text-slate-400">No admin actions yet</div> : (
          <ul className="text-sm divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {audit.slice(0, 30).map((a, i) => (
              <li key={i} className="py-2 flex justify-between gap-4">
                <span><b>{a.actor}</b> · {a.action} · <span className="text-slate-500">{a.target}</span></span>
                <span className="text-xs text-slate-400 whitespace-nowrap">{a.at}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {editing && <EditModal user={editing} teams={settings.teams} onClose={() => setEditing(null)} onSaved={(t) => { setEditing(null); flash(t); }} />}
      {resetting && <ResetModal user={resetting} onClose={() => setResetting(null)} onSaved={(t) => { setResetting(null); flash(t); }} />}

      {toast && (
        <div className={`fixed bottom-6 right-6 rounded-lg px-4 py-2.5 text-sm text-white shadow-lg ${toast.bad ? "bg-rose-600" : "bg-slate-900"}`}>{toast.text}</div>
      )}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 bg-slate-900/40 grid place-items-center p-4 z-50" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-2xl p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function EditModal({ user, teams, onClose, onSaved }: { user: AppUser; teams: string[]; onClose: () => void; onSaved: (t: string) => void }) {
  const [f, setF] = useState({ name: user.name, loginId: user.loginId, team: user.team, role: user.role });
  const [error, setError] = useState("");
  async function save() {
    if (!f.name.trim()) return setError("Name is required");
    const e = await adminUpdateUser(user.id, f);
    if (e) return setError(e);
    onSaved(`${f.name} updated`);
  }
  return (
    <Modal title={`Edit ${user.name}`} onClose={onClose}>
      <label className="block text-sm">Full name<input className={field} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      <label className="block text-sm">User ID<input className={field} value={f.loginId} onChange={(e) => setF({ ...f, loginId: e.target.value.toLowerCase() })} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm">Team
          <select className={field} value={f.team} onChange={(e) => setF({ ...f, team: e.target.value })}>{teams.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label className="block text-sm">Role
          <select className={field + " capitalize"} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>{roles.map((r) => <option key={r}>{r}</option>)}</select>
        </label>
      </div>
      {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Save</Button></div>
    </Modal>
  );
}

function ResetModal({ user, onClose, onSaved }: { user: AppUser; onClose: () => void; onSaved: (t: string) => void }) {
  const [temp, setTemp] = useState("");
  const [error, setError] = useState("");
  function generate() {
    const chars = "abcdefghjkmnpqrstuvwxyz";
    let s = ""; for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
    setTemp(s + Math.floor(10 + Math.random() * 89));
  }
  async function save() {
    const e = await resetPassword(user.id, temp);
    if (e) return setError(e);
    onSaved(`Temporary password set for ${user.name}`);
  }
  return (
    <Modal title={`Reset password · ${user.name}`} onClose={onClose}>
      <p className="text-sm text-slate-500">Set a temporary password and share it with {user.name.split(" ")[0]} privately. They must change it on next login.</p>
      <div className="flex gap-2">
        <input className={field + " mt-0"} value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="Temporary password" />
        <Button variant="ghost" onClick={generate}>Generate</Button>
      </div>
      {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
      <div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button onClick={save}>Set password</Button></div>
    </Modal>
  );
}
