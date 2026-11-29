// Supabase client. App "live mode" mein tabhi jaati hai jab dono env variables set hon.
// Na hon toh demo mode (browser localStorage) — kuch tootega nahi.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const LIVE = !!(url && key && url.startsWith("https://"));
export const LOGIN_SUFFIX = (import.meta.env.VITE_LOGIN_ID_SUFFIX as string | undefined) || "users.pulse.internal";
export const toAuthEmail = (loginId: string) => `${loginId.trim().toLowerCase()}@${LOGIN_SUFFIX}`;

export const supabase: SupabaseClient = LIVE
  ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } })
  : (null as unknown as SupabaseClient);

/** Supabase error → readable text (our SQL raises CODE with a detail message). */
export function errText(e: unknown): string {
  if (!e) return "Something went wrong";
  const x = e as { message?: string; details?: string; hint?: string };
  if (x.details && /^E_[A-Z_]+$/.test(x.message ?? "")) return x.details;
  if (x.message?.includes("E_LAST_ADMIN")) return "The app must keep at least one active admin";
  return x.details || x.message || "Something went wrong";
}

/** Call an RPC; returns null on success or an error message. */
export async function rpc(fn: string, args: Record<string, unknown> = {}): Promise<string | null> {
  if (!LIVE) return null;
  const { error } = await supabase.rpc(fn, args);
  return error ? errText(error) : null;
}
