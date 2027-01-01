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
    let label = text;
    try {
      const host = new URL(text).hostname.replace(/^www\./, '');
      label = host === 'x.com' || host === 'twitter.com' ? 'Source on X' : host;
    } catch (err) {}
    return `<a href="${escapeHtml(text)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
  }
  return escapeHtml(text);
}

function sourceLinks(row) {
  const urls = [];
  const add = (value) => {
    const text = String(value || '').trim();
    if (text && !urls.includes(text)) urls.push(text);
  };
  if (Array.isArray(row && row.source_urls)) row.source_urls.forEach(add);
  if (Array.isArray(row && row.sources) && row.sources.every(s => typeof s === 'string')) row.sources.forEach(add);
  add(row && row.source);
  if (!urls.length) return sourceLink('');
  return urls.map(sourceLink).join(' · ');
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

function rumourClubNames(r) {
  const names = [];
  const add = (value) => {
    String(value || '').split('/').map(part => part.trim()).filter(Boolean).forEach(part => {
      if (!names.includes(part)) names.push(part);
    });
  };
  add(r && r.club_name);
  ((r && r.clubs) || []).forEach(add);
  add(r && r.from_club);
  add(r && r.to_club);
  return names;
}

function rumourTouchesClub(r, clubName, directory) {
  if (!r || !clubName) return false;
  const wanted = slugify(clubName);
  const wantedMapped = (directory && directory.aliases && directory.aliases[wanted]) || wanted;
  return rumourClubNames(r).some(name => {
    if (name === clubName) return true;
    const raw = slugify(name);
    const mapped = (directory && directory.aliases && directory.aliases[raw]) || raw;
    return raw === wanted || mapped === wantedMapped;
  });
}

function isCurrentRumour(r, directory, now = Date.now()) {
  if (!isCurrentItem(r, now)) return false;
  const names = rumourClubNames(r);
  if (!names.length) return true;
  return names.some(name => isInScopeClub(name, directory));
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
  if (r && r.feed_source === 'file') return r.item_type === 'news' ? 'news' : 'rumor';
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

function parseRq(value) {
  const match = String(value || '').toUpperCase().match(/T\s*([1-4])\s*\/\s*(\d{1,2})/);
  if (!match) return null;
  return { tier: 'T' + match[1], score: Number(match[2]), label: 'T' + match[1] + '/' + match[2] };
}

function itemScore(r) {
  if (!r) return null;
  const parsed = parseRq(r.rq || r.rq_label);
  const raw = r.score ?? r.rq_score ?? r.rqScore ?? (parsed && parsed.score);
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function reliabilityOf(r) {
  const parsed = parseRq(r && (r.rq || r.rq_label));
  const score = itemScore(r);
  if (score != null) {
    if (score >= 8) return 'high';
    if (score >= 5) return 'medium';
    return 'low';
  }
  const tier = String((r && (r.rq_tier || r.rqTier || (parsed && parsed.tier))) || '').toUpperCase();
  if (tier === 'T1') return 'high';
  if (tier === 'T2') return 'medium';
  if (tier === 'T3' || tier === 'T4') return 'low';
  return 'pending';
}

function reliabilityTierLabel(r) {
  const parsed = parseRq(r && (r.rq || r.rq_label));
  if (parsed) return parsed.label;
  if (r && r.rq_tier && r.rq_score != null && r.rq_score !== '') return `${r.rq_tier}/${r.rq_score}`;
  const score = r && r.score;
  if (score != null && score !== '') return String(score);
  return '';
}

function disputedFlag(r) {
  return r && r.disputed ? '<span class="disputed-flag">Disputed</span>' : '';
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
  const tier = reliabilityTierLabel(r);
  return `<div class="rq-badge">
    <span class="item-type ${kind}">${kind === 'news' ? 'NEWS' : 'RUMOR'}</span>
    ${kind === 'rumor' ? `<span class="rel-badge rel-${rel}">${reliabilityLabel(rel)}${tier ? ' · ' + escapeHtml(tier) : ''}</span>` : `<span class="pill ${r && r.status === 'confirmed' ? 'news' : ''}">${r && r.status === 'confirmed' ? 'Official' : 'Reported'}</span>`}
    ${disputedFlag(r)}
    ${denied ? '<span class="denied-flag">Denied</span>' : ''}
    ${stage ? `<span class="rq-meta">${escapeHtml(stage)}</span>` : ''}
  </div>`;
}

function itemClubChip(name, directory, size) {
  if (!name) return '';
  const slug = clubSlugFromName(name, directory);
  return `<span class="home-club">${crestHtml(name, size || 18, slug)}<span>${escapeHtml(name)}</span></span>`;
}

function itemIdentityHtml(r, directory) {
  const player = String((r && r.player) || '').trim();
  const from = String((r && r.from_club) || '').trim();
  const to = String((r && r.to_club) || '').trim();
  let clubs = '';
  if (from && to && slugify(from) !== slugify(to)) {
    clubs = `${itemClubChip(from, directory)}<span class="home-club-arrow">→</span>${itemClubChip(to, directory)}`;
  } else {
    const names = [];
    const add = (name) => {
      const text = String(name || '').trim();
      if (text && !names.includes(text)) names.push(text);
    };
    add(from);
    ((r && r.clubs) || []).forEach(add);
    add(r && r.club_name);
    add(to);
    clubs = names.slice(0, 3).map(name => itemClubChip(name, directory)).join('<span class="home-club-sep">·</span>');
    const detail = String((r && (r.detail || r.summary)) || '');
    if (from && !to && /exit/i.test(detail)) {
      clubs += `${clubs ? '<span class="home-club-sep">·</span>' : ''}<span>exit sought</span>`;
    }
  }
  if (!player && !clubs) return '';
  return `<span class="home-identity">${player ? `<strong>${escapeHtml(player)}</strong>` : ''}${player && clubs ? '<span class="home-club-sep">·</span>' : ''}${clubs}</span>`;
}

function itemCard(r, directory) {
  const kind = itemKind(r);
  const rel = kind === 'rumor' ? reliabilityOf(r) : 'pending';
  const slug = clubSlugFromName(r.club_name, directory);
  const listed = ((directory && directory.clubs) || []).find(c => c.slug === slug);
  const coming = listed && listed.page === 'placeholder' ? ' · Team page coming' : '';
  const tier = reliabilityTierLabel(r);
  const identity = itemIdentityHtml(r, directory);
  const clubBit = r.club_name
    ? `${crestHtml(r.club_name, 24, slug)} <a href="/clubs/${escapeHtml(slug)}">${escapeHtml(r.club_name)}${coming}</a>`
    : '';
  return `<article class="item-card ${kind} rel-${rel}">
    <div class="item-meta">
      <span class="item-type ${kind}">${kind === 'news' ? 'NEWS' : 'RUMOR'}</span>
      ${kind === 'rumor' ? `<span class="rel-badge rel-${rel}">${reliabilityLabel(rel)}${tier ? ' · ' + escapeHtml(tier) : ''}</span>` : ''}
      ${disputedFlag(r)}
      ${r.status === 'denied' ? '<span class="denied-flag">Denied</span>' : ''}
      ${r.stage ? `<span class="status-pill">${escapeHtml(r.stage)}</span>` : ''}
    </div>
    <div class="item-headline">${escapeHtml(r.detail || r.player || 'Report')}</div>
    <div class="item-meta">${identity || `${clubBit}${clubBit ? ' · ' : ''}${escapeHtml(r.player || '')}`}</div>
    <div class="item-meta">${sourceLinks(r)} · ${escapeHtml(String(r.created_at || '').slice(0, 10))}</div>
  </article>`;
}

let newsFeedCache = null;

function fileItemDate(item, fallback) {
  const fromId = String((item && item.id) || '').match(/^(20\d{2}-\d{2}-\d{2})/);
  if (fromId) return fromId[1];
  if (item && item.date) return String(item.date).slice(0, 10);
  return fallback || '';
}

function fileItemKind(item) {
  const type = String((item && item.type) || '').toLowerCase();
  const label = String((item && item.label) || '').toUpperCase();
  if (type === 'news' || type === 'official' || label === 'NEWS') return 'news';
  return 'rumor';
}

function primaryClubName(item, directory) {
  const names = rumourClubNames(item);
  const inScope = names.find(name => {
    const hit = directoryClubByName(name, directory);
    return hit && hit.inScope !== false && !(directory.outOfScope || []).some(c => c.slug === hit.slug);
  });
  return inScope || names[0] || item.club_name || '';
}

function normalizeFileItem(item, batchDate, directory) {
  const date = fileItemDate(item, batchDate);
  const kind = fileItemKind(item);
  const parsed = parseRq(item.rq);
  const clubs = rumourClubNames(item);
  const clubName = primaryClubName({ ...item, clubs }, directory);
  const sources = Array.isArray(item.sources) ? item.sources.filter(Boolean) : [];
  const score = item.score ?? item.rq_score ?? (parsed && parsed.score) ?? null;
  return {
    id: item.id,
    feed_source: 'file',
    item_type: kind,
    status: kind === 'news' ? 'confirmed' : 'reported',
    player: item.player || '',
    club_name: clubName,
    clubs,
    from_club: item.from_club || null,
    to_club: item.to_club || null,
    leagues: item.leagues || [],
    detail: item.summary || item.detail || '',
    source: sources[0] || '',
    source_urls: sources,
    created_at: date ? `${date}T12:00:00Z` : '',
    updated_at: date ? `${date}T12:00:00Z` : '',
    score: score,
    rq: parsed ? parsed.label : (item.rq || ''),
    rq_tier: parsed ? parsed.tier : (item.rq_tier || null),
    rq_score: score,
    disputed: !!item.disputed,
    reported: item.reported || null,
    direction: item.to_club && clubName && slugify(item.to_club) === slugify(clubName) ? 'in' : 'out'
  };
}

function playerNameTokens(name) {
  return slugify(name).split('-').filter(Boolean);
}

function samePlayerName(a, b) {
  const left = slugify(a);
  const right = slugify(b);
  if (!left || !right) return false;
  if (left === right) return true;
  const ta = playerNameTokens(a);
  const tb = playerNameTokens(b);
  const [shorter, longer] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  return shorter.length === 1 && shorter[0].length >= 5 && longer.includes(shorter[0]);
}

function rumourStamp(row) {
  return Date.parse((row && (row.updated_at || row.created_at)) || '') || 0;
}

function mergeRumourPair(primary, extra, directory) {
  const sources = [];
  const addSource = (value) => {
    const text = String(value || '').trim();
    if (text && !sources.includes(text)) sources.push(text);
  };
  [primary, extra].forEach(row => {
    (row.source_urls || []).forEach(addSource);
    if (Array.isArray(row.sources)) row.sources.forEach(addSource);
    addSource(row.source);
  });
  const clubs = [];
  [...rumourClubNames(primary), ...rumourClubNames(extra)].forEach(name => {
    if (name && !clubs.includes(name)) clubs.push(name);
  });
  const leagues = [];
  [...(primary.leagues || []), ...(extra.leagues || [])].forEach(name => {
    if (name && !leagues.includes(name)) leagues.push(name);
  });
  const details = [];
  [primary.detail, extra.detail, primary.summary, extra.summary].forEach(text => {
    const value = String(text || '').trim();
    if (value && !details.includes(value)) details.push(value);
  });
  const score = primary.score ?? extra.score ?? primary.rq_score ?? extra.rq_score ?? null;
  const kind = primary.item_type === 'news' || extra.item_type === 'news' ? 'news' : (primary.item_type || extra.item_type || 'rumor');
  const merged = {
    ...primary,
    player: String(primary.player || '').length >= String(extra.player || '').length ? primary.player : extra.player,
    clubs,
    leagues,
    from_club: primary.from_club || extra.from_club || null,
    to_club: primary.to_club || extra.to_club || null,
    detail: details.join(' '),
    source: sources[0] || '',
    source_urls: sources,
    score,
    rq_score: score ?? primary.rq_score ?? extra.rq_score ?? null,
    rq: primary.rq || extra.rq || '',
    rq_tier: primary.rq_tier || extra.rq_tier || null,
    disputed: !!(primary.disputed || extra.disputed),
    item_type: kind,
    status: kind === 'news' ? 'confirmed' : (primary.status || extra.status || 'reported'),
    created_at: rumourStamp(primary) >= rumourStamp(extra) ? primary.created_at : extra.created_at,
    updated_at: rumourStamp(primary) >= rumourStamp(extra) ? (primary.updated_at || primary.created_at) : (extra.updated_at || extra.created_at)
  };
  merged.club_name = primaryClubName(merged, directory) || primary.club_name || extra.club_name || '';
  merged.direction = merged.to_club && merged.club_name && slugify(merged.to_club) === slugify(merged.club_name) ? 'in' : 'out';
  return merged;
}

function dedupeRumoursByPlayer(rows, directory) {
  const groups = [];
  (Array.isArray(rows) ? rows : []).forEach(row => {
    const group = groups.find(entries => samePlayerName(entries[0].player, row.player));
    if (group) group.push(row);
    else groups.push([row]);
  });
  return groups.map(group => {
    group.sort((a, b) => rumourStamp(b) - rumourStamp(a) || String(b.id || '').localeCompare(String(a.id || '')));
    const newest = rumourStamp(group[0]);
    const current = group.filter(row => rumourStamp(row) === newest);
    current.sort((a, b) => Number(b.score != null) - Number(a.score != null) || String(a.id || '').localeCompare(String(b.id || '')));
    return current.slice(1).reduce((merged, row) => mergeRumourPair(merged, row, directory), current[0]);
  });
}

function rumourDedupeKey(row) {
  if (row && row.id != null && row.id !== '') return 'id:' + String(row.id);
  return ['row', row && row.player, row && row.club_name, row && row.created_at, row && row.detail].join('|');
}

async function loadFileNewsRumors(directory) {
  try {
    const manifestRes = await fetch('/data/news-rumors/current.json');
    if (!manifestRes.ok) return [];
    const manifest = await manifestRes.json();
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    const batches = await Promise.all(files.map(async entry => {
      const file = typeof entry === 'string' ? entry : entry.file;
      const fallback = (typeof entry === 'object' && entry.date) || '';
      const res = await fetch(file);
      if (!res.ok) return [];
      const payload = await res.json();
      const date = payload.approved_on || payload.date || fallback;
      return (payload.items || []).map(item => normalizeFileItem(item, date, directory));
    }));
    return batches.flat();
  } catch (err) {
    return [];
  }
}

async function loadSupabaseRumours() {
  const [active, confirmed] = await Promise.all([
    sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc'),
    sbFetchSoft('rumours', 'select=*&status=eq.confirmed&order=created_at.desc')
  ]);
  return {
    failed: !active && !confirmed,
    rows: [...(active || []), ...(confirmed || [])]
  };
}

async function loadMergedNewsRumors(directory) {
  if (newsFeedCache) return newsFeedCache;
  const dir = directory || await loadDirectory();
  const [fileRows, supabase] = await Promise.all([
    loadFileNewsRumors(dir),
    loadSupabaseRumours()
  ]);
  const seen = new Set();
  const merged = [];
  [...fileRows, ...supabase.rows].forEach(row => {
    const key = rumourDedupeKey(row);
    const loose = [row.player, row.club_name, String(row.created_at || '').slice(0, 10), row.detail || row.summary].join('|').toLowerCase();
    if (seen.has(key) || seen.has(loose)) return;
    seen.add(key);
    seen.add(loose);
    merged.push(row);
  });
  const rows = dedupeRumoursByPlayer(filterCurrentRumours(merged, dir), dir).sort((a, b) =>
    (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)
  );
  newsFeedCache = { failed: supabase.failed && !fileRows.length, rows, fileCount: fileRows.length };
  return newsFeedCache;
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
      const feed = await loadMergedNewsRumors(directory);
      rumours = feed.rows || [];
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
  return detectZone() || 'Europe/London';
}
function parseKickoffMs(utc) {
  if (!utc) return NaN;
  if (utc instanceof Date) return utc.getTime();
  const raw = String(utc).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return Date.parse(raw + 'T12:00:00Z');
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : NaN;
}
function formatKickoff(utc, zone) {
  const ms = parseKickoffMs(utc);
  const z = zone || visitorZone();
  if (!Number.isFinite(ms)) return { day: 'Date TBC', time: '', date: '', zone: z, ms: NaN };
  const d = new Date(ms);
  const locale = (typeof navigator !== 'undefined' && navigator.language) || 'en-GB';
  const day = new Intl.DateTimeFormat(locale, { timeZone: z, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
  const time = new Intl.DateTimeFormat(locale, { timeZone: z, hour: 'numeric', minute: '2-digit' }).format(d);
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: z, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  return { day, time, date: parts, zone: z, ms };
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
