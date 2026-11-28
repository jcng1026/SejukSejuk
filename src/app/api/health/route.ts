import { createClient } from "@supabase/supabase-js";
import { connection } from "next/server";

import { getPublicEnv } from "@/lib/env";

/**
 * Health check (FMEA #1). Open to signed-out callers so a scheduled job can reach it: one
 * trivial database call, which also counts as activity and keeps the free Supabase project
 * from pausing. Says only whether the database answered.
 */
export async function GET(): Promise<Response> {
  // Run on every request, never from a cached copy.
  await connection();
  const headers = { "Cache-Control": "no-store" };
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicEnv();
  const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.rpc("health");
  if (error || data !== true) {
    console.error("Health check: database did not answer", { message: error?.message });
    return Response.json(
      { ok: false, error: { code: "INTERNAL", message: "Database unreachable" } },
      { status: 503, headers },
    );
  }
  return Response.json({ ok: true, data: { database: "up" } }, { headers });
}
