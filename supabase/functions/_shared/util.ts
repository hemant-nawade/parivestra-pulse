// Shared helpers for Pulse Edge Functions (Deno).
import { createClient } from "npm:@supabase/supabase-js@2";

export const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
export const toAuthId = (id: string) => `${id.toLowerCase()}@${Deno.env.get("LOGIN_ID_SUFFIX") ?? "users.pulse.internal"}`;
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
export const err = (code: string, message: string, status = 400, field?: string) => json({ error: { code, message, field } }, status);

export const LOGIN_ID_RE = /^[a-z0-9._]{3,30}$/;
export const passwordOk = (p: string) => typeof p === "string" && p.length >= 8 && /[a-zA-Z]/.test(p) && /[0-9]/.test(p);

// Simple per-IP rate limit (10/min). Per-instance memory; good enough for an internal tool.
const hits = new Map<string, number[]>();
export function rateLimited(req: Request, limit = 10) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "unknown";
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now); hits.set(ip, list);
  return list.length > limit;
}
