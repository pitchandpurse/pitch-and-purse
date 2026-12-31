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

function rumourBadge(r) {
  const tier = r.rq_tier || r.rqTier;
  const score = r.rq_score ?? r.rqScore;
  const stage = r.stage;
  if (tier) {
    return `<div class="rq-badge"><span class="rq-tier">${escapeHtml(tier)}${score != null && score !== '' ? ' · ' + escapeHtml(score) : ''}</span><span class="rq-meta">${escapeHtml(stage || 'Stage not stored')}</span></div>`;
  }
  if (r.status === 'confirmed' || r.status === 'denied') {
    return `<div class="rq-badge"><span class="rq-tier">${r.status === 'confirmed' ? 'Confirmed' : 'Denied'}</span><span class="rq-meta">${escapeHtml(stage || 'Stage not stored')}</span></div>`;
  }
  const heat = r.heat ?? r.heat_override;
  const label = heat === 3 ? 'Heat fallback · Hot' : heat === 2 ? 'Heat fallback · Warm' : heat === 1 ? 'Heat fallback · Cool' : 'Reliability not stored';
  return `<div class="rq-badge"><span class="rq-tier">${label}</span><span class="rq-meta">${escapeHtml(stage || 'Stage not stored')}</span></div>`;
}

function sourceLink(source) {
  const text = String(source || 'Source not stored');
  if (/^https?:\/\//i.test(text)) {
    return `<a href="${escapeHtml(text)}" target="_blank" rel="noreferrer">${escapeHtml(text)}</a>`;
  }
  return escapeHtml(text);
}

function mountNav(current) {
  const host = document.getElementById('siteNav');
  if (!host) return;
  const items = [
    ['rumours', 'Rumours', '/#rumours'],
    ['january', 'January Window', '/january-window'],
    ['clubs', 'Clubs', '/clubs'],
    ['finance', 'Finance', '/#finance'],
    ['rules', 'Rules', '/rules']
  ];
  host.innerHTML = items.map(([id, label, href]) =>
    `<a href="${href}"${current === id ? ' aria-current="page"' : ''}>${label}</a>`
  ).join('');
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
