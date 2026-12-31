async function loadAllRumours() {
  const [active, confirmed] = await Promise.all([
    sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc'),
    sbFetchSoft('rumours', 'select=*&status=eq.confirmed&order=created_at.desc')
  ]);
  if (!active && !confirmed) return { failed: true, rows: [] };
  const seen = new Set();
  const rows = [...(active || []), ...(confirmed || [])].filter(r => {
    const id = r.id ?? `${r.club_name}-${r.player}-${r.created_at}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const directory = await loadDirectory();
  return { failed: false, rows: filterCurrentRumours(rows, directory) };
}

function rumourFilters() {
  return {
    kind: document.getElementById('kindFilter')?.value || 'All',
    league: document.getElementById('leagueFilter')?.value || 'All',
    club: document.getElementById('clubFilter')?.value || 'All',
    rel: document.getElementById('relFilter')?.value || 'All',
    q: (document.getElementById('itemSearch')?.value || new URLSearchParams(location.search).get('q') || '').toLowerCase()
  };
}

function renderNewsRumors(rows, directory) {
  const f = rumourFilters();
  const filtered = rows.filter(r => {
    const kind = itemKind(r);
    const rel = reliabilityOf(r);
    if (f.kind === 'News' && kind !== 'news') return false;
    if (f.kind === 'Rumors' && kind !== 'rumor') return false;
    if (f.club !== 'All' && r.club_name !== f.club) return false;
    if (f.rel !== 'All' && rel !== f.rel) return false;
    if (f.q && !`${r.player || ''} ${r.detail || ''} ${r.club_name || ''}`.toLowerCase().includes(f.q)) return false;
    return true;
  });
  const news = filtered.filter(r => itemKind(r) === 'news');
  const rumors = filtered.filter(r => itemKind(r) === 'rumor');
  const host = document.getElementById('newsRumors');
  host.innerHTML = `
    ${f.kind !== 'Rumors' ? `<section class="news-block"><h2>News</h2><p class="caption">Completed deals, official renewals and signings, injuries · ${news.length}</p><div class="card-grid">${news.map(r => itemCard(r, directory)).join('') || '<p class="empty">No current news yet</p>'}</div></section>` : ''}
    ${f.kind !== 'News' ? `<section class="rumors-block"><h2>Rumors</h2><p class="caption">Anything not yet completed, including agreed deals, medicals and unannounced renewals · ${rumors.length}. Medium and unscored rumors are shown by default.</p><div class="card-grid">${rumors.map(r => itemCard(r, directory)).join('') || '<p class="empty">No current rumors yet</p>'}</div></section>` : ''}
  `;
}

async function bootNewsRumors() {
  await loadCrestConfig();
  const directory = await loadDirectory();
  mountHeader('news');
  mountBreadcrumbs([{ label: 'Home', href: '/' }, { label: 'News & Rumors' }]);
  const { failed, rows } = await loadAllRumours();
  const host = document.getElementById('newsRumors');
  if (failed) {
    host.innerHTML = '<p class="empty">News and rumors could not be loaded.</p>';
    return;
  }
  const clubs = Array.from(new Set(rows.map(r => r.club_name).filter(Boolean))).sort();
  const clubSelect = document.getElementById('clubFilter');
  clubSelect.innerHTML = '<option value="All">All clubs</option>' + clubs.map(c => `<option>${escapeHtml(c)}</option>`).join('');
  const q = new URLSearchParams(location.search).get('q');
  if (q) document.getElementById('itemSearch').value = q;
  ['kindFilter', 'leagueFilter', 'clubFilter', 'relFilter', 'itemSearch'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => renderNewsRumors(rows, directory));
    document.getElementById(id).addEventListener('change', () => renderNewsRumors(rows, directory));
  });
  renderNewsRumors(rows, directory);
}

bootNewsRumors().catch(() => {
  document.getElementById('newsRumors').innerHTML = '<p class="empty">News and rumors could not be loaded.</p>';
});
