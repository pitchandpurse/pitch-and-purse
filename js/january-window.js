function leagueSlug(league) {
  return String(league || '').toLowerCase().replace(/[\s_]+/g, '-');
}

async function boot() {
  const host = document.getElementById('windowPage');
  const [compliance, active, confirmed] = await Promise.all([
    sbFetchSoft('compliance_data', 'season=eq.2025%2F26&select=club_name,league'),
    sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc'),
    sbFetchSoft('rumours', 'select=*&status=eq.confirmed&order=created_at.desc')
  ]);
  const rumours = [...(active || []), ...(confirmed || [])];
  const seen = new Set();
  const unique = rumours.filter(r => {
    const id = r.id ?? `${r.club_name}-${r.player}-${r.created_at}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  const confirmedRows = unique.filter(r => r.status === 'confirmed');
  const openRows = unique.filter(r => r.status !== 'confirmed' && r.status !== 'denied');

  const deadlines = WINDOW_DATES.map(w => `
    <section class="window-card">
      <h2>${escapeHtml(w.league)}</h2>
      <p>${escapeHtml(windowCountdown(w.slug))}</p>
      <p>Closes: ${escapeHtml(w.closeLabel)}${w.verified ? '' : ' · labelled unverified or unsettled'}.</p>
      <p>Source: <a href="${escapeHtml(w.source)}">${escapeHtml(w.sourceLabel)}</a></p>
    </section>`).join('');

  const confirmedHtml = confirmedRows.length
    ? confirmedRows.map(r => `<div class="rumour" style="display:grid;grid-template-columns:1fr auto;gap:10px;"><div><a href="/clubs/${slugify(r.club_name)}">${escapeHtml(r.club_name)}</a> · ${escapeHtml(r.player)} · ${r.direction === 'in' ? 'in' : 'out'}<div class="caption">${escapeHtml(r.detail || '')}</div><div class="caption">${sourceLink(r.source)} · ${escapeHtml(String(r.created_at || '').slice(0, 10))}</div></div>${rumourBadge(r)}</div>`).join('')
    : '<p class="empty">No confirmed deals are stored. Confirmed moves appear here only when a deal is marked confirmed.</p>';

  const clubs = {};
  (compliance || []).forEach(c => { clubs[c.club_name] = c.league; });
  const byClub = {};
  confirmedRows.forEach(r => {
    if (!byClub[r.club_name]) byClub[r.club_name] = { fees: [], missing: 0 };
    if (r.fee != null && r.fee !== '') byClub[r.club_name].fees.push(Number(r.fee));
    else byClub[r.club_name].missing += 1;
  });
  const netHtml = Object.keys(byClub).length
    ? Object.keys(byClub).sort().map(name => {
        const row = byClub[name];
        const spend = row.fees.length && !row.missing ? row.fees.reduce((a, b) => a + b, 0) : null;
        return `<div class="caption"><a href="/clubs/${slugify(name)}">${escapeHtml(name)}</a> · net spend ${spend == null ? 'not calculated, fee not reported' : '<span class="money">' + spend + '</span>'}</div>`;
      }).join('')
    : '<p class="empty">No club has a confirmed deal with a stored fee, so net spend is not calculated.</p>';

  const stages = {};
  openRows.forEach(r => {
    const stage = r.stage || 'Stage not stated';
    if (!stages[stage]) stages[stage] = [];
    stages[stage].push(r);
  });
  const stageHtml = Object.keys(stages).length
    ? Object.keys(stages).sort().map(stage => `<section class="window-card"><h2>${escapeHtml(stage)}</h2>${stages[stage].map(r => `<div class="rumour" style="display:grid;grid-template-columns:1fr auto;gap:10px;"><div><a href="/clubs/${slugify(r.club_name)}">${escapeHtml(r.club_name)}</a> · ${escapeHtml(r.player)}<div class="caption">${escapeHtml(r.detail || '')}</div><div class="caption">${sourceLink(r.source)} · ${escapeHtml(String(r.created_at || '').slice(0, 10))}</div></div>${rumourBadge(r)}</div>`).join('')}</section>`).join('')
    : '<p class="empty">No open rumours are stored.</p>';

  host.innerHTML = `
    <h2 style="font-family:'Bricolage Grotesque','DM Sans',sans-serif;letter-spacing:-0.2px;margin:8px 0 12px;">Deadlines</h2>
    ${deadlines}
    <section class="window-card"><h2>Confirmed deals</h2>${confirmedHtml}</section>
    <section class="window-card"><h2>Net spend by club</h2>${netHtml}</section>
    <h2 style="font-family:'Bricolage Grotesque','DM Sans',sans-serif;letter-spacing:-0.2px;margin:18px 0 12px;">Rumoured targets by stage</h2>
    ${stageHtml}`;
}

boot().catch(() => {
  document.getElementById('windowPage').innerHTML = '<p class="empty">The January window page could not be loaded.</p>';
});
