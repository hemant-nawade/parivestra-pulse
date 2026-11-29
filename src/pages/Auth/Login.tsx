// Owner: Member 2 — Login (FR-02, FR-05, BR-18)
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import AuthLayout from "./AuthLayout";
import { hardNavigate } from "../../lib/env";
import { LIVE } from "../../lib/supabase";
import { Eye, EyeOff, Lock } from "lucide-react";
import { login, homeFor, changePassword, passwordError, type AppUser } from "../Admin/store";

const input = "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

export default function Login() {
  const loc = useLocation();
  const from = (loc.state as { from?: string } | null)?.from;
  // Full reload taaki saare modules naye logged-in user ke saath load hon
  const go = (path: string) => hardNavigate(path);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [mustChange, setMustChange] = useState<AppUser | null>(null);

  const [busy, setBusy] = useState(false);
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!loginId || !password) return setError("Enter user ID and password");
    setBusy(true);
    const res = await login(loginId, password);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    if (res.user.mustChangePassword) return setMustChange(res.user);
    go(from && from !== "/" ? from : homeFor(res.user.role));
  }

  if (mustChange) return <ChangePassword user={mustChange} onDone={() => go(homeFor(mustChange.role))} />;

  return (
    <AuthLayout>
      <form onSubmit={onSubmit} className="space-y-5">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Welcome back</h1>
          <p className="text-sm text-slate-500 mt-1">Log in to Parivestra Pulse with your user ID</p>
        </div>

        <label className="block text-sm">User ID
          <input className={input} value={loginId} onChange={(e) => setLoginId(e.target.value)} placeholder="riya.sharma" autoComplete="username" />
        </label>

        <label className="block text-sm">Password
          <div className="relative">
            <input type={show ? "text" : "password"} className={input + " pr-16"} value={password}
              onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
            <button type="button" onClick={() => setShow(!show)}
              className="absolute right-2 top-1/2 -translate-y-1/2 mt-0.5 text-xs text-slate-500 flex items-center gap-1">
              {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? "Hide" : "Show"}
            </button>
          </div>
        </label>

        {error && (
          <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2 flex items-start gap-2">
            {error.includes("locked") && <Lock size={14} className="mt-0.5 shrink-0" />} {error}
          </div>
        )}

        <button disabled={busy} className="w-full rounded-xl bg-indigo-600 text-white py-2.5 font-semibold shadow-sm shadow-indigo-600/30 hover:bg-indigo-700 disabled:opacity-60">{busy ? "Logging in…" : "Log in"}</button>

        <p className="text-xs text-slate-500 text-center">
          New here? <Link to="/signup" className="text-indigo-600 font-medium">Create account</Link> · Forgot password? Ask admin
        </p>

        {!LIVE && <div className="rounded-xl border border-dashed border-slate-300 p-3">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">Demo accounts · tap to fill</div>
          <div className="grid grid-cols-3 gap-2">
            {[["admin", "admin123", "Admin"], ["aman.verma", "pulse123", "Lead"], ["riya.sharma", "pulse123", "Member"]].map(([id, pw, r]) => (
              <button key={id} type="button" onClick={() => { setLoginId(id); setPassword(pw); setError(""); }}
                className="rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 px-2 py-2 text-xs text-left">
                <div className="font-semibold">{r}</div><div className="text-slate-500 truncate">{id}</div>
              </button>
            ))}
          </div>
        </div>}
      </form>
    </AuthLayout>
  );
}

function ChangePassword({ user, onDone }: { user: AppUser; onDone: () => void }) {
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const err = passwordError(p1);
    if (err) return setError(err);
    if (p1 !== p2) return setError("Passwords do not match");
    if (user.password && p1 === user.password) return setError("New password must be different from the temporary one");
    const e2 = await changePassword(user.id, p1);
    if (e2) return setError(e2);
    onDone();
  }
  return (
    <AuthLayout>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold">Set a new password</h1>
          <p className="text-sm text-slate-500">Admin reset your password. Choose a new one to continue.</p>
        </div>
        <label className="block text-sm">New password<input type="password" className={input} value={p1} onChange={(e) => setP1(e.target.value)} /></label>
        <label className="block text-sm">Confirm password<input type="password" className={input} value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        {error && <div className="rounded-lg bg-rose-50 text-rose-700 text-sm px-3 py-2">{error}</div>}
        <button className="w-full rounded-xl bg-indigo-600 text-white py-2.5 font-semibold hover:bg-indigo-700">Save and continue</button>
      </form>
    </AuthLayout>
  );
}
