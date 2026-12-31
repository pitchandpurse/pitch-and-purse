let clubs = [];
let filter = 'all';

function europeKey(europe) {
  if (europe === 'unknown') return 'unknown';
  if (!europe) return 'none';
  if (String(europe).includes('Champions')) return 'ucl';
  if (String(europe).includes('Europa')) return 'uel';
  if (String(europe).includes('Conference')) return 'uecl';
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

function leagueLabel(league) {
  return String(league || 'League not listed').replace(/-/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
}

function render() {
  const host = document.getElementById('clubIndex');
  const shown = clubs.filter(c => filter === 'all' || europeKey(c.europe) === filter);
  const count = document.getElementById('clubCount');
  if (count) count.textContent = String(shown.length);
  if (!shown.length) {
    host.innerHTML = '<p class="empty">No clubs match this filter.</p>';
    return;
  }
  const groups = {};
  shown.forEach(c => {
    const league = c.league || 'League not listed';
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
            <span class="meta">${escapeHtml(europeLabel(c.europe))} · Full page</span>
          </a>`).join('')}
      </div>
    </section>`).join('');
}

async function boot() {
  const directory = await fetch('/data/club-directory.json').then(r => r.json()).catch(() => ({ clubs: [], aliases: {}, europeBySlug: {} }));
  const compliance = await sbFetchSoft('compliance_data', 'season=eq.2025%2F26&select=club_name,league');
  const fromDirectory = (directory.clubs || []).filter(c => c.page === 'full').map(c => ({
    slug: c.slug,
    name: c.name,
    league: c.league,
    europe: resolveEurope(c.slug, directory, c)
  }));
  if (!compliance) {
    clubs = fromDirectory;
    if (!clubs.length) {
      document.getElementById('clubIndex').innerHTML = '<p class="empty">The 2025/26 club list could not be loaded.</p>';
      return;
    }
    render();
    return;
  }
  clubs = compliance.map(row => {
    const slug = slugify(row.club_name);
    const canonical = (directory.aliases && directory.aliases[slug]) || slug;
    const listed = (directory.clubs || []).find(c => c.slug === canonical) || null;
    return {
      slug: canonical,
      name: row.club_name,
      league: leagueLabel(row.league),
      europe: resolveEurope(canonical, directory, listed)
    };
  });
  const seen = new Set(clubs.map(c => c.slug));
  fromDirectory.forEach(c => {
    if (!seen.has(c.slug)) clubs.push(c);
  });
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
