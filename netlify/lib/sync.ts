// Job planning and handlers for the API-Football sync.
//
// Each Netlify run (every 5 minutes) does a few requests, paced, then stops.
// Progress is derived from the database, so no separate queue is needed:
//   fixtures_daily  : a date is due if sync_log has no successful fixtures_daily call for it today (UTC)
//   details_nightly : finished fixtures without details (lookback window), in batches of 20
//   standings       : a league is due if its standings rows are older than 20 h (or missing)
//   injuries        : a league is due if sync_log has no successful injuries call for it in 20 h

import {
  DETAILS_BATCH_SIZE,
  DETAILS_LOOKBACK_DAYS,
  DETAILS_START_HOUR_UTC,
  FIXTURE_DAY_OFFSETS,
  TIMEZONE,
  leagueIds,
  season,
  testToday,
} from "./config";
import { ApiFootballClient, StopRun } from "./apiFootball";
import { Supabase } from "./supabase";

const FINISHED = ["FT", "AET", "PEN", "AWD", "WO"];
const STALE_HOURS = 20;

// ── date helpers ─────────────────────────────────────────────────────────────
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function addDays(iso: string, n: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return isoDate(d);
}
function isLeap(y: number): boolean {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/**
 * Map a real calendar date into the configured season.
 * European seasons run July (start year) to June (start year + 1).
 * If SEASON equals the current season start year, the result is the same date.
 */
export function mapIntoSeason(iso: string, s: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const startYear = m >= 7 ? y : y - 1;
  const shift = s - startYear;
  const ny = y + shift;
  const day = m === 2 && d === 29 && !isLeap(ny) ? 28 : d;
  return `${ny}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayIso(): string {
  return testToday() || isoDate(new Date());
}

export function targetDates(): string[] {
  const base = mapIntoSeason(todayIso(), season());
  return FIXTURE_DAY_OFFSETS.map((o) => addDays(base, o));
}

// ── small DB helpers ─────────────────────────────────────────────────────────
async function getState(sb: Supabase, key: string): Promise<any> {
  const rows = await sb.select("sync_state", `key=eq.${encodeURIComponent(key)}&select=value`);
  return rows[0]?.value ?? null;
}
async function setState(sb: Supabase, key: string, value: any): Promise<void> {
  await sb.upsert("sync_state", [{ key, value, updated_at: new Date().toISOString() }], "key");
}

async function successfulCallsSince(sb: Supabase, job: string, sinceIso: string): Promise<Set<string>> {
  const rows = await sb.select(
    "sync_log",
    `job=eq.${job}&ok=is.true&requested_at=gte.${encodeURIComponent(sinceIso)}&select=endpoint&limit=1000`,
  );
  return new Set(rows.map((r) => r.endpoint as string));
}

function utcDayStart(): string {
  return new Date().toISOString().slice(0, 10) + "T00:00:00Z";
}
function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3_600_000).toISOString();
}

// ── team_map ─────────────────────────────────────────────────────────────────
async function rememberTeams(sb: Supabase, teams: { id: number; name: string }[]): Promise<void> {
  const uniq = new Map<number, string>();
  for (const t of teams) if (t?.id && !uniq.has(t.id)) uniq.set(t.id, t.name ?? "");
  if (!uniq.size) return;
  // ignore-duplicates: never overwrite a manual club_name mapping.
  await sb.insertIgnore(
    "team_map",
    [...uniq].map(([api_team_id, api_team_name]) => ({ api_team_id, api_team_name })),
    "api_team_id",
  );
}

// ── fixtures_daily ───────────────────────────────────────────────────────────
function fixtureRow(x: any) {
  const kickoff = new Date(x.fixture.date);
  return {
    fixture_id: x.fixture.id,
    league_id: x.league.id,
    season: x.league.season,
    round: x.league.round ?? null,
    kickoff_at: kickoff.toISOString(),
    kickoff_date: kickoff.toISOString().slice(0, 10),
    status_short: x.fixture.status?.short ?? null,
    status_long: x.fixture.status?.long ?? null,
    elapsed: x.fixture.status?.elapsed ?? null,
    home_team_id: x.teams.home.id,
    home_team_name: x.teams.home.name ?? null,
    home_team_logo: x.teams.home.logo ?? null,
    away_team_id: x.teams.away.id,
    away_team_name: x.teams.away.name ?? null,
    away_team_logo: x.teams.away.logo ?? null,
    goals_home: x.goals?.home ?? null,
    goals_away: x.goals?.away ?? null,
    score: x.score ?? null,
    venue_name: x.fixture.venue?.name ?? null,
    venue_city: x.fixture.venue?.city ?? null,
    referee: x.fixture.referee ?? null,
    raw: x,
    updated_at: new Date().toISOString(),
  };
}

async function runFixturesDate(sb: Supabase, api: ApiFootballClient, date: string): Promise<string> {
  const r = await api.get("fixtures_daily", "/fixtures", { date, timezone: TIMEZONE });
  if (!r.ok) return `fixtures ${date}: failed (${r.status}) ${JSON.stringify(r.errors)}`;
  const ids = leagueIds();
  const s = season();
  const keep = (r.body.response ?? []).filter((x: any) => ids.has(x.league?.id) && x.league?.season === s);
  const rows = keep.map(fixtureRow);
  await sb.upsert("fixtures", rows, "fixture_id");
  await rememberTeams(sb, keep.flatMap((x: any) => [x.teams.home, x.teams.away]));
  const pages = r.body?.paging?.total ?? 1;
  return `fixtures ${date}: ${r.results} returned, ${rows.length} kept for tracked leagues/season` +
    (pages > 1 ? ` WARNING paging.total=${pages}` : "");
}

// ── details_nightly ──────────────────────────────────────────────────────────
async function pendingDetailIds(sb: Supabase): Promise<number[]> {
  const base = mapIntoSeason(todayIso(), season());
  const from = addDays(base, -DETAILS_LOOKBACK_DAYS) + "T00:00:00Z";
  const to = addDays(base, 1) + "T00:00:00Z";
  const rows = await sb.select(
    "fixtures",
    `season=eq.${season()}&league_id=in.(${[...leagueIds()].join(",")})` +
      `&status_short=in.(${FINISHED.join(",")})` +
      `&kickoff_at=gte.${from}&kickoff_at=lt.${to}` +
      `&details_synced_at=is.null&select=fixture_id,details_synced_at&order=kickoff_at.asc&limit=400`,
  );
  return rows
    .filter((r) => !r.details_synced_at)
    .map((r) => Number(r.fixture_id));
}

async function runDetailsBatch(sb: Supabase, api: ApiFootballClient, ids: number[]): Promise<string> {
  const r = await api.get("details_nightly", "/fixtures", { ids: ids.join("-") });
  if (!r.ok) return `details [${ids.join("-")}]: failed (${r.status}) ${JSON.stringify(r.errors)}`;
  const now = new Date().toISOString();
  const resp = r.body.response ?? [];
  const detailRows = resp.map((x: any) => ({
    fixture_id: x.fixture.id,
    events: x.events ?? null,
    lineups: x.lineups ?? null,
    statistics: x.statistics ?? null,
    players: x.players ?? null,
    fetched_at: now,
  }));
  // Refresh the score/status too, in case the daily fixtures call ran before full time.
  await sb.upsert("fixtures", resp.map(fixtureRow), "fixture_id");
  await sb.upsert("fixture_details", detailRows, "fixture_id");
  const got = resp.map((x: any) => x.fixture.id);
  if (got.length) {
    await sb.update("fixtures", `fixture_id=in.(${got.join(",")})`, { details_synced_at: now });
  }
  return `details: requested ${ids.length}, stored ${detailRows.length}`;
}

// ── standings ────────────────────────────────────────────────────────────────
async function staleStandingsLeagues(sb: Supabase): Promise<number[]> {
  const out: number[] = [];
  for (const id of leagueIds()) {
    const rows = await sb.select(
      "standings",
      `league_id=eq.${id}&season=eq.${season()}&select=fetched_at&order=fetched_at.desc&limit=1`,
    );
    const last = rows[0]?.fetched_at ? new Date(rows[0].fetched_at).getTime() : 0;
    if (Date.now() - last > STALE_HOURS * 3_600_000) out.push(id);
  }
  return out;
}

async function runStandings(sb: Supabase, api: ApiFootballClient, league: number): Promise<string> {
  const s = season();
  const r = await api.get("standings", "/standings", { league, season: s });
  if (!r.ok) return `standings ${league}: failed (${r.status}) ${JSON.stringify(r.errors)}`;
  const now = new Date().toISOString();
  const rows: any[] = [];
  const teams: { id: number; name: string }[] = [];
  for (const item of r.body.response ?? []) {
    for (const group of item.league?.standings ?? []) {
      for (const row of group ?? []) {
        rows.push({
          league_id: league,
          season: s,
          group_name: row.group ?? "",
          team_id: row.team.id,
          team_name: row.team.name ?? null,
          team_logo: row.team.logo ?? null,
          rank: row.rank ?? null,
          points: row.points ?? null,
          goals_diff: row.goalsDiff ?? null,
          form: row.form ?? null,
          status: row.status ?? null,
          description: row.description ?? null,
          played: row.all?.played ?? null,
          win: row.all?.win ?? null,
          draw: row.all?.draw ?? null,
          lose: row.all?.lose ?? null,
          goals_for: row.all?.goals?.for ?? null,
          goals_against: row.all?.goals?.against ?? null,
          home: row.home ?? null,
          away: row.away ?? null,
          api_updated: row.update ?? null,
          fetched_at: now,
        });
        teams.push(row.team);
      }
    }
  }
  await sb.upsert("standings", rows, "league_id,season,group_name,team_id");
  await rememberTeams(sb, teams);
  return `standings ${league}: ${rows.length} rows`;
}

// ── injuries ─────────────────────────────────────────────────────────────────
async function dueInjuriesLeagues(sb: Supabase): Promise<number[]> {
  const done = await successfulCallsSince(sb, "injuries", hoursAgo(STALE_HOURS));
  return [...leagueIds()].filter((id) => ![...done].some((e) => e.startsWith(`/injuries?league=${id}&season=`)));
}

async function runInjuries(sb: Supabase, api: ApiFootballClient, league: number): Promise<string> {
  const s = season();
  const r = await api.get("injuries", "/injuries", { league, season: s });
  if (!r.ok) return `injuries ${league}: failed (${r.status}) ${JSON.stringify(r.errors)}`;
  const now = new Date().toISOString();
  const seen = new Set<string>();
  const rows: any[] = [];
  for (const x of r.body.response ?? []) {
    if (!x.player?.id || !x.team?.id || !x.fixture?.id) continue;
    const k = `${x.fixture.id}|${x.team.id}|${x.player.id}`;
    if (seen.has(k)) continue; // one upsert can't touch the same row twice
    seen.add(k);
    rows.push({
      league_id: league,
      season: s,
      fixture_id: x.fixture.id,
      team_id: x.team.id,
      player_id: x.player.id,
      player_name: x.player.name ?? null,
      player_photo: x.player.photo ?? null,
      team_name: x.team.name ?? null,
      type: x.player.type ?? null,
      reason: x.player.reason ?? null,
      fixture_at: x.fixture.date ?? null,
      fetched_at: now,
    });
  }
  // Upsert first, then drop rows from earlier snapshots so recovered players disappear.
  // If the upsert fails, the previous snapshot stays in place.
  await sb.upsert("injuries", rows, "league_id,season,fixture_id,team_id,player_id");
  await sb.deleteWhere("injuries", `league_id=eq.${league}&season=eq.${s}&fetched_at=lt.${encodeURIComponent(now)}`);
  await rememberTeams(sb, (r.body.response ?? []).map((x: any) => x.team));
  return `injuries ${league}: ${rows.length} rows`;
}

// ── planner ──────────────────────────────────────────────────────────────────
type Step = { label: string; run: () => Promise<string> };

export async function planSteps(sb: Supabase, api: ApiFootballClient): Promise<Step[]> {
  const steps: Step[] = [];

  // 1. Daily fixtures by date (once per UTC day per target date).
  const doneToday = await successfulCallsSince(sb, "fixtures_daily", utcDayStart());
  for (const d of targetDates()) {
    const ep = `/fixtures?date=${d}&timezone=${TIMEZONE}`;
    if (!doneToday.has(ep)) steps.push({ label: `fixtures ${d}`, run: () => runFixturesDate(sb, api, d) });
  }

  // 2. Nightly details, from 02:00 UTC, after the fixtures for the day are in.
  if (new Date().getUTCHours() >= DETAILS_START_HOUR_UTC && !steps.some((s) => s.label.startsWith("fixtures"))) {
    const ids = await pendingDetailIds(sb);
    for (let i = 0; i < ids.length; i += DETAILS_BATCH_SIZE) {
      const batch = ids.slice(i, i + DETAILS_BATCH_SIZE);
      steps.push({ label: `details ${batch.length}`, run: () => runDetailsBatch(sb, api, batch) });
    }
  }

  // 3. Standings, once per ~day per league.
  for (const id of await staleStandingsLeagues(sb)) {
    steps.push({ label: `standings ${id}`, run: () => runStandings(sb, api, id) });
  }

  // 4. Injuries, once per ~day per league.
  for (const id of await dueInjuriesLeagues(sb)) {
    steps.push({ label: `injuries ${id}`, run: () => runInjuries(sb, api, id) });
  }

  return steps;
}

export async function runSync(sb: Supabase, api: ApiFootballClient, log: (m: string) => void): Promise<void> {
  const steps = await planSteps(sb, api);
  log(`planned ${steps.length} step(s); season=${season()}; target dates=${targetDates().join(", ")}`);
  for (const step of steps) {
    try {
      log(await step.run());
    } catch (e) {
      if (e instanceof StopRun) {
        log(`stopping: ${e.message}`);
        return;
      }
      log(`step ${step.label} error: ${String((e as any)?.message ?? e)}`);
    }
  }
}

export { getState, setState };
