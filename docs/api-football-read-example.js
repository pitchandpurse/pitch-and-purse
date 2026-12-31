// Frontend read example for a later index.html change. Not wired into the live site.
// Reads ONLY from Supabase with the public anon key already used by the site.
// Never put API_FOOTBALL_KEY or SUPABASE_SERVICE_KEY in browser code.
//
// Reuses the site's existing sbFetch(table, params) helper if present; otherwise
// this small helper does the same thing.

async function afFetch(table, params) {
  if (typeof sbFetch === "function") return sbFetch(table, params);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
  });
  if (!res.ok) throw new Error(`Supabase error on ${table}: ${res.status}`);
  return res.json();
}

// Set this to the API-Football season start year that the sync is using (2024 on the free plan).
const AF_SEASON = 2024;

/** Fixtures for one club (by clubs.name), newest first. */
async function loadClubFixtures(clubName, limit = 10) {
  const name = encodeURIComponent(clubName);
  const rows = await afFetch(
    "fixtures_with_clubs",
    `season=eq.${AF_SEASON}&or=(home_club_name.eq.${name},away_club_name.eq.${name})` +
      `&select=fixture_id,league_id,round,kickoff_at,status_short,home_club_name,away_club_name,home_team_name,away_team_name,goals_home,goals_away` +
      `&order=kickoff_at.desc&limit=${limit}`,
  );
  return rows;
}

/** League table for one API-Football league id, e.g. 39 = Premier League. */
async function loadStandings(leagueId) {
  return afFetch(
    "standings_with_clubs",
    `league_id=eq.${leagueId}&season=eq.${AF_SEASON}&select=group_name,rank,club_name,team_name,played,win,draw,lose,goals_diff,points,form` +
      `&order=group_name.asc,rank.asc`,
  );
}

/** Current absences for one club. */
async function loadClubInjuries(clubName) {
  return afFetch(
    "injuries_with_clubs",
    `club_name=eq.${encodeURIComponent(clubName)}&season=eq.${AF_SEASON}&select=player_name,type,reason,fixture_at,fixture_id&order=fixture_at.desc`,
  );
}

/** Match details (events, lineups, statistics, players) for one fixture. */
async function loadFixtureDetails(fixtureId) {
  const rows = await afFetch("fixture_details", `fixture_id=eq.${fixtureId}&select=events,lineups,statistics,players,fetched_at`);
  return rows[0] ?? null;
}

// Example use inside a club view:
// const fixtures = await loadClubFixtures(club.name);
// fixtures.forEach(f => console.log(f.kickoff_at, f.home_club_name ?? f.home_team_name, f.goals_home, "-", f.goals_away, f.away_club_name ?? f.away_team_name));
