// POST /functions/v1/signup  { name, loginId, password, teamId, joinCode }   (FR-01, BR-18)
import { admin, cors, err, json, toAuthId, LOGIN_ID_RE, passwordOk, rateLimited } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (rateLimited(req)) return err("E_RATE", "Too many attempts, wait a minute", 429);
  const { name, loginId, password, teamId, joinCode } = await req.json().catch(() => ({}));

  if (!name?.trim()) return err("E_NAME", "Name is required", 400, "name");
  const id = String(loginId ?? "").toLowerCase();
  if (!LOGIN_ID_RE.test(id)) return err("E_LOGIN_ID", "3-30 characters: lowercase letters, numbers, dot, underscore", 400, "loginId");
  if (!passwordOk(password)) return err("E_PASSWORD", "Minimum 8 characters with a letter and a number", 400, "password");

  const { data: cfg } = await admin.from("settings").select("join_code, require_approval").single();
  if (!cfg || joinCode !== cfg.join_code) return err("E_JOIN_CODE", "Wrong join code", 403, "joinCode");

  const { count } = await admin.from("users").select("id", { count: "exact", head: true }).eq("login_id", id);
  if (count) return err("E_ID_TAKEN", "This user ID is taken", 409, "loginId");

  const { data, error } = await admin.auth.admin.createUser({ email: toAuthId(id), password, email_confirm: true });
  if (error || !data.user) return err("E_SIGNUP", "Could not create account", 400);

  const status = cfg.require_approval ? "pending" : "active";
  const { error: e2 } = await admin.from("users").insert({ id: data.user.id, name: name.trim(), login_id: id, team_id: teamId ?? null, role: "member", status });
  if (e2) { await admin.auth.admin.deleteUser(data.user.id); return err("E_SIGNUP", "Could not create account", 400); }
  return json({ ok: true, status });
});
