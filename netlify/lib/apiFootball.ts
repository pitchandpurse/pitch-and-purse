// API-Football client with daily budget, minute pacing, retry/backoff and logging.
// The API key is read from the Netlify env var API_FOOTBALL_KEY and is never logged or returned.

import { API_BASE, MAX_CALLS_PER_RUN, MIN_GAP_MS, dailyBudget } from "./config";
import { Supabase } from "./supabase";

export class StopRun extends Error {}

export interface ApiResult {
  ok: boolean;
  status: number;
  body: any;
  results: number;
  errors: any;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function hasErrors(errors: any): boolean {
  if (!errors) return false;
  if (Array.isArray(errors)) return errors.length > 0;
  if (typeof errors === "object") return Object.keys(errors).length > 0;
  return true;
}

export class ApiFootballClient {
  callsThisRun = 0;

  constructor(
    private sb: Supabase,
    private apiKey: string,
    private runId: string,
    private deadline: number, // epoch ms after which no new request is started
    private fetchFn: typeof fetch = fetch,
  ) {}

  /** Requests already counted against today's (UTC) budget. */
  async usedToday(): Promise<number> {
    const day = new Date().toISOString().slice(0, 10);
    return this.sb.count("sync_log", `quota_day=eq.${day}&counted=is.true&select=id`);
  }

  private async paused(): Promise<string | null> {
    const rows = await this.sb.select("sync_state", "key=eq.paused&select=value");
    const v = rows[0]?.value;
    if (v?.paused && v.until && new Date(v.until).getTime() > Date.now()) return v.reason ?? "paused";
    return null;
  }

  private async pauseUntilNextUtcDay(reason: string): Promise<void> {
    const now = new Date();
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 5));
    await this.sb.upsert("sync_state", [{ key: "paused", value: { paused: true, until: next.toISOString(), reason }, updated_at: now.toISOString() }], "key");
  }

  /** Wait until MIN_GAP_MS has passed since the previous request by ANY run. */
  private async pace(): Promise<void> {
    const rows = await this.sb.select("sync_state", "key=eq.last_call&select=value");
    const at = rows[0]?.value?.at ? new Date(rows[0].value.at).getTime() : 0;
    const wait = at + MIN_GAP_MS - Date.now();
    if (wait > 0) {
      if (Date.now() + wait > this.deadline) throw new StopRun("not enough time left in this run to respect pacing");
      await sleep(wait);
    }
  }

  private async markCall(): Promise<void> {
    await this.sb.upsert("sync_state", [{ key: "last_call", value: { at: new Date().toISOString() }, updated_at: new Date().toISOString() }], "key");
  }

  /**
   * GET an API-Football endpoint. Retries 429 and 5xx/499 up to 2 times with backoff.
   * Throws StopRun when the budget, pacing window, pause flag or a plan/auth error means
   * the run should end.
   */
  async get(job: string, path: string, params: Record<string, string | number>): Promise<ApiResult> {
    const pauseReason = await this.paused();
    if (pauseReason) throw new StopRun(`sync paused: ${pauseReason}`);

    const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();
    const endpoint = `${path}?${qs}`;
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (this.callsThisRun >= MAX_CALLS_PER_RUN) throw new StopRun("per-run request cap reached; continuing next run");
      const used = await this.usedToday();
      if (used >= dailyBudget()) throw new StopRun(`daily budget reached (${used}/${dailyBudget()})`);

      await this.pace();
      if (Date.now() > this.deadline) throw new StopRun("run time budget used");

      const started = Date.now();
      await this.markCall();
      this.callsThisRun++;

      let status = 0;
      let body: any = null;
      let dayRemaining: number | null = null;
      let minuteRemaining: number | null = null;
      let networkError: string | null = null;

      try {
        const res = await this.fetchFn(`${API_BASE}${endpoint}`, {
          method: "GET",
          headers: { "x-apisports-key": this.apiKey },
        });
        status = res.status;
        dayRemaining = numOrNull(res.headers.get("x-ratelimit-requests-remaining"));
        minuteRemaining = numOrNull(res.headers.get("x-ratelimit-remaining"));
        const text = await res.text();
        try { body = text ? JSON.parse(text) : null; } catch { body = { parse_error: text.slice(0, 200) }; }
      } catch (e: any) {
        networkError = String(e?.message ?? e);
      }

      const errors = body?.errors;
      const errored = hasErrors(errors);
      const ok = !networkError && status === 200 && !errored;
      const planError = errored && typeof errors === "object" && !Array.isArray(errors) &&
        Object.keys(errors).some((k) => /plan|token|access|key/i.test(k));

      await this.sb.insert("sync_log", {
        run_id: this.runId,
        job,
        endpoint,
        quota_day: new Date(started).toISOString().slice(0, 10),
        http_status: status || null,
        api_errors: errored ? errors : null,
        results: typeof body?.results === "number" ? body.results : null,
        duration_ms: Date.now() - started,
        attempt,
        ok,
        counted: true,
        ratelimit_day_remaining: dayRemaining,
        ratelimit_minute_remaining: minuteRemaining,
        note: networkError,
      });

      if (ok) {
        // Trust the provider's own daily counter when it is lower than ours.
        if (dayRemaining !== null && dayRemaining <= 0) throw new StopRun("API reports 0 requests left today");
        return { ok, status, body, results: body?.results ?? 0, errors };
      }

      if (planError || status === 401 || status === 403) {
        await this.pauseUntilNextUtcDay(`plan/auth error on ${endpoint}: ${JSON.stringify(errors ?? status)}`);
        throw new StopRun(`plan/auth error: ${JSON.stringify(errors ?? status)}`);
      }

      const retryable = status === 429 || status >= 500 || status === 499 || !!networkError ||
        (errored && typeof errors === "object" && "rateLimit" in errors);
      if (retryable && attempt < maxAttempts) {
        const backoff = status === 429 ? 15_000 * attempt : 3_000 * attempt;
        if (Date.now() + backoff > this.deadline) throw new StopRun(`${status || "network"} error; retry deferred to next run`);
        await sleep(backoff);
        continue;
      }

      return { ok: false, status, body, results: 0, errors: errors ?? networkError };
    }
    return { ok: false, status: 0, body: null, results: 0, errors: "unreachable" };
  }
}

function numOrNull(v: string | null): number | null {
  if (v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
