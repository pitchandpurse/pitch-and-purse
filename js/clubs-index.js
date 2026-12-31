let clubs = [];
let filter = 'all';

function europeKey(europe) {
  if (europe === 'unknown') return 'unknown';
  if (!europe) return 'none';
  if (europe.includes('Champions')) return 'ucl';
  if (europe.includes('Europa')) return 'uel';
  if (europe.includes('Conference')) return 'uecl';
  return 'unknown';
}

function europeLabel(europe) {
  if (europe === 'unknown') return 'European status unknown';
  if (!europe) return 'No European competition';
  return europe;
}

function resolveEurope(slug, directory, listed) {
  if (listed && Object.prototype.hasOwnProperty.call(listed, 'europe')) return listed.europe;
  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  if (directory.europeBySlug && (directory.europeBySlug[canonical] || directory.europeBySlug[slug])) {
    return directory.europeBySlug[canonical] || directory.europeBySlug[slug];
  }
  return 'unknown';
}

function render() {
  const host = document.getElementById('clubIndex');
  const shown = clubs.filter(c => filter === 'all' || europeKey(c.europe) === filter);
  if (!shown.length) {
    host.innerHTML = '<p class="empty">No clubs match this filter.</p>';
    return;
  }
  const groups = {};
  shown.forEach(c => {
    const league = c.league || 'League not stored';
    if (!groups[league]) groups[league] = [];
    groups[league].push(c);
  });
  host.innerHTML = Object.keys(groups).sort().map(league => `
    <section class="league-block">
      <h2>${escapeHtml(league)}</h2>
      <div class="club-index">
        ${groups[league].sort((a, b) => a.name.localeCompare(b.name)).map(c => `
          <a href="/clubs/${escapeHtml(c.slug)}">
            ${escapeHtml(c.name)}
            <span class="meta">${escapeHtml(europeLabel(c.europe))} · ${c.page === 'full' ? 'Full page' : 'Team page coming'}</span>
          </a>`).join('')}
      </div>
    </section>`).join('');
}

async function boot() {
  const directory = await fetch('/data/club-directory.json').then(r => r.json());
  const [compliance, clubRows] = await Promise.all([
    sbFetchSoft('compliance_data', 'season=eq.2025%2F26&select=club_name,league'),
    sbFetchSoft('clubs', 'select=name,league,country')
  ]);
  const bySlug = new Map();
  (directory.clubs || []).forEach(c => bySlug.set(c.slug, {
    slug: c.slug,
    name: c.name,
    league: c.league,
    europe: Object.prototype.hasOwnProperty.call(c, 'europe') ? c.europe : 'unknown',
    page: c.page
  }));
  (compliance || []).forEach(row => {
    const slug = slugify(row.club_name);
    const canonical = (directory.aliases && directory.aliases[slug]) || slug;
    if (bySlug.has(canonical)) return;
    const europe = resolveEurope(canonical, directory, null);
    bySlug.set(canonical, {
      slug: canonical,
      name: row.club_name,
      league: String(row.league || 'League not stored').replace(/-/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase()),
      europe,
      page: europe && europe !== 'unknown' ? 'full' : 'placeholder'
    });
  });
  (clubRows || []).forEach(row => {
    const slug = slugify(row.name);
    const canonical = (directory.aliases && directory.aliases[slug]) || slug;
    if (bySlug.has(canonical)) return;
    const europe = resolveEurope(canonical, directory, null);
    bySlug.set(canonical, {
      slug: canonical,
      name: row.name,
      league: row.league || 'League not stored',
      europe,
      page: europe && europe !== 'unknown' ? 'full' : 'placeholder'
    });
  });
  clubs = [...bySlug.values()];
  if (!compliance && !clubRows && !(directory.clubs || []).length) {
    document.getElementById('clubIndex').innerHTML = '<p class="empty">Club list could not be loaded.</p>';
    return;
  }
  render();
}

document.getElementById('europeFilter').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn) return;
  filter = btn.dataset.filter;
  document.querySelectorAll('#europeFilter button').forEach(b => b.classList.toggle('active', b === btn));
  render();
});

boot().catch(() => {
  document.getElementById('clubIndex').innerHTML = '<p class="empty">Club list could not be loaded.</p>';
});
