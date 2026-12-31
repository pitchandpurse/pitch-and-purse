const TOP_LEAGUES = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1'];

function namesMatch(a, b) {
  return slugify(a) === slugify(b) || slugify(a).includes(slugify(b)) || slugify(b).includes(slugify(a));
}

async function loadFixtureBundle() {
  const [fixtures, directory, featured, watch] = await Promise.all([
    sbFetchSoft('fixtures_with_clubs', 'select=fixture_id,league_id,season,round,kickoff_at,status_short,home_club_name,away_club_name,home_team_name,away_team_name,home_team_id,away_team_id,goals_home,goals_away,venue_name&order=kickoff_at.asc'),
    loadDirectory(),
    fetch('/data/featured-matches.json').then(r => r.json()).catch(() => ({ matches: [], rule: '' })),
    fetch('/data/how-to-watch.json').then(r => r.json()).catch(() => ({ entries: [], fallbackRegion: 'UK' }))
  ]);
  return { fixtures: Array.isArray(fixtures) ? fixtures : null, directory, featured, watch };
}

function fixtureName(f, side) {
  return f[side + '_club_name'] || f[side + '_team_name'] || 'Club not named';
}

function isTopLeagueClub(name, directory) {
  const slug = clubSlugFromName(name, directory);
  const listed = (directory.clubs || []).find(c => c.slug === slug);
  if (listed && TOP_LEAGUES.includes(listed.league)) return true;
  return false;
}

function filterCoveredFixtures(fixtures, directory) {
  return (fixtures || []).filter(f => {
    const home = fixtureName(f, 'home');
    const away = fixtureName(f, 'away');
    const league = leagueNameFromId(f.league_id);
    if (TOP_LEAGUES.includes(league) || league === 'Primeira Liga' || /Champions|Europa|Conference/.test(league)) return true;
    return isTopLeagueClub(home, directory) || isTopLeagueClub(away, directory);
  });
}

function defaultRegion(watch) {
  const locale = (navigator.language || 'en-GB');
  if (watch.localeMap && watch.localeMap[locale]) return watch.localeMap[locale];
  const lang = locale.split('-')[0];
  if (watch.languageMap && watch.languageMap[lang] && lang !== 'en') return watch.languageMap[lang];
  return watch.fallbackRegion || 'UK';
}

function howToWatchLine(comp, region, watch) {
  const hit = (watch.entries || []).find(e => e.competition === comp && e.region === region && e.outlet);
  return hit ? hit.outlet : '';
}

function featuredFrom(fixtures, featured, directory) {
  const picked = [];
  (featured.matches || []).forEach(m => {
    const hit = fixtures.find(f => namesMatch(fixtureName(f, 'home'), m.home) && namesMatch(fixtureName(f, 'away'), m.away));
    if (hit) picked.push({ ...hit, tag: m.tag, rank: m.rank });
  });
  if (picked.length >= 8) return picked.slice(0, 8);
  const europe = new Set((directory.clubs || []).filter(c => c.europe).map(c => c.name));
  const rest = fixtures.filter(f => !picked.find(p => p.fixture_id === f.fixture_id));
  rest.sort((a, b) => {
    const ae = europe.has(fixtureName(a, 'home')) && europe.has(fixtureName(a, 'away')) ? 0 : 1;
    const be = europe.has(fixtureName(b, 'home')) && europe.has(fixtureName(b, 'away')) ? 0 : 1;
    return ae - be || String(a.kickoff_at).localeCompare(String(b.kickoff_at));
  });
  return picked.concat(rest).slice(0, 8);
}

function comingSoonFixtures() {
  return '<div class="coming-soon"><strong>Fixtures coming soon</strong><p>Cached fixture tables are empty or unavailable, so no scores or kick-off times are shown.</p></div>';
}

async function bootCalendar() {
  await loadCrestConfig();
  mountHeader('matches');
  mountBreadcrumbs([{ label: 'Home', href: '/' }, { label: 'Matches' }]);
  const host = document.getElementById('calendar');
  const bundle = await loadFixtureBundle();
  if (!bundle.fixtures || !bundle.fixtures.length) {
    host.innerHTML = comingSoonFixtures();
    return;
  }
  const fixtures = filterCoveredFixtures(bundle.fixtures, bundle.directory);
  if (!fixtures.length) {
    host.innerHTML = comingSoonFixtures();
    return;
  }
  const regionSel = document.getElementById('regionFilter');
  const zone = visitorZone();
  const region = defaultRegion(bundle.watch);
  regionSel.value = region;
  const featured = featuredFrom(fixtures, bundle.featured, bundle.directory);
  const featuredIds = new Set(featured.map(f => f.fixture_id));

  function render() {
    const comp = document.getElementById('compFilter').value;
    const club = document.getElementById('clubFilter').value;
    const day = document.getElementById('dayFilter').value;
    const regionNow = regionSel.value;
    const rows = fixtures.filter(f => {
      const local = formatKickoff(f.kickoff_at, zone);
      const league = leagueNameFromId(f.league_id);
      if (comp !== 'All' && league !== comp) return false;
      if (club !== 'All' && fixtureName(f, 'home') !== club && fixtureName(f, 'away') !== club) return false;
      if (day !== 'All' && local.date !== day) return false;
      return true;
    });
    const days = Array.from(new Set(rows.map(f => formatKickoff(f.kickoff_at, zone).date)));
    host.innerHTML = `<p class="caption">Times in ${escapeHtml(zone)}. ${rows.length} fixtures. Featured matches use the documented Matchday rule.</p>` + days.map(d => {
      const dayRows = rows.filter(f => formatKickoff(f.kickoff_at, zone).date === d);
      const label = formatKickoff(dayRows[0].kickoff_at, zone).day;
      return `<section class="cal-day"><h2>${escapeHtml(label)}</h2>${dayRows.map(f => {
        const local = formatKickoff(f.kickoff_at, zone);
        const home = fixtureName(f, 'home');
        const away = fixtureName(f, 'away');
        const league = leagueNameFromId(f.league_id);
        const line = howToWatchLine(league, regionNow, bundle.watch);
        return `<a class="cal-row${featuredIds.has(f.fixture_id) ? ' watch' : ''}" href="/matches/${f.fixture_id}">
          <span class="money">${escapeHtml(local.time)}</span>
          <span>${crestHtml(home, 24, clubSlugFromName(home, bundle.directory))} <strong>${escapeHtml(home)}</strong> v ${crestHtml(away, 24, clubSlugFromName(away, bundle.directory))} <strong>${escapeHtml(away)}</strong>
          ${line ? `<div class="how-to-watch">${escapeHtml(line)}</div>` : ''}</span>
          <span>${escapeHtml(league)}${featuredIds.has(f.fixture_id) ? ' · Watch' : ''}</span>
        </a>`;
      }).join('')}</section>`;
    }).join('') || '<p class="empty">No fixtures match these filters.</p>';
  }

  const clubs = Array.from(new Set(fixtures.flatMap(f => [fixtureName(f, 'home'), fixtureName(f, 'away')]))).sort();
  document.getElementById('clubFilter').innerHTML = '<option value="All">All clubs</option>' + clubs.map(c => `<option>${escapeHtml(c)}</option>`).join('');
  const localDays = Array.from(new Set(fixtures.map(f => formatKickoff(f.kickoff_at, zone).date)));
  document.getElementById('dayFilter').innerHTML = '<option value="All">All</option>' + localDays.map(d => `<option value="${d}">${d}</option>`).join('');
  ['compFilter', 'clubFilter', 'dayFilter', 'regionFilter'].forEach(id => document.getElementById(id).addEventListener('change', render));
  render();
}

async function bootMatch() {
  await loadCrestConfig();
  mountHeader('matches');
  const id = (location.pathname.match(/\/matches\/([^/]+)/) || [])[1];
  const host = document.getElementById('matchPage');
  const bundle = await loadFixtureBundle();
  if (!bundle.fixtures || !bundle.fixtures.length) {
    host.innerHTML = comingSoonFixtures();
    return;
  }
  const fixture = bundle.fixtures.find(f => String(f.fixture_id) === String(id));
  if (!fixture) {
    host.innerHTML = '<p class="empty">This match is not in the cached fixture list.</p>';
    return;
  }
  const details = await sbFetchSoft('fixture_details', `fixture_id=eq.${encodeURIComponent(id)}&select=events,lineups,statistics,players,fetched_at`);
  const home = fixtureName(fixture, 'home');
  const away = fixtureName(fixture, 'away');
  const local = formatKickoff(fixture.kickoff_at);
  const league = leagueNameFromId(fixture.league_id);
  const region = defaultRegion(bundle.watch);
  const line = howToWatchLine(league, region, bundle.watch);
  const rumours = await sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc') || [];
  const related = rumours.filter(r => namesMatch(r.club_name, home) || namesMatch(r.club_name, away)).slice(0, 6);
  host.innerHTML = `
    <div class="club-header">
      ${crestHtml(home, 64, clubSlugFromName(home, bundle.directory))}
      <h1>${escapeHtml(home)} v ${escapeHtml(away)}</h1>
      ${crestHtml(away, 64, clubSlugFromName(away, bundle.directory))}
    </div>
    <p class="caption">${escapeHtml(local.day)} · ${escapeHtml(local.time)} · ${escapeHtml(league)}${fixture.venue_name ? ' · ' + escapeHtml(fixture.venue_name) : ''}</p>
    <p class="caption">Score: ${fixture.goals_home == null || fixture.goals_away == null ? 'not played or not cached' : escapeHtml(fixture.goals_home) + '–' + escapeHtml(fixture.goals_away)}</p>
    <section class="module"><h2>How to watch</h2>${line ? `<p>${escapeHtml(line)}</p><p class="caption">Region ${escapeHtml(region)}. Full listings come from the static sourced config. Check the broadcaster before kick-off.</p>` : '<p class="empty">How-to-watch details are not confirmed for this competition in your region.</p>'}</section>
    <section class="module"><h2>Match details</h2>${details && details[0] ? '<p class="caption">Cached events and lineups are stored for this match.</p>' : '<p class="empty">Detailed match data is not cached yet.</p>'}</section>
    <section class="module"><h2>Related news and rumors</h2>${related.length ? related.map(r => itemCard(r, bundle.directory)).join('') : '<p class="empty">No stored news or rumors for these clubs.</p>'}</section>
    <p><a href="/clubs/${escapeHtml(clubSlugFromName(home, bundle.directory))}">${escapeHtml(home)}</a> · <a href="/clubs/${escapeHtml(clubSlugFromName(away, bundle.directory))}">${escapeHtml(away)}</a> · <a href="/matches">Back to calendar</a></p>`;
}

if (document.getElementById('calendar')) bootCalendar().catch(() => { document.getElementById('calendar').innerHTML = comingSoonFixtures(); });
if (document.getElementById('matchPage')) bootMatch().catch(() => { document.getElementById('matchPage').innerHTML = comingSoonFixtures(); });
