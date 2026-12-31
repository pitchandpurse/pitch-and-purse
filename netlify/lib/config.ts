// Pitch & Purse API-Football config. The ONE place to change season and leagues.
//
// To move from the free plan (seasons 2022–2024) to Pro with the current season:
//   1. Change SEASON below from 2024 to 2026.
//   2. Change DAILY_REQUEST_BUDGET from 90 to a Pro value (e.g. 1000) if you want more refreshes.
// Nothing else needs to change. (Env vars API_FOOTBALL_SEASON / API_FOOTBALL_DAILY_BUDGET override
// these if set, but you don't need them.)
//
// League IDs (API-Football v3). 39, 61 and 2 appear with these names in the official OpenAPI
// examples; 140 appears with Real Madrid (team 541) in a third-party free-plan check.
// 140, 135, 78, 94, 3 and 848 remain unverified from an official list until the key exists.
// Confirm all nine in the API-Football dashboard (Ids → Leagues) before relying on them.

export const SEASON = 2024;

export interface LeagueConfig {
  id: number;
  name: string;
  kind: "domestic" | "uefa";
}

// Coverage rule: sync UCL, UEL and UECL, plus the domestic leagues of every European-competition
// club we cover. Do not sync leagues whose only covered clubs are placeholders (Segunda División,
// Ligue 2, League One, Eredivisie, Scottish Premiership).
export const LEAGUES: LeagueConfig[] = [
  { id: 39, name: "Premier League", kind: "domestic" },
  { id: 140, name: "La Liga", kind: "domestic" },
  { id: 135, name: "Serie A", kind: "domestic" },
  { id: 78, name: "Bundesliga", kind: "domestic" },
  { id: 61, name: "Ligue 1", kind: "domestic" },
  { id: 94, name: "Primeira Liga", kind: "domestic" }, // Portugal, for Sporting CP. ID unverified until the key exists.
  { id: 2, name: "UEFA Champions League", kind: "uefa" },
  { id: 3, name: "UEFA Europa League", kind: "uefa" },
  { id: 848, name: "UEFA Europa Conference League", kind: "uefa" },
];

// Stop calling API-Football for the UTC day once this many requests are logged in sync_log.
// Free plan allows 100/day; 90 leaves room for manual checks in the dashboard.
export const DAILY_REQUEST_BUDGET = 90;

// Free plan allows 10 requests/minute. Stay below it.
export const MAX_REQUESTS_PER_MINUTE = 8;
export const MIN_GAP_MS = Math.ceil(60_000 / MAX_REQUESTS_PER_MINUTE) + 250; // 7,750 ms

// Netlify scheduled functions stop at 30 s. Stop starting new work after this much time.
export const RUN_BUDGET_MS = 22_000;
export const LOCK_SECONDS = 45;

// Hard cap on API requests started by one scheduled run. With a 7.75 s gap,
// 3 requests fit inside the 22 s run budget and Netlify's 30 s limit.
export const MAX_CALLS_PER_RUN = 3;

// Which fixture dates the daily job refreshes, relative to "today" (mapped into SEASON).
export const FIXTURE_DAY_OFFSETS = [-1, 0, 1];

// Nightly details: finished fixtures from the last N days (mapped into SEASON) without details,
// plus finished fixtures whose details were fetched before full time and may be incomplete.
export const DETAILS_LOOKBACK_DAYS = 3;
export const DETAILS_BATCH_SIZE = 20; // docs: "Maximum of 20 fixtures ids"
export const DETAILS_START_HOUR_UTC = 2; // details jobs become eligible from 02:00 UTC

// Optional test mode for the free plan: pretend "today" is this date (YYYY-MM-DD), so the
// mapped dates land on a known match day in SEASON, e.g. "2024-12-14". Leave empty normally.
export const TEST_TODAY = "";

export const API_BASE = "https://v3.football.api-sports.io";
export const TIMEZONE = "UTC";

function envInt(name: string, fallback: number): number {
  const v = (globalThis as any).Netlify?.env?.get?.(name) ?? process.env[name];
  const n = v === undefined || v === "" ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function season(): number {
  return envInt("API_FOOTBALL_SEASON", SEASON);
}

export function dailyBudget(): number {
  return envInt("API_FOOTBALL_DAILY_BUDGET", DAILY_REQUEST_BUDGET);
}

export function leagueIds(): Set<number> {
  return new Set(LEAGUES.map((l) => l.id));
}

export function testToday(): string {
  const v = (globalThis as any).Netlify?.env?.get?.("API_FOOTBALL_TEST_TODAY") ?? process.env.API_FOOTBALL_TEST_TODAY;
  return (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : TEST_TODAY) || "";
}
