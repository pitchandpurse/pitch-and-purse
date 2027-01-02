const TOP_LEAGUES = ['Premier League', 'La Liga', 'Serie A', 'Bundesliga', 'Ligue 1'];
const CALENDAR_SLUGS = {
  'tottenham-hotspur': 'tottenham',
  'newcastle-united': 'newcastle',
  'athletic-club': 'athletic-bilbao',
  'roma': 'as-roma',
  'inter': 'inter',
  'ac-milan': 'milan',
  'hoffenheim': 'tsg-1899-hoffenheim',
  'freiburg': 'sc-freiburg',
  'mainz': 'mainz-05',
  'koln': '1-fc-koln',
  'augsburg': 'fc-augsburg',
  'hamburger-sv': 'hamburger-sv',
  'bayern-munchen': 'bayern-munich',
  'leeds-united': 'leeds-united',
  'verona': 'hellas-verona'
};

function namesMatch(a, b) {
  const left = slugify(a);
  const right = slugify(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const aliases = {
    'bayern-munchen': 'bayern-munich',
    'tottenham': 'tottenham-hotspur',
    'milan': 'ac-milan',
    'roma': 'as-roma',
    'fc-porto': 'porto',
    'sporting': 'sporting-cp'
  };
  const norm = (s) => aliases[s] || s;
  return norm(left) === norm(right) || norm(left).includes(norm(right)) || norm(right).includes(norm(left));
}

function calendarSlug(name, directory) {
  const raw = slugify(name);
  if (CALENDAR_SLUGS[raw]) return CALENDAR_SLUGS[raw];
  return clubSlugFromName(name, directory);
}

function fixtureKickoffValue(f) {
  if (!f) return '';
  if (f.kickoffAt || f.kickoff_at) return f.kickoffAt || f.kickoff_at;
  if (f.date && f.kickoffUk && /^\d{1,2}:\d{2}$/.test(f.kickoffUk)) {
    return `${f.date}T${f.kickoffUk}:00`;
  }
  return f.date || '';
}

function fixtureKickoffMs(f) {
  return parseKickoffMs(fixtureKickoffValue(f));
}

function sortFixturesChronologically(fixtures) {
  return (fixtures || []).slice().sort((a, b) => {
    const am = fixtureKickoffMs(a);
    const bm = fixtureKickoffMs(b);
    if (Number.isFinite(am) && Number.isFinite(bm) && am !== bm) return am - bm;
    if (Number.isFinite(am) !== Number.isFinite(bm)) return Number.isFinite(am) ? -1 : 1;
    return String(fixtureId(a) || '').localeCompare(String(fixtureId(b) || ''));
  });
}

function fixtureHasResult(f) {
  if (!f) return false;
  if (f.score || f.result) return true;
  if (f.homeScore != null && f.awayScore != null) return true;
  if (f.home_score != null && f.away_score != null) return true;
  const status = String(f.status || '').toLowerCase();
  return ['ft', 'finished', 'aet', 'pen', 'played'].includes(status);
}

function fixtureResultLabel(f) {
  if (f.score) return String(f.score);
  if (f.result) return String(f.result);
  if (f.homeScore != null && f.awayScore != null) return `${f.homeScore}–${f.awayScore}`;
  if (f.home_score != null && f.away_score != null) return `${f.home_score}–${f.away_score}`;
  return '';
}

function ukDateStamp(ms, zone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone || 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(ms));
}

function addDaysStamp(stamp, days) {
  const ms = Date.parse(stamp + 'T12:00:00Z') + days * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

async function loadSeasonFixtures() {
  try {
    const res = await fetch('/api/season-fixtures');
    if (!res.ok) return null;
    const payload = await res.json();
    const fixtures = Array.isArray(payload) ? payload : (payload.fixtures || payload.matches || []);
    return Array.isArray(fixtures) && fixtures.length ? fixtures : null;
  } catch (err) {
    return null;
  }
}

function mergeFixtureLists(base, overlay) {
  const rows = [];
  const seen = new Set();
  const keyOf = (f) => {
    const id = fixtureId(f);
    if (id) return 'id:' + id;
    return [f.date || '', fixtureName(f, 'home'), fixtureName(f, 'away')].join('|').toLowerCase();
  };
  (overlay || []).forEach(f => {
    const key = keyOf(f);
    seen.add(key);
    rows.push(f);
  });
  (base || []).forEach(f => {
    const key = keyOf(f);
    const dateKey = [f.date || String(fixtureKickoffValue(f)).slice(0, 10), fixtureName(f, 'home'), fixtureName(f, 'away')].join('|').toLowerCase();
    if (seen.has(key) || seen.has(dateKey)) return;
    seen.add(key);
    rows.push(f);
  });
  return sortFixturesChronologically(rows);
}

function windowEntries(manifest) {
  const listed = Array.isArray(manifest && manifest.windows) ? manifest.windows : [];
  if (listed.length) {
    return listed.map(item => typeof item === 'string'
      ? { window: item, file: `/data/match-calendar/${item}.json` }
      : item);
  }
  if (manifest && (manifest.file || manifest.window)) {
    return [{ window: manifest.window, file: manifest.file || `/data/match-calendar/${manifest.window}.json` }];
  }
  return [];
}

async function loadWindowCalendar() {
  try {
    const manifestRes = await fetch('/data/match-calendar/current.json');
    if (!manifestRes.ok) return null;
    const manifest = await manifestRes.json();
    const entries = windowEntries(manifest);
    if (!entries.length) return null;
    const loaded = await Promise.all(entries.map(async entry => {
      const file = entry.file || (entry.window ? `/data/match-calendar/${entry.window}.json` : '');
      if (!file) return null;
      const windowRes = await fetch(file);
      if (!windowRes.ok) return null;
      const calendar = await windowRes.json();
      if (!calendar || !Array.isArray(calendar.fixtures) || !calendar.fixtures.length) return null;
      calendar.fixtures = calendar.fixtures.map(f => ({
        ...f,
        window: calendar.window,
        howToWatch: calendar.howToWatch
      }));
      (calendar.featured || []).forEach(item => { item.window = calendar.window; });
      return calendar;
    }));
    const windows = loaded.filter(Boolean);
    if (!windows.length) return null;
    const fixtures = sortFixturesChronologically(windows.flatMap(w => w.fixtures));
    const featured = windows.flatMap(w => w.featured || []);
    const competitions = Array.from(new Set(fixtures.map(fixtureCompetition)));
    return {
      windows,
      window: windows.map(w => w.window).join(', '),
      fixtures,
      featured,
      competitions,
      howToWatch: windows[0].howToWatch || { fallbackRegion: 'UK' }
    };
  } catch (err) {
    return null;
  }
}

function fixtureDateKey(fixture) {
  if (fixture.date) return fixture.date;
  const kickoff = fixtureKickoff(fixture);
  if (!kickoff) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(kickoff));
}

function overlayWindowOnSeason(seasonFixtures, windowCal) {
  const windowFixtures = (windowCal && windowCal.fixtures) || [];
  const used = new Set();
  const merged = (seasonFixtures || []).map(raw => {
    const hit = windowFixtures.find(w =>
      fixtureDateKey(w) === fixtureDateKey(raw) &&
      namesMatch(fixtureName(w, 'home'), fixtureName(raw, 'home')) &&
      namesMatch(fixtureName(w, 'away'), fixtureName(raw, 'away'))
    );
    if (!hit) return { ...raw };
    used.add(hit.id);
    return {
      ...raw,
      matchdayId: hit.id,
      venue: hit.venueUnconfirmed ? 'TBC' : (hit.venue || raw.venue),
      venueSource: hit.venueSource,
      venueUnconfirmed: !!hit.venueUnconfirmed,
      notes: hit.notes || '',
      tbc: !!hit.tbc,
      kickoffUnconfirmed: !!hit.kickoffUnconfirmed,
      ukSaturdayBlackout: !!hit.ukSaturdayBlackout,
      standoutWatch: hit.standoutWatch,
      howToWatch: hit.howToWatch,
      window: hit.window,
      featuredRank: hit.featuredRank,
      featuredStakes: hit.featuredStakes,
      kickoffUk: hit.kickoffUk || raw.kickoffUk,
      kickoffEt: hit.kickoffEt,
      home: hit.tbc ? hit.home : fixtureName(raw, 'home'),
      away: hit.tbc ? hit.away : fixtureName(raw, 'away')
    };
  });
  windowFixtures.forEach(w => {
    if (!used.has(w.id)) merged.push({ ...w, overlayOnly: true });
  });
  const fixtures = sortFixturesChronologically(merged);
  return {
    window: windowCal ? windowCal.window : 'season',
    windows: (windowCal && windowCal.windows) || [],
    source: 'football-data.org v4',
    fixtures,
    competitions: Array.from(new Set(fixtures.map(fixtureCompetition))),
    featured: (windowCal && windowCal.featured) || [],
    howToWatch: (windowCal && windowCal.howToWatch) || { fallbackRegion: 'UK' },
    season: true
  };
}

function featuredFixtureIds(calendar) {
  const ids = new Set();
  (calendar.featured || []).forEach(item => {
    if (!item.fixtureId) return;
    ids.add(item.fixtureId);
    const hit = (calendar.fixtures || []).find(f => f.id === item.fixtureId || f.matchdayId === item.fixtureId);
    if (hit) ids.add(hit.id);
  });
  return ids;
}

function monthKeyFromFixture(fixture, zone) {
  return formatKickoff(fixtureKickoff(fixture), zone).date.slice(0, 7);
}

async function loadFixtureBundle() {
  const [windowCal, directory, season] = await Promise.all([
    loadWindowCalendar(),
    loadDirectory(),
    loadSeasonFixtures()
  ]);
  let calendar = windowCal;
  if (season) calendar = overlayWindowOnSeason(season, windowCal);
  const fixtures = calendar ? calendar.fixtures : [];
  return {
    calendar,
    directory,
    fixtures: fixtures.length ? fixtures : null,
    featured: calendar ? calendar.featured : [],
    watch: calendar ? calendar.howToWatch : { fallbackRegion: 'UK' }
  };
}

function fixtureName(f, side) {
  return f[side] || f[side + '_club_name'] || f[side + '_team_name'] || 'Club not named';
}

function fixtureId(f) {
  return f.id || f.fixture_id;
}

function fixtureKickoff(f) {
  return fixtureKickoffValue(f);
}

function fixtureCompetition(f) {
  return f.competition || leagueNameFromId(f.league_id);
}

function defaultRegion(watch) {
  const locale = (navigator.language || 'en-GB');
  if (watch.localeMap && watch.localeMap[locale]) return watch.localeMap[locale];
  const lang = locale.split('-')[0];
  if (watch.languageMap && watch.languageMap[lang] && lang !== 'en') return watch.languageMap[lang];
  return watch.fallbackRegion || 'UK';
}

function competitionWatch(comp, watch) {
  return (watch.competitions || []).find(e => e.competition === comp) || null;
}

function europeWatchFor(region, europeText) {
  if (!europeText || europeText === 'TBC') return '';
  const labels = { ES: 'Spain', DE: 'Germany', IT: 'Italy', FR: 'France', PT: 'Portugal' };
  const label = labels[region];
  if (!label) return '';
  const parts = String(europeText).split(/[;·]/).map(s => s.trim()).filter(Boolean);
  for (const part of parts) {
    const match = part.match(/^([^:]+):\s*(.+)$/);
    if (!match) continue;
    const countries = match[1].split(/\s+and\s+|,\s*/).map(s => s.trim());
    if (countries.some(country => country.toLowerCase() === label.toLowerCase())) {
      return match[2].replace(/\s*·\s*pick TBC$/i, ' · pick TBC');
    }
  }
  return '';
}

function fixtureTimeLabel(fixture, zone) {
  if (fixture && fixture.kickoffUnconfirmed) return 'TBC';
  return formatKickoff(fixtureKickoff(fixture), zone).time;
}

function fixtureDayLabel(fixture, zone) {
  if (fixture && fixture.date) {
    const local = formatKickoff(fixture.kickoffUnconfirmed ? fixture.date : fixtureKickoff(fixture), zone);
    return local.day || fixture.date;
  }
  return formatKickoff(fixtureKickoff(fixture), zone).day;
}

function howToWatchLine(fixture, region, watch) {
  if (region === 'UK' && fixture.ukSaturdayBlackout) {
    return 'Not shown live in the UK (Saturday 15:00 blackout)';
  }
  watch = fixture.howToWatch || watch;
  const row = competitionWatch(fixtureCompetition(fixture), watch);
  const cell = row && row.regions ? row.regions[region] : null;
  if (cell && cell.outlet === 'TBC') return 'TBC';
  const standout = fixture.standoutWatch;
  if (standout) {
    const direct = standout[region];
    if (direct) return direct;
    const europe = europeWatchFor(region, standout.Europe);
    if (europe) return europe;
  }
  if (cell && cell.outlet) return cell.outlet;
  return 'TBC';
}

function featuredFrom(calendar) {
  const byId = Object.fromEntries(((calendar && calendar.fixtures) || []).map(f => [fixtureId(f), f]));
  return (calendar.featured || [])
    .filter(m => m.fixtureId)
    .slice()
    .sort((a, b) => {
      const am = fixtureKickoffMs(byId[a.fixtureId] || a);
      const bm = fixtureKickoffMs(byId[b.fixtureId] || b);
      if (Number.isFinite(am) && Number.isFinite(bm) && am !== bm) return am - bm;
      return (a.rank || 99) - (b.rank || 99);
    });
}

function weekStripFixtures(fixtures, now = Date.now(), zone = 'Europe/London') {
  const today = ukDateStamp(now, zone);
  const recentStart = addDaysStamp(today, -2);
  const weekEnd = addDaysStamp(today, 7);
  const rows = sortFixturesChronologically(fixtures);
  const recentResults = rows.filter(f => {
    const stamp = f.date || ukDateStamp(fixtureKickoffMs(f), zone);
    return fixtureHasResult(f) && stamp >= recentStart && stamp <= today;
  });
  const upcoming = rows.filter(f => {
    const ms = fixtureKickoffMs(f);
    const stamp = f.date || (Number.isFinite(ms) ? ukDateStamp(ms, zone) : '');
    if (recentResults.includes(f)) return false;
    if (!stamp) return false;
    return stamp >= today && stamp <= weekEnd && (!Number.isFinite(ms) || ms >= now - 3 * 3600000);
  });
  return recentResults.concat(upcoming);
}

function comingSoonFixtures() {
  return '<div class="coming-soon"><strong>Fixtures coming soon</strong><p>No match-calendar window file is present, so no kick-off times are shown.</p></div>';
}

function clubLink(name, directory) {
  if (!name || /^tbc\b/i.test(name)) return escapeHtml(name || 'TBC');
  const slug = calendarSlug(name, directory);
  return `<a href="/clubs/${escapeHtml(slug)}">${escapeHtml(name)}</a>`;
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
  const fixtures = sortFixturesChronologically(bundle.fixtures);
  const regionSel = document.getElementById('regionFilter');
  const zone = visitorZone();
  const region = defaultRegion(bundle.watch);
  if (regionSel) regionSel.value = region;
  const featured = featuredFrom(bundle.calendar);
  const featuredIds = featuredFixtureIds(bundle.calendar);
  const months = Array.from(new Set(fixtures.map(f => monthKeyFromFixture(f, zone)).filter(Boolean))).sort();
  const todayMonth = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7);
  let monthIndex = Math.max(0, months.indexOf(todayMonth) === -1 ? months.findIndex(m => m >= todayMonth) : months.indexOf(todayMonth));
  if (monthIndex < 0) monthIndex = 0;

  const compSel = document.getElementById('compFilter');
  if (compSel) {
    const comps = bundle.calendar.competitions || Array.from(new Set(fixtures.map(fixtureCompetition)));
    compSel.innerHTML = '<option>All</option>' + comps.map(c => `<option>${escapeHtml(c)}</option>`).join('');
  }

  function monthFixtures() {
    const month = months[monthIndex];
    return fixtures.filter(f => monthKeyFromFixture(f, zone) === month);
  }

  function fillDayFilter() {
    const localDays = Array.from(new Set(monthFixtures().map(f => f.kickoffUnconfirmed ? f.date : formatKickoff(fixtureKickoff(f), zone).date))).sort();
    document.getElementById('dayFilter').innerHTML = '<option value="All">All</option>' + localDays.map(d => `<option value="${d}">${d}</option>`).join('');
  }

  function render() {
    const month = months[monthIndex] || '';
    const label = month ? new Intl.DateTimeFormat(navigator.language || 'en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T00:00:00Z')) : '';
    const monthLabel = document.getElementById('monthLabel');
    if (monthLabel) monthLabel.textContent = label;
    const prev = document.getElementById('monthPrev');
    const next = document.getElementById('monthNext');
    if (prev) prev.disabled = monthIndex <= 0;
    if (next) next.disabled = monthIndex >= months.length - 1;
    const comp = document.getElementById('compFilter').value;
    const club = document.getElementById('clubFilter').value;
    const day = document.getElementById('dayFilter').value;
    const regionNow = regionSel.value;
    const rows = monthFixtures().filter(f => {
      const local = formatKickoff(fixtureKickoff(f), zone);
      if (comp !== 'All' && fixtureCompetition(f) !== comp) return false;
      if (club !== 'All' && fixtureName(f, 'home') !== club && fixtureName(f, 'away') !== club) return false;
      if (day !== 'All' && local.date !== day) return false;
      return true;
    });
    const ordered = sortFixturesChronologically(rows);
    const days = Array.from(new Set(ordered.map(f => formatKickoff(fixtureKickoff(f), zone).date))).sort();
    const windowLabel = ((bundle.calendar && bundle.calendar.windows) || []).map(w => `${w.from} to ${w.to}`).join(' and ') || 'the loaded Matchday windows';
    const sourceNote = bundle.calendar.season
      ? `${ordered.length} fixtures in ${label}. Season data from football-data.org, with the Matchday windows overlaid.`
      : `${ordered.length} fixtures from ${escapeHtml(windowLabel)}.`;
    host.innerHTML = `<p class="caption">Times in ${escapeHtml(zone)}. ${sourceNote} Featured matches from each window are listed by kick-off.</p>` + days.map(d => {
      const dayRows = ordered.filter(f => (f.date || formatKickoff(fixtureKickoff(f), zone).date) === d || formatKickoff(fixtureKickoff(f), zone).date === d);
      const dayLabel = fixtureDayLabel(dayRows[0], zone);
      return `<section class="cal-day"><h2>${escapeHtml(dayLabel)}</h2>${dayRows.map(f => {
        const home = fixtureName(f, 'home');
        const away = fixtureName(f, 'away');
        const league = fixtureCompetition(f);
        const line = howToWatchLine(f, regionNow, bundle.watch);
        const watchClass = featuredIds.has(fixtureId(f)) || featuredIds.has(f.matchdayId) ? ' watch' : '';
        const score = f.goalsHome == null || f.goalsAway == null ? '' : ` · ${f.goalsHome}–${f.goalsAway}`;
        return `<a class="cal-row${watchClass}" href="/matches/${encodeURIComponent(fixtureId(f))}">
          <span class="money">${escapeHtml(fixtureTimeLabel(f, zone))}</span>
          <span>${crestHtml(home, 24, calendarSlug(home, bundle.directory))} <strong>${escapeHtml(home)}</strong> v ${crestHtml(away, 24, calendarSlug(away, bundle.directory))} <strong>${escapeHtml(away)}</strong>${escapeHtml(score)}
          ${f.tbc ? '<div class="how-to-watch">Taça da Liga final · teams TBC</div>' : ''}
          ${f.kickoffUnconfirmed ? '<div class="how-to-watch">Kick-off TBC</div>' : ''}
          ${f.venueUnconfirmed ? '<div class="how-to-watch">Venue TBC</div>' : ''}
          ${line ? `<div class="how-to-watch">${escapeHtml(line)}</div>` : ''}</span>
          <span>${escapeHtml(league)}${watchClass ? ' · Watch' : ''}</span>
        </a>`;
      }).join('')}</section>`;
    }).join('') || '<p class="empty">No fixtures match these filters.</p>';
  }

  const clubs = Array.from(new Set(fixtures.flatMap(f => [fixtureName(f, 'home'), fixtureName(f, 'away')]))).sort();
  document.getElementById('clubFilter').innerHTML = '<option value="All">All clubs</option>' + clubs.map(c => `<option>${escapeHtml(c)}</option>`).join('');
  fillDayFilter();
  ['compFilter', 'clubFilter', 'dayFilter', 'regionFilter'].forEach(id => document.getElementById(id).addEventListener('change', render));
  const prev = document.getElementById('monthPrev');
  const next = document.getElementById('monthNext');
  if (prev) prev.addEventListener('click', () => { if (monthIndex > 0) { monthIndex -= 1; fillDayFilter(); render(); } });
  if (next) next.addEventListener('click', () => { if (monthIndex < months.length - 1) { monthIndex += 1; fillDayFilter(); render(); } });
  render();
}

function howToWatchDetails(fixture, watch, region) {
  watch = fixture.howToWatch || watch;
  const comp = fixtureCompetition(fixture);
  const row = competitionWatch(comp, watch);
  const regions = (watch && watch.regions) || {};
  const standout = fixture.standoutWatch;
  const regionRows = Object.keys(regions).map(code => {
    const cell = row && row.regions ? row.regions[code] : null;
    let text = cell && cell.outlet ? cell.outlet : 'TBC';
    if (code === 'UK' && fixture.ukSaturdayBlackout) text = 'Not shown live in the UK (Saturday 15:00 blackout). ' + text;
    if (text !== 'TBC' && standout && standout[code] && code !== 'Europe') text = standout[code];
    const europe = text !== 'TBC' && standout ? europeWatchFor(code, standout.Europe) : '';
    if (europe) text = europe;
    const current = code === region ? ' · your region' : '';
    return `<p><strong>${escapeHtml(regions[code] || code)}</strong>${current}: ${escapeHtml(text)}</p>`;
  }).join('');
  const notes = ((watch && watch.notes) || []).map(n => `<p class="caption">${escapeHtml(n)}</p>`).join('');
  return `${regionRows || '<p class="empty">How-to-watch details are not confirmed for this competition.</p>'}${notes}<p class="caption">Region defaults from the browser locale, with a UK fallback. Check the broadcaster before kick-off.</p>`;
}

function storylineHtml(featured) {
  if (!featured) return '';
  const bullets = (featured.bullets || []).map(b => `<li>${b.label ? `<strong>${escapeHtml(b.label)}:</strong> ` : ''}${escapeHtml(b.text)}</li>`).join('');
  return `<section class="module"><h2>Why watch</h2><p>${escapeHtml(featured.stakes || featured.heading || '')}</p>${bullets ? `<ul>${bullets}</ul>` : ''}</section>`;
}

async function bootMatch() {
  await loadCrestConfig();
  mountHeader('matches');
  const id = decodeURIComponent((location.pathname.match(/\/matches\/([^/]+)/) || [])[1] || '');
  const host = document.getElementById('matchPage');
  const bundle = await loadFixtureBundle();
  if (!bundle.fixtures || !bundle.fixtures.length) {
    host.innerHTML = comingSoonFixtures();
    return;
  }
  const fixture = bundle.fixtures.find(f => String(fixtureId(f)) === String(id) || String(f.matchdayId || '') === String(id));
  if (!fixture) {
    host.innerHTML = '<p class="empty">This match is not in the current Matchday window.</p>';
    return;
  }
  const home = fixtureName(fixture, 'home');
  const away = fixtureName(fixture, 'away');
  const local = formatKickoff(fixtureKickoff(fixture));
  const league = fixtureCompetition(fixture);
  const region = defaultRegion(bundle.watch);
  const featured = (bundle.featured || []).find(m => m.fixtureId === fixtureId(fixture) || m.fixtureId === fixture.matchdayId);
  const rumours = (await loadMergedNewsRumors(bundle.directory)).rows || [];
  const related = rumours.filter(r => rumourTouchesClub(r, home, bundle.directory) || rumourTouchesClub(r, away, bundle.directory) || namesMatch(r.club_name, home) || namesMatch(r.club_name, away)).slice(0, 6);
  host.innerHTML = `
    <div class="club-header">
      ${crestHtml(home, 64, calendarSlug(home, bundle.directory))}
      <h1>${escapeHtml(home)} v ${escapeHtml(away)}</h1>
      ${crestHtml(away, 64, calendarSlug(away, bundle.directory))}
    </div>
    <p class="caption">${escapeHtml(fixtureDayLabel(fixture, visitorZone()))} · ${escapeHtml(fixtureTimeLabel(fixture, visitorZone()))} · ${escapeHtml(league)} · ${escapeHtml(fixture.venueUnconfirmed ? 'Venue TBC' : (fixture.venue || 'Venue TBC'))}</p>
    <p class="caption">UK ${escapeHtml(fixture.kickoffUk || 'TBC')} · ET ${escapeHtml(fixture.kickoffEt || 'TBC')}${fixture.notes ? ' · ' + escapeHtml(fixture.notes) : ''}${fixture.tbc ? ' · Teams TBC' : ''}${fixture.goalsHome == null || fixture.goalsAway == null ? '' : ' · ' + escapeHtml(fixture.goalsHome) + '–' + escapeHtml(fixture.goalsAway)}</p>
    ${storylineHtml(featured)}
    <section class="module"><h2>How to watch</h2>${howToWatchDetails(fixture, bundle.watch, region)}</section>
    <section class="module"><h2>Related news and rumors</h2>${related.length ? related.map(r => itemCard(r, bundle.directory)).join('') : '<p class="empty">No stored news or rumors for these clubs.</p>'}</section>
    <p>${clubLink(home, bundle.directory)} · ${clubLink(away, bundle.directory)} · <a href="/matches">Back to calendar</a></p>`;
}

async function renderHomeMatches(directory) {
  const host = document.getElementById('weekMatchList');
  if (!host) return;
  await renderWeekStrip(directory);
}

async function renderWeekStrip(directory) {
  const host = document.getElementById('weekStripTrack') || document.getElementById('weekMatchList');
  if (!host) return;
  const bundle = await loadFixtureBundle();
  const dir = directory || bundle.directory;
  if (!bundle.fixtures || !bundle.fixtures.length) {
    host.innerHTML = '<div class="coming-soon"><strong>Fixtures coming soon</strong><p>No match-calendar window file is present.</p></div>';
    return;
  }
  const zone = visitorZone();
  const show = weekStripFixtures(bundle.fixtures, Date.now(), 'Europe/London');
  if (!show.length) {
    host.innerHTML = '<p class="empty">No fixtures in the next seven days.</p>';
    return;
  }
  host.innerHTML = show.map(f => {
    const home = fixtureName(f, 'home');
    const away = fixtureName(f, 'away');
    const result = fixtureResultLabel(f);
    const when = result ? `Result · ${fixtureDayLabel(f, zone)}` : `${fixtureDayLabel(f, zone)} · ${fixtureTimeLabel(f, zone)}`;
    return `<a class="week-chip" href="/matches/${encodeURIComponent(fixtureId(f))}">
      <span class="week-chip-when">${escapeHtml(when)}</span>
      <span class="week-chip-teams">${crestHtml(home, 20, calendarSlug(home, dir))} <strong>${escapeHtml(home)}</strong> v ${crestHtml(away, 20, calendarSlug(away, dir))} <strong>${escapeHtml(away)}</strong></span>
      <span class="week-chip-comp">${escapeHtml(result || fixtureCompetition(f))}</span>
    </a>`;
  }).join('');
}

if (document.getElementById('calendar')) bootCalendar().catch(() => { document.getElementById('calendar').innerHTML = comingSoonFixtures(); });
if (document.getElementById('matchPage')) bootMatch().catch(() => { document.getElementById('matchPage').innerHTML = comingSoonFixtures(); });
if (document.getElementById('weekStrip')) {
  loadCrestConfig().then(() => renderWeekStrip()).catch(() => {
    const host = document.getElementById('weekStripTrack');
    if (host) host.innerHTML = '<p class="empty">Fixtures could not be loaded.</p>';
  });
}
