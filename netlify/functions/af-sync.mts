// Netlify Scheduled Function: API-Football → Supabase cache.
// Schedule is set in netlify.toml: every 5 minutes. Each run makes only a few
// paced requests (Netlify stops scheduled functions after 30 seconds).
//
// Env vars (Netlify → Site configuration → Environment variables):
//   API_FOOTBALL_KEY             API-Football key (server-side only)
//   SUPABASE_URL                 https://<project>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY    Supabase service-role key (server-side only)
//   API_FOOTBALL_SYNC_ENABLED    must be "true" or the function does nothing

import { LOCK_SECONDS, RUN_BUDGET_MS } from "../lib/config";
import { ApiFootballClient } from "../lib/apiFootball";
import { Supabase, readEnv } from "../lib/supabase";
import { runSync } from "../lib/sync";

export default async (_req: Request) => {
  const log = (m: string) => console.log("[af-sync] " + m);

  if (readEnv("API_FOOTBALL_SYNC_ENABLED") !== "true") {
    log("disabled (set API_FOOTBALL_SYNC_ENABLED=true to run)");
    return;
  }
  const apiKey = readEnv("API_FOOTBALL_KEY");
  const url = readEnv("SUPABASE_URL");
  const serviceKey = readEnv("SUPABASE_SERVICE_ROLE_KEY");
  if (!apiKey || !url || !serviceKey) {
    log("missing env var: API_FOOTBALL_KEY, SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
    return;
  }

  const sb = new Supabase({ url, serviceKey });
  const runId = crypto.randomUUID();
  const locked = await sb.rpc("af_try_lock", { p_run: runId, p_seconds: LOCK_SECONDS });
  if (locked !== true) {
    log("another run holds the lock; skipping");
    return;
  }

  try {
    const api = new ApiFootballClient(sb, apiKey, runId, Date.now() + RUN_BUDGET_MS);
    await runSync(sb, api, log);
    log(`run ${runId} finished, ${api.callsThisRun} API request(s)`);
  } catch (e: any) {
    log(`run ${runId} error: ${String(e?.message ?? e)}`);
  } finally {
    await sb.rpc("af_unlock", { p_run: runId }).catch(() => {});
  }
};

// Schedule lives in netlify.toml so it is visible in one place.
