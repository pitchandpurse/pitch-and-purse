async function clubFinance(slug) {
  const club = await fetch('/data/clubs/' + slug + '.json').then(r => r.ok ? r.json() : null).catch(() => null);
  return club;
}

function tile(label, value, detail) {
  return `<div class="tile"><div class="label">${escapeHtml(label)}</div><div class="value" style="font-size:22px">${escapeHtml(value)}</div><div class="detail">${escapeHtml(detail || '')}</div></div>`;
}

async function bootCompare() {
  await loadCrestConfig();
  const directory = await loadDirectory();
  mountHeader('compare');
  mountBreadcrumbs([{ label: 'Home', href: '/' }, { label: 'Compare' }]);
  const clubs = inScopeClubs(directory).filter(c => c.page === 'full').sort((a, b) => a.name.localeCompare(b.name));
  const opts = clubs.map(c => `<option value="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</option>`).join('');
  document.getElementById('cmpA').innerHTML = opts;
  document.getElementById('cmpB').innerHTML = opts;
  document.getElementById('cmpC').innerHTML = '<option value="">None</option>' + opts;
  if (clubs[0]) document.getElementById('cmpA').value = clubs.find(c => c.slug === 'arsenal')?.slug || clubs[0].slug;
  if (clubs[1]) document.getElementById('cmpB').value = clubs.find(c => c.slug === 'paris-saint-germain')?.slug || clubs[1].slug;
  const rumours = filterCurrentRumours(await sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc') || [], directory);

  async function render() {
    const slugs = ['cmpA', 'cmpB', 'cmpC'].map(id => document.getElementById(id).value).filter(Boolean);
    const cards = await Promise.all(slugs.map(async slug => {
      const listed = clubs.find(c => c.slug === slug);
      const data = await clubFinance(slug);
      const a = data && data.accounts;
      const scr = data && data.scr;
      const related = rumours.filter(r => clubSlugFromName(r.club_name, directory) === slug).slice(0, 3);
      return `<article class="module">
        <div class="club-header">${crestHtml(listed.name, 40, slug)}<h2>${escapeHtml(listed.name)}</h2></div>
        ${tile('Wage bill', a && a.staffCostsDisplayM != null ? ((a.currency === 'EUR' ? '€' : '£') + a.staffCostsDisplayM + 'm') : 'not available', a && a.entityLabel || '')}
        ${tile('Revenue', a && a.revenueDisplayM != null ? ((a.currency === 'EUR' ? '€' : '£') + a.revenueDisplayM + 'm') : 'not available', a && a.period || '')}
        ${tile('SCR estimate', scr && scr.pct != null ? scr.pct + '%' : 'not available', scr && scr.label || 'No third-party estimate stored')}
        <div class="label" style="margin-top:10px">Recent news and rumors</div>
        ${related.length ? related.map(r => `<p class="caption">${escapeHtml(r.player)} · ${itemKind(r) === 'news' ? 'NEWS' : 'RUMOR'}</p>`).join('') : '<p class="empty">No current rumors yet</p>'}
        <p><a href="/clubs/${escapeHtml(slug)}">Open club page</a></p>
      </article>`;
    }));
    document.getElementById('compareGrid').innerHTML = cards.join('');
  }
  ['cmpA', 'cmpB', 'cmpC'].forEach(id => document.getElementById(id).addEventListener('change', render));
  render();
}

bootCompare().catch(() => {
  document.getElementById('compareGrid').innerHTML = '<p class="empty">Compare could not be loaded.</p>';
});
