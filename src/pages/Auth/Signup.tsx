// Owner: Member 2 — Sign up (FR-01, BR-18)
import { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, XCircle } from "lucide-react";
import AuthLayout from "./AuthLayout";
import { useEffect } from "react";
import { useStore, signup, loginIdError, isIdTaken, isIdTakenRemote, passwordStrength, type UserStatus } from "../Admin/store";
import { LIVE } from "../../lib/supabase";
import { extras } from "../../lib/live";

const input = "mt-1 w-full rounded-xl border bg-white px-3.5 py-2.5 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
const strengthLabel = ["Too weak", "Weak", "Good", "Strong"];
const strengthColor = ["bg-rose-500", "bg-amber-500", "bg-emerald-500", "bg-emerald-600"];

export default function Signup() {
  const { settings } = useStore();
  const teamList = LIVE ? extras.signupTeams.map((t) => t.name) : settings.teams;
  const [f, setF] = useState({ name: "", team: teamList.find((t) => t === "Tech") ?? teamList[0] ?? "", loginId: "", password: "", joinCode: "" });
  const [busy, setBusy] = useState(false);
  const [remoteTaken, setRemoteTaken] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<null | UserStatus>(null);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setF({ ...f, [k]: k === "loginId" ? e.target.value.toLowerCase() : e.target.value });

  const idErr = f.loginId ? loginIdError(f.loginId) : null;
  useEffect(() => {
    if (!LIVE || !f.loginId || idErr) { setRemoteTaken(false); return; }
    const t = setTimeout(() => { isIdTakenRemote(f.loginId).then(setRemoteTaken); }, 400);
    return () => clearTimeout(t);
  }, [f.loginId, idErr]);
  const idTaken = f.loginId && !idErr && (LIVE ? remoteTaken : isIdTaken(f.loginId));
  const strength = passwordStrength(f.password);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res = await signup(f);
    setBusy(false);
    if (!res.ok) return setErrors({ [res.field]: res.error });
    setDone(res.status);
  }

  if (done) {
    return (
      <AuthLayout>
        <div className="text-center space-y-3">
          <CheckCircle2 className="mx-auto text-emerald-500" size={40} />
          <h1 className="text-xl font-semibold">Account created</h1>
          <p className="text-sm text-slate-500">
            {done === "active" ? "You can log in now with your user ID and password." : "Your account is waiting for admin approval."}
          </p>
          <Link to="/login" className="inline-block rounded-xl bg-indigo-600 text-white px-5 py-2.5 text-sm font-semibold">Go to login</Link>
        </div>
      </AuthLayout>
    );
  }

  const border = (k: string) => (errors[k] ? "border-rose-400" : "border-slate-300");

  return (
    <AuthLayout>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Create your account</h1>
          <p className="text-sm text-slate-500 mt-1">Takes 30 seconds. Get the join code from your team group.</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Full name
            <input className={`${input} ${border("name")}`} value={f.name} onChange={set("name")} placeholder="Riya Sharma" />
            {errors.name && <span className="text-xs text-rose-600">{errors.name}</span>}
          </label>
          <label className="block text-sm">Team
            <select className={`${input} border-slate-300 bg-white`} value={f.team} onChange={set("team")}>
              {teamList.map((t) => <option key={t}>{t}</option>)}
            </select>
          </label>
        </div>

        <label className="block text-sm">User ID
          <div className="relative">
            <input className={`${input} ${border("loginId")} pr-24`} value={f.loginId} onChange={set("loginId")} placeholder="riya.sharma" />
            {f.loginId && !idErr && (
              <span className={`absolute right-3 top-1/2 -translate-y-1/2 mt-0.5 text-xs flex items-center gap-1 ${idTaken ? "text-rose-600" : "text-emerald-600"}`}>
                {idTaken ? <XCircle size={14} /> : <CheckCircle2 size={14} />} {idTaken ? "Taken" : "Available"}
              </span>
            )}
          </div>
          <span className={`text-xs ${idErr || errors.loginId ? "text-rose-600" : "text-slate-400"}`}>
            {errors.loginId || idErr || "Lowercase letters, numbers, dot, underscore. You can't change it later."}
          </span>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">Password
            <input type="password" className={`${input} ${border("password")}`} value={f.password} onChange={set("password")} />
            {f.password && (
              <div className="mt-1.5">
                <div className="flex gap-1">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className={`h-1 flex-1 rounded ${i < strength ? strengthColor[strength] : "bg-slate-200"}`} />
                  ))}
                </div>
                <span className="text-[11px] text-slate-500">{strengthLabel[strength]}</span>
              </div>
            )}
            {errors.password && <span className="text-xs text-rose-600 block">{errors.password}</span>}
          </label>
          <label className="block text-sm">Join code
            <input type="password" className={`${input} ${border("joinCode")}`} value={f.joinCode} onChange={set("joinCode")} />
            {errors.joinCode && <span className="text-xs text-rose-600">{errors.joinCode}</span>}
          </label>
        </div>

        <button disabled={busy} className="w-full rounded-xl bg-indigo-600 text-white py-2.5 font-semibold shadow-sm shadow-indigo-600/30 hover:bg-indigo-700 disabled:opacity-60">{busy ? "Creating…" : "Create account"}</button>
        <p className="text-xs text-slate-500 text-center">Already have an account? <Link to="/login" className="text-indigo-600 font-medium">Log in</Link></p>
      </form>
    </AuthLayout>
  );
}
