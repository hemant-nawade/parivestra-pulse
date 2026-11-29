// POST /functions/v1/login  { loginId, password } → Supabase session   (FR-02, 5 wrong tries = 15 min lock)
import { createClient } from "npm:@supabase/supabase-js@2";
import { admin, cors, err, json, toAuthId, rateLimited } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (rateLimited(req)) return err("E_RATE", "Too many attempts, wait a minute", 429);
  const { loginId, password } = await req.json().catch(() => ({}));
  const id = String(loginId ?? "").trim().toLowerCase();

  // Check lock before trying the password
  const { data: user } = await admin.from("users").select("id, status, locked_until").eq("login_id", id).maybeSingle();
  if (user?.locked_until && new Date(user.locked_until) > new Date()) {
    const mins = Math.ceil((new Date(user.locked_until).getTime() - Date.now()) / 60000);
    return err("E_LOCKED", `Account locked. Try again in ${mins} min or ask admin to unlock.`, 423);
  }

  const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.signInWithPassword({ email: toAuthId(id), password });
  if (error || !data.session) {
    const { data: r } = await admin.rpc("login_attempt", { p_login_id: id, p_success: false });
    if (r?.locked_until) return err("E_LOCKED", "Too many wrong tries. Account locked for 15 minutes.", 423);
    return err("E_CREDENTIALS", "Wrong user ID or password", 401);
  }
  const { data: r } = await admin.rpc("login_attempt", { p_login_id: id, p_success: true });
  if (r?.status !== "active") return err(`E_${String(r?.status ?? "inactive").toUpperCase()}`, `Account ${r?.status ?? "inactive"}. Ask admin.`, 403);
  return json({ session: data.session, role: r.role, mustChangePassword: r.must_change_password });
});
