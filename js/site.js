/* Shared public helpers. Uses the same anon key already published in index.html. */
var SUPABASE_URL = 'https://mypiidduemhkiumuxahv.supabase.co';
var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15cGlpZGR1ZW1oa2l1bXV4YWh2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI5MDg0NDgsImV4cCI6MjA4ODQ4NDQ0OH0.nfgJ8_c5R7pUJyUzq6TXT2yNClmThyHpSxPqft7Qj3g';

function slugify(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

async function sbFetchSoft(table, params) {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${params}`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json'
      }
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  }
}

function sourceLink(source) {
  const text = String(source || 'Source not listed');
  if (/^https?:\/\//i.test(text)) {
    return `<a href="${escapeHtml(text)}" target="_blank" rel="noreferrer">${escapeHtml(text)}</a>`;
  }
  return escapeHtml(text);
}

function pitchMark(size) {
  const s = size || 32;
  return `<svg viewBox="0 0 64 64" width="${s}" height="${s}" role="img" aria-label="Pitch and coin mark"><rect x="4" y="10" width="56" height="44" rx="6" fill="none" stroke="#087A45" stroke-width="3"/><line x1="32" y1="10" x2="32" y2="54" stroke="#087A45" stroke-width="2"/><circle cx="32" cy="32" r="8" fill="none" stroke="#087A45" stroke-width="2"/><circle cx="48" cy="22" r="7" fill="#C4322A"/></svg>`;
}

function mountHeader(current) {
  let header = document.querySelector('.site-header');
  if (!header) {
    header = document.createElement('header');
    header.className = 'site-header';
    const old = document.querySelector('header');
    if (old) old.replaceWith(header);
    else document.body.insertBefore(header, document.body.firstChild);
  }
  header.innerHTML = `
    <a class="brand" href="/">${pitchMark(32)}<span>Pitch <span class="amp">&amp;</span> Purse</span></a>
    <div class="site-search">
      <label class="visually-hidden" for="siteSearch" style="position:absolute;left:-9999px">Search clubs, players and rumors</label>
      <input id="siteSearch" type="search" placeholder="Search clubs, players and rumors" autocomplete="off">
      <div class="search-results" id="searchResults" role="listbox"></div>
    </div>
    <nav class="site-nav" id="siteNav" aria-label="Site"></nav>`;
  mountNav(current);
  bindSearch();
}

function mountNav(current) {
  const host = document.getElementById('siteNav');
  if (!host) return;
  const items = [
    ['news', 'News & Rumors', '/news-rumors'],
    ['matches', 'Matches', '/matches'],
    ['january', 'January Window', '/january-window'],
    ['clubs', 'Clubs', '/clubs'],
    ['finance', 'Finance', '/#finance'],
    ['compare', 'Compare', '/compare'],
    ['rules', 'Rules', '/rules'],
    ['saved', 'Saved clubs', '/saved']
  ];
  host.innerHTML = items.map(([id, label, href]) =>
    `<a href="${href}"${current === id ? ' aria-current="page"' : ''}>${label}</a>`
  ).join('');
}

function mountBreadcrumbs(parts) {
  let host = document.getElementById('breadcrumbs');
  if (!host) {
    host = document.createElement('nav');
    host.id = 'breadcrumbs';
    host.className = 'breadcrumbs';
    host.setAttribute('aria-label', 'Breadcrumb');
    const header = document.querySelector('.site-header');
    if (header && header.nextSibling) header.parentNode.insertBefore(host, header.nextSibling);
    else document.body.insertBefore(host, document.body.firstChild);
  }
  host.innerHTML = (parts || []).map((p, i) => {
    const label = escapeHtml(p.label);
    return p.href && i < parts.length - 1 ? `<a href="${escapeHtml(p.href)}">${label}</a>` : `<span>${label}</span>`;
  }).join(' / ');
}

let crestConfig = { showCrests: true, cdn: 'https://media.api-sports.io/football/teams/{id}.png', clubs: {} };
let directoryCache = null;

async function loadCrestConfig() {
  try {
    const res = await fetch('/data/crest-config.json');
    if (res.ok) crestConfig = await res.json();
  } catch (err) {}
  return crestConfig;
}

async function loadDirectory() {
  if (directoryCache) return directoryCache;
  directoryCache = await fetch('/data/club-directory.json').then(r => r.json()).catch(() => ({ clubs: [], aliases: {} }));
  return directoryCache;
}

function clubSlugFromName(name, directory) {
  const raw = slugify(name);
  return (directory && directory.aliases && directory.aliases[raw]) || raw;
}

function monogram(name) {
  const words = String(name || 'FC').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'FC';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words.map(w => w[0]).join('').slice(0, 3).toUpperCase();
}

function crestHtml(name, size, slug) {
  const s = size || 24;
  const radius = Math.max(4, Math.round(s * 0.18));
  const club = (crestConfig.clubs && (crestConfig.clubs[slug] || crestConfig.clubs[slugify(name)])) || {};
  const hide = crestConfig.showCrests === false || club.hideCrest;
  const id = club.apiTeamId;
  const src = !hide && id ? String(crestConfig.cdn || '').replace('{id}', id) : '';
  const letters = monogram(name);
  if (!src) {
    return `<span class="crest" title="${escapeHtml(name)}" style="width:${s}px;height:${s}px;border-radius:${radius}px"><span class="mono" style="font-size:${Math.max(8, Math.round(s * 0.28))}px">${escapeHtml(letters)}</span></span>`;
  }
  return `<span class="crest" title="${escapeHtml(name)}" style="width:${s}px;height:${s}px;border-radius:${radius}px"><img src="${escapeHtml(src)}" alt="${escapeHtml(name)} crest" width="${s}" height="${s}" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'mono',textContent:'${letters}'}))"></span>`;
}

const RUMOR_MAX_AGE_DAYS = 45;
const NEWS_MAX_AGE_DAYS = 120;

function isTestRumour(r) {
  if (!r) return true;
  if (String(r.source || '').toLowerCase() === 'test') return true;
  if (/^test player$/i.test(String(r.player || '').trim())) return true;
  return false;
}

function rumourTimestamp(r) {
  const created = r && r.created_at;
  const updated = r && r.updated_at;
  const stamp = updated && created && updated > created ? updated : (updated || created);
  return Date.parse(stamp);
}

function isCurrentItem(r, now = Date.now()) {
  if (!r || isTestRumour(r)) return false;
  if (r.expires_at) {
    const expires = Date.parse(r.expires_at);
    if (Number.isFinite(expires) && expires < now) return false;
  }
  const t = rumourTimestamp(r);
  if (!Number.isFinite(t)) return false;
  const days = (now - t) / 86400000;
  return days <= (itemKind(r) === 'news' ? NEWS_MAX_AGE_DAYS : RUMOR_MAX_AGE_DAYS);
}

function directoryClubByName(name, directory) {
  if (!directory || !name) return null;
  const raw = slugify(name);
  const mapped = (directory.aliases && directory.aliases[raw]) || raw;
  const listed = (directory.clubs || []).find(c => c.slug === mapped || slugify(c.name) === raw || c.slug === raw);
  if (listed) return listed;
  return (directory.outOfScope || []).find(c => c.slug === mapped || c.slug === raw || slugify(c.name) === raw) || null;
}

function isInScopeClub(name, directory) {
  if (!name) return false;
  const hit = directoryClubByName(name, directory);
  if (!hit) return true;
  if (hit.inScope === false) return false;
  return !(directory.outOfScope || []).some(c => c.slug === hit.slug);
}

function isCurrentRumour(r, directory, now = Date.now()) {
  return isCurrentItem(r, now) && isInScopeClub(r && r.club_name, directory);
}

function filterCurrentRumours(rows, directory, now = Date.now()) {
  return (Array.isArray(rows) ? rows : []).filter(r => isCurrentRumour(r, directory, now));
}

function inScopeClubs(directory) {
  return ((directory && directory.clubs) || []).filter(c => c && c.inScope !== false);
}

function outOfScopeClub(slug, directory) {
  if (!directory || !slug) return null;
  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  return (directory.outOfScope || []).find(c => c.slug === canonical || c.slug === slug) || null;
}

function itemKind(r) {
  const stage = String((r && (r.stage || r.status || r.detail)) || '').toLowerCase();
  const detail = String((r && r.detail) || '').toLowerCase();
  const renewal = /renew|new contract|extends/.test(detail + ' ' + stage);
  const announced = r && (r.status === 'confirmed' || r.item_type === 'news') && !/agreed|medical|pending/.test(stage);
  if (renewal && r && r.status !== 'confirmed' && r.item_type !== 'news') return 'rumor';
  if (renewal && r && r.status !== 'confirmed') return 'rumor';
  if (/agreed|medical/.test(stage) && r && r.status !== 'confirmed') return 'rumor';
  if (r && r.item_type === 'news' && announced) return 'news';
  if (r && r.item_type === 'news' && r.status === 'confirmed') return 'news';
  if (r && r.item_type === 'news' && /injur/.test(detail + stage)) return 'news';
  return 'rumor';
}

function reliabilityOf(r) {
  const score = r && (r.rq_score ?? r.rqScore);
  if (score != null && score !== '') {
    const n = Number(score);
    if (n >= 8) return 'high';
    if (n >= 5) return 'medium';
    return 'low';
  }
  const tier = String((r && (r.rq_tier || r.rqTier)) || '').toUpperCase();
  if (tier === 'T1') return 'high';
  if (tier === 'T2') return 'medium';
  if (tier === 'T3' || tier === 'T4') return 'low';
  return 'pending';
}

function reliabilityLabel(rel) {
  if (rel === 'high') return '◆ High';
  if (rel === 'medium') return '● Medium';
  if (rel === 'low') return '! Low';
  return '○ Reliability pending';
}

function rumourBadge(r) {
  const kind = itemKind(r);
  const rel = reliabilityOf(r);
  const denied = r && r.status === 'denied';
  const stage = r && r.stage;
  return `<div class="rq-badge">
    <span class="item-type ${kind}">${kind === 'news' ? 'NEWS' : 'RUMOR'}</span>
    ${kind === 'rumor' ? `<span class="rel-badge rel-${rel}">${reliabilityLabel(rel)}</span>` : `<span class="pill ${r && r.status === 'confirmed' ? 'news' : ''}">${r && r.status === 'confirmed' ? 'Official' : 'Reported'}</span>`}
    ${denied ? '<span class="denied-flag">Denied</span>' : ''}
    ${stage ? `<span class="rq-meta">${escapeHtml(stage)}</span>` : ''}
  </div>`;
}

function itemCard(r, directory) {
  const kind = itemKind(r);
  const rel = reliabilityOf(r);
  const slug = clubSlugFromName(r.club_name, directory);
  const listed = ((directory && directory.clubs) || []).find(c => c.slug === slug);
  const coming = listed && listed.page === 'placeholder' ? ' · Team page coming' : '';
  return `<article class="item-card ${kind} rel-${rel}">
    <div class="item-meta">
      <span class="item-type ${kind}">${kind === 'news' ? 'NEWS' : 'RUMOR'}</span>
      ${kind === 'rumor' ? `<span class="rel-badge rel-${rel}">${reliabilityLabel(rel)}</span>` : ''}
      ${r.status === 'denied' ? '<span class="denied-flag">Denied</span>' : ''}
      ${r.stage ? `<span class="status-pill">${escapeHtml(r.stage)}</span>` : ''}
    </div>
    <div class="item-headline">${escapeHtml(r.detail || r.player || 'Report')}</div>
    <div class="item-meta">${crestHtml(r.club_name, 24, slug)} <a href="/clubs/${escapeHtml(slug)}">${escapeHtml(r.club_name || '')}${coming}</a> · ${escapeHtml(r.player || '')}</div>
    <div class="item-meta">${sourceLink(r.source)} · ${escapeHtml(String(r.created_at || '').slice(0, 10))}</div>
  </article>`;
}

async function bindSearch() {
  const input = document.getElementById('siteSearch');
  const box = document.getElementById('searchResults');
  if (!input || !box) return;
  const directory = await loadDirectory();
  let rumours = [];
  let rumoursLoaded = false;
  input.addEventListener('input', async () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) { box.classList.remove('open'); box.innerHTML = ''; return; }
    if (!rumoursLoaded) {
      const raw = await sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc') || [];
      rumours = filterCurrentRumours(raw, directory);
      rumoursLoaded = true;
    }
    const clubs = inScopeClubs(directory).filter(c => c.name.toLowerCase().includes(q)).slice(0, 6);
    const players = [];
    rumours.forEach(r => {
      if (r.player && r.player.toLowerCase().includes(q) && !players.find(p => p.player === r.player)) players.push(r);
    });
    const rumorHits = rumours.filter(r => `${r.player || ''} ${r.detail || ''} ${r.club_name || ''}`.toLowerCase().includes(q)).slice(0, 6);
    const html = [
      ...clubs.map(c => `<a href="/clubs/${escapeHtml(c.slug)}">${escapeHtml(c.name)}<span class="kind">${c.page === 'placeholder' ? 'Team page coming' : 'Club'}</span></a>`),
      ...players.slice(0, 6).map(r => `<a href="/news-rumors?q=${encodeURIComponent(r.player)}">${escapeHtml(r.player)}<span class="kind">Player</span></a>`),
      ...rumorHits.map(r => `<a href="/news-rumors?q=${encodeURIComponent(r.player || q)}">${escapeHtml(r.detail || r.player)}<span class="kind">${itemKind(r) === 'news' ? 'News' : 'Rumor'}</span></a>`)
    ].join('') || '<div class="search-empty">No matches.</div>';
    box.innerHTML = html;
    box.classList.add('open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.site-search')) box.classList.remove('open');
  });
}

function savedClubs() {
  try { return JSON.parse(localStorage.getItem('pitch-and-purse-saved-clubs') || '[]'); } catch (err) { return []; }
}
function toggleSavedClub(slug) {
  const list = savedClubs();
  const next = list.includes(slug) ? list.filter(s => s !== slug) : list.concat(slug);
  try { localStorage.setItem('pitch-and-purse-saved-clubs', JSON.stringify(next)); } catch (err) {}
  return next;
}

const TZ_STORAGE = 'pitch-and-purse-time-zone';
function detectZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone || null;
  } catch (err) { return null; }
}
function visitorZone() {
  try {
    const saved = localStorage.getItem(TZ_STORAGE);
    if (saved) return saved;
  } catch (err) {}
  return detectZone() || 'UTC';
}
function formatKickoff(utc, zone) {
  const d = new Date(utc);
  const locale = (typeof navigator !== 'undefined' && navigator.language) || 'en-GB';
  const z = zone || visitorZone();
  const day = new Intl.DateTimeFormat(locale, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat(locale, { timeZone: z, hour: 'numeric', minute: '2-digit' }).format(d);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return { day, time, date: parts, zone: z };
}

function leagueNameFromId(id) {
  return ({ 39: 'Premier League', 140: 'La Liga', 135: 'Serie A', 78: 'Bundesliga', 61: 'Ligue 1', 94: 'Primeira Liga', 2: 'Champions League', 3: 'Europa League', 848: 'Conference League' })[id] || 'Competition';
}

const WINDOW_DATES = [
  {
    league: 'Premier League',
    slug: 'premier-league',
    open: '2027-01-01T00:00:00Z',
    close: '2027-02-01T23:00:00Z',
    closeLabel: '1 February 2027, 23:00 GMT',
    verified: true,
    source: 'https://www.premierleague.com/en/news/4508636/january-2027-transfer-window-all-you-need-to-know',
    sourceLabel: 'Premier League, 28 Dec 2026'
  },
  {
    league: 'Ligue 1',
    slug: 'ligue-1',
    open: '2027-01-01T00:00:00+01:00',
    close: '2027-02-01T19:59:00+01:00',
    closeLabel: '1 February 2027, 19:59 CET',
    verified: true,
    source: 'https://www.lfp.fr/article/les-dates-du-mercato-2026-2027',
    sourceLabel: 'LFP, 21 May 2026'
  },
  {
    league: 'La Liga',
    slug: 'la-liga',
    open: '2027-01-02T00:00:00+01:00',
    close: '2027-02-01T23:59:00+01:00',
    closeLabel: '1 February 2027; closing hour not stated on the LaLiga page',
    verified: false,
    source: 'https://www.laliga.com/en-GB/transfers/laliga-easports',
    sourceLabel: 'LaLiga transfers page'
  },
  {
    league: 'Serie A',
    slug: 'serie-a',
    open: '2026-12-28T00:00:00+01:00',
    close: '2027-02-01T20:00:00+01:00',
    closeLabel: '1 February 2027, 20:00 CET',
    verified: true,
    source: 'https://files.figc.it/version/c:ZDgzMWRlMGUtNGQ0Ny00:YjYzYTliZDYtMTU3My00/24%20-%20Modifica%20termini%20tesseramento%20Comunicati%20Ufficiali%20235-A%20e%20236-A%20del%2027%20maggio%202026.pdf',
    sourceLabel: 'FIGC Comunicato Ufficiale n. 24, 29 Oct 2026'
  },
  {
    league: 'Bundesliga',
    slug: 'bundesliga',
    open: '2027-01-01T00:00:00+01:00',
    close: '2027-02-02T20:00:00+01:00',
    closeLabel: 'Bundesliga transfer centre: until 2 February 2027, 20:00 CET. Other reports say 1 February. Treated as not fully settled.',
    verified: false,
    source: 'https://www.bundesliga.com/en/bundesliga/news/official-bundesliga-transfer-centre-january-2027-40434',
    sourceLabel: 'Bundesliga official transfer centre, 30 Dec 2026'
  }
];

function windowCountdown(leagueSlug) {
  const row = WINDOW_DATES.find(w => w.slug === leagueSlug) || WINDOW_DATES.find(w => leagueSlug && leagueSlug.includes(w.slug));
  if (!row) return 'No published winter-window deadline is stored for this league.';
  const now = Date.now();
  const open = Date.parse(row.open);
  const close = Date.parse(row.close);
  if (now < open) {
    const days = Math.ceil((open - now) / 86400000);
    return `${days} day${days === 1 ? '' : 's'} until the ${row.league} window opens.`;
  }
  if (now < close) {
    const days = Math.ceil((close - now) / 86400000);
    return `${days} day${days === 1 ? '' : 's'} until the ${row.league} window closes (${row.closeLabel}).`;
  }
  return `The ${row.league} winter window deadline has passed.`;
}
