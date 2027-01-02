// Daily football-data.org → Netlify Blobs season fixture sync.
// Does not rebuild the site. The calendar reads the blob through season-fixtures.
//
// Env (Netlify → Site configuration → Environment variables, Functions scope):
//   FOOTBALL_DATA_KEY    football-data.org token. If missing, this exits and keeps the last blob.

import { getStore } from "@netlify/blobs";
import {
  FD_COMPETITIONS,
  FD_KEY,
  FD_STORE,
  fetchCompetitionMatches,
  type SeasonFile,
} from "../lib/footballData";

function env(name: string) {
  return (globalThis as { Netlify?: { env?: { get?: (key: string) => string | undefined } } }).Netlify?.env?.get?.(name) ?? process.env[name] ?? "";
}

export default async () => {
  const log = (message: string) => console.log("[fd-sync] " + message);
  const token = env("FOOTBALL_DATA_KEY");
  if (!token) {
    log("FOOTBALL_DATA_KEY is missing; keeping existing season data");
    return;
  }

  const fixtures = [];
  try {
    for (const competition of FD_COMPETITIONS) {
      const rows = await fetchCompetitionMatches(competition.code, competition.name, token, log);
      log(`${competition.code}: ${rows.length} matches`);
      fixtures.push(...rows);
    }
  } catch (err) {
    log("fetch failed; keeping existing season data: " + (err instanceof Error ? err.message : String(err)));
    return;
  }

  fixtures.sort((a, b) => a.kickoffAt.localeCompare(b.kickoffAt) || a.home.localeCompare(b.home));
  const payload: SeasonFile = {
    season: "2026/27",
    source: "football-data.org v4",
    updatedAt: new Date().toISOString(),
    competitions: FD_COMPETITIONS.map((c) => c.name),
    fixtureCount: fixtures.length,
    fixtures,
  };

  const store = getStore(FD_STORE);
  await store.setJSON(FD_KEY, payload);
  log(`wrote ${payload.fixtureCount} fixtures to blobs://${FD_STORE}/${FD_KEY}`);
};
