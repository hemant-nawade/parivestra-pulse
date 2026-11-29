// POST /functions/v1/admin-users   (FR-04) — caller must be an active admin.
// { action: "approve" | "update" | "reset_password" | "unlock" | "disable" | "enable", userId, ... }
import { admin, cors, err, json, toAuthId, LOGIN_ID_RE, passwordOk } from "../_shared/util.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  const { data: auth } = await admin.auth.getUser(token ?? "");
  if (!auth.user) return err("E_AUTH", "Login required", 401);
  const { data: me } = await admin.from("users").select("role, status").eq("id", auth.user.id).single();
  if (me?.role !== "admin" || me?.status !== "active") return err("E_FORBIDDEN", "Admins only", 403);

  const body = await req.json().catch(() => ({}));
  const { action, userId } = body;
  const audit = (after: unknown) => admin.from("audit_log").insert({ actor: auth.user!.id, action: `admin_${action}`, entity: "user", entity_id: userId, after });

  switch (action) {
    case "approve": {
      const { error } = await admin.from("users").update({ status: "active" }).eq("id", userId);
      if (error) return err("E_UPDATE", error.message); await audit({ status: "active" }); return json({ ok: true });
    }
    case "update": {
      const patch: Record<string, unknown> = {};
      if (body.name) patch.name = String(body.name).trim();
      if (body.teamId !== undefined) patch.team_id = body.teamId;
      if (body.role) patch.role = body.role;
      if (body.loginId) {
        const id = String(body.loginId).toLowerCase();
        if (!LOGIN_ID_RE.test(id)) return err("E_LOGIN_ID", "Invalid user ID", 400, "loginId");
        patch.login_id = id;
        await admin.auth.admin.updateUserById(userId, { email: toAuthId(id) });
      }
      const { error } = await admin.from("users").update(patch).eq("id", userId);   // users_guard blocks last-admin demotion
      if (error) return err(error.message.includes("E_LAST_ADMIN") ? "E_LAST_ADMIN" : "E_UPDATE", error.message);
      return json({ ok: true });
    }
    case "reset_password": {
      if (!passwordOk(body.tempPassword)) return err("E_PASSWORD", "Minimum 8 characters with a letter and a number", 400, "tempPassword");
      const { error } = await admin.auth.admin.updateUserById(userId, { password: body.tempPassword });
      if (error) return err("E_UPDATE", error.message);
      await admin.from("users").update({ must_change_password: true, locked_until: null, failed_logins: 0 }).eq("id", userId);
      await audit({ reset_password: true }); // never log the password
      return json({ ok: true });
    }
    case "unlock": {
      await admin.from("users").update({ locked_until: null, failed_logins: 0 }).eq("id", userId);
      await audit({ unlocked: true }); return json({ ok: true });
    }
    case "disable":
    case "enable": {
      const status = action === "disable" ? "disabled" : "active";
      const { error } = await admin.from("users").update({ status }).eq("id", userId);
      if (error) return err(error.message.includes("E_LAST_ADMIN") ? "E_LAST_ADMIN" : "E_UPDATE", error.message);
      return json({ ok: true });
    }
    default:
      return err("E_ACTION", "Unknown action");
  }
});
