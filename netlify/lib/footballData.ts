// football-data.org v4 helpers for the daily season fixture sync.
// Free tier: 10 requests/minute. Competitions: PL, PD, BL1, SA, FL1, PPL, CL.

export const FD_COMPETITIONS = [
  { code: "PL", name: "Premier League" },
  { code: "PD", name: "La Liga" },
  { code: "BL1", name: "Bundesliga" },
  { code: "SA", name: "Serie A" },
  { code: "FL1", name: "Ligue 1" },
  { code: "PPL", name: "Primeira Liga" },
  { code: "CL", name: "Champions League" },
] as const;

export const FD_SEASON = 2026;
export const FD_STORE = "season-fixtures";
export const FD_KEY = "2026-27.json";

export type SeasonFixture = {
  id: string;
  source: "football-data";
  footballDataId: number;
  competition: string;
  competitionCode: string;
  date: string;
  kickoffAt: string;
  kickoffUk: string;
  status: string;
  matchday: number | null;
  home: string;
  away: string;
  venue: string;
  goalsHome: number | null;
  goalsAway: number | null;
};

export type SeasonFile = {
  season: string;
  source: string;
  updatedAt: string;
  competitions: string[];
  fixtureCount: number;
  fixtures: SeasonFixture[];
};

type FdMatch = {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number | null;
  venue?: string | null;
  homeTeam?: { name?: string; shortName?: string };
  awayTeam?: { name?: string; shortName?: string };
  score?: { fullTime?: { home?: number | null; away?: number | null } };
};

function londonParts(iso: string) {
  const date = new Date(iso);
  const day = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return { date: day, time };
}

function teamName(team?: { name?: string; shortName?: string }) {
  return (team?.shortName || team?.name || "TBC").trim();
}

export function normalizeMatch(match: FdMatch, competition: string, code: string): SeasonFixture {
  const kickoff = londonParts(match.utcDate);
  const homeGoals = match.score?.fullTime?.home;
  const awayGoals = match.score?.fullTime?.away;
  return {
    id: `fd-${match.id}`,
    source: "football-data",
    footballDataId: match.id,
    competition,
    competitionCode: code,
    date: kickoff.date,
    kickoffAt: match.utcDate,
    kickoffUk: kickoff.time,
    status: match.status,
    matchday: match.matchday ?? null,
    home: teamName(match.homeTeam),
    away: teamName(match.awayTeam),
    venue: (match.venue || "").trim(),
    goalsHome: homeGoals == null ? null : homeGoals,
    goalsAway: awayGoals == null ? null : awayGoals,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchCompetitionMatches(
  code: string,
  name: string,
  token: string,
  log: (message: string) => void,
): Promise<SeasonFixture[]> {
  const url = `https://api.football-data.org/v4/competitions/${code}/matches?season=${FD_SEASON}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(url, { headers: { "X-Auth-Token": token } });
    const remaining = Number(res.headers.get("X-Requests-Available-Minute") || "10");
    const reset = Number(res.headers.get("X-RequestCounter-Reset") || "60");
    if (res.status === 429) {
      const waitMs = Math.max(reset, 6) * 1000;
      log(`${code}: rate limited, waiting ${waitMs}ms`);
      await sleep(waitMs);
      continue;
    }
    if (!res.ok) {
      throw new Error(`${code}: HTTP ${res.status}`);
    }
    const body = (await res.json()) as { matches?: FdMatch[] };
    const fixtures = (body.matches || []).map((match) => normalizeMatch(match, name, code));
    if (remaining <= 1) log(`${code}: minute budget low (${remaining} left, reset in ${reset}s)`);
    return fixtures;
  }
  throw new Error(`${code}: still rate limited after retries`);
}
