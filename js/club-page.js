/* Club page template for /clubs/{slug}. Vanilla JS, public Supabase reads only.
   Shared helpers and the public anon key live in /js/site.js, loaded first. */
const DISPLAY_SEASON = '2025/26';
const BADGE_BASE = 'https://mypiidduemhkiumuxahv.supabase.co/storage/v1/object/public/badges';
const VALUATION_DATE = '2026-12-30';

const state = {
  directory: null,
  wage: null,
  wageOrigin: 'bundled',
  compliance: null,
  analytics: null,
  clubRow: null,
  rumours: [],
  rumoursFailed: false,
  pos: 'All',
  period: 'Weekly',
  sort: 'consensus',
  expiringOnly: false,
  openPlayer: null,
  rumourWage: 'Salary Sport',
  rumourYears: '4'
};

function currentSlug() {
  const path = location.pathname.replace(/\/+$/, '');
  const m = path.match(/\/clubs\/([^/]+)$/);
  if (m) return decodeURIComponent(m[1]).toLowerCase();
  const q = new URLSearchParams(location.search).get('slug');
  return q ? q.toLowerCase() : '';
}

function badgeUrl(clubName, leagueSlug) {
  if (!clubName || !leagueSlug) return '';
  return `${BADGE_BASE}/${leagueSlug}/${clubName.toLowerCase().replace(/\s+/g, '-')}.png`;
}

function fmtRev(v) {
  if (v === null || v === undefined || v === '') return '—';
  return '€' + Math.round(Number(v) / 1e6).toLocaleString('en-GB') + 'm';
}

function kfmt(k) {
  return '£' + (Math.round(k * 10) / 10).toLocaleString('en-GB') + 'k';
}
function mfmt(m) {
  return '£' + (Math.round(m * 10) / 10).toLocaleString('en-GB') + 'm';
}
function bfmt(m) {
  return m === 0 ? '£0' : '£' + Number(m).toFixed(2) + 'm';
}
function dateFmt(d) {
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function vals(src) {
  return ['ss', 'sp', 'cap'].map(k => src[k]).filter(v => v !== undefined && v !== null);
}
function median(xs) {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function confidence(xs) {
  if (xs.length < 2) return 'Low';
  const spread = Math.max(...xs) / Math.min(...xs);
  if (xs.length >= 3 && spread <= 1.35) return 'High';
  if (spread <= 1.8) return 'Medium';
  return 'Low';
}

function calculateBook(fee, valuationDate) {
  const day = 86400000;
  let value = fee.amount;
  let amort = 0;
  const steps = [];
  const stages = [{ date: fee.start, end: fee.end, source: fee.contractSource }, ...(fee.extensions || [])];
  stages.forEach((st, i) => {
    const a = Date.parse(st.date);
    const e = Date.parse(st.end);
    const stop = Math.min(Date.parse(valuationDate), i + 1 < stages.length ? Date.parse(stages[i + 1].date) : Date.parse(valuationDate));
    if (a > Date.parse(valuationDate)) return;
    const rate = fee.amount === 0 ? 0 : value / ((e - a) / day / 365.25);
    const charged = stop >= e ? value : Math.max(0, value * (stop - a) / (e - a));
    const closing = Math.max(0, value - charged);
    steps.push({ from: st.date, to: new Date(stop).toISOString().slice(0, 10), end: st.end, opening: value, rate, charged, closing, source: st.source });
    value = closing;
    amort = stop >= e ? 0 : rate;
  });
  return { amort, book: value, steps };
}

function enrichPlayers(wage) {
  return (wage.players || []).map(p => ({ ...p, ...calculateBook(p.fee, wage.valuationDate || VALUATION_DATE) }));
}

function sourceMeta(wage, key) {
  return (wage.feeSources && wage.feeSources[key]) || { label: key, href: '#' };
}

function resolveDirectoryClub(slug, directory) {
  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  return (directory.clubs || []).find(c => c.slug === canonical) || null;
}

function europeFor(slug, directory, listed) {
  if (listed && Object.prototype.hasOwnProperty.call(listed, 'europe')) return listed.europe;
  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  if (directory.europeBySlug && (directory.europeBySlug[canonical] || directory.europeBySlug[slug])) {
    return directory.europeBySlug[canonical] || directory.europeBySlug[slug];
  }
  if (directory.derivedNone && (directory.derivedNone.includes(canonical) || directory.derivedNone.includes(slug))) return null;
  return 'unknown';
}

function wageRows() {
  const players = enrichPlayers(state.wage);
  let rows = players.map(p => {
    const xs = vals(p.src);
    const cons = median(xs);
    const annualM = (cons * 52) / 1000;
    const cost = p.amort === null || p.amort === undefined ? null : annualM + p.amort;
    return { p, xs, cons, lo: Math.min(...xs), hi: Math.max(...xs), annualM, cost, conf: confidence(xs) };
  });
  if (state.pos !== 'All') rows = rows.filter(x => x.p.pos === state.pos);
  if (state.expiringOnly) rows = rows.filter(x => x.p.end === 2027);
  rows.sort((a, b) => {
    if (state.sort === 'name') return a.p.name.localeCompare(b.p.name);
    if (state.sort === 'end') return (a.p.end ?? 9999) - (b.p.end ?? 9999) || b.cons - a.cons;
    if (state.sort === 'amort') return (b.p.amort ?? -1) - (a.p.amort ?? -1);
    if (state.sort === 'book') return (b.p.book ?? -1) - (a.p.book ?? -1);
    if (state.sort === 'cost') return (b.cost ?? -1) - (a.cost ?? -1);
    return b.cons - a.cons;
  });
  return rows;
}

function shownWage(k) {
  return state.period === 'Weekly' ? kfmt(k) : mfmt((k * 52) / 1000);
}

function extLink(href, label) {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
}

function renderWageTable() {
  const wage = state.wage;
  const rows = wageRows();
  const srcLabel = { ss: 'Salary Sport', sp: 'Spotrac', cap: 'Capology' };
  const body = rows.map(({ p, xs, cons, lo, hi, cost, conf }) => {
    const open = state.openPlayer === p.name;
    const chips = ['ss', 'sp', 'cap'].map(k => p.src[k] !== undefined
      ? `<span class="chip">${srcLabel[k]}</span>`
      : `<span class="gap">${srcLabel[k]} gap</span>`).join('');
    let detail = '';
    if (open) {
      const feeSrc = sourceMeta(wage, p.fee.source);
      const steps = (p.steps || []).map((s, i) => {
        const src = sourceMeta(wage, s.source);
        return `<div>${i === 0 ? 'Initial contract' : 'Extension'}: ${dateFmt(s.from)} to ${dateFmt(s.to)}, contract ending ${dateFmt(s.end)}. Opening ${bfmt(s.opening)} at ${bfmt(s.rate)}/yr; charged ${bfmt(s.charged)}; remaining ${bfmt(s.closing)}. ${extLink(src.href, src.label)}</div>`;
      }).join('');
      const extras = (p.fee.extra || []).map(k => {
        const src = sourceMeta(wage, k);
        return `<div>Also: ${extLink(src.href, src.label)}</div>`;
      }).join('');
      detail = `<div class="detail-box">
        <div>${['ss','sp','cap'].map(k => p.src[k] !== undefined ? `<span class="chip">${srcLabel[k]} ${kfmt(p.src[k])}/wk</span>` : `<span class="chip">${srcLabel[k]}: Gap</span>`).join(' ')}</div>
        <div style="margin-top:6px;"><strong>Pitch &amp; Purse estimate</strong> · fee ${bfmt(p.fee.amount)} · ${extLink(feeSrc.href, feeSrc.label + (p.fee.amount === 0 ? ' source' : ' fee report'))}</div>
        ${p.fee.amount > 0 ? steps + `<div>Book value on 30 Dec 2026 = ${bfmt(p.fee.amount)} − ${bfmt(p.fee.amount - (p.book ?? 0))} accumulated amortisation = ${bfmt(p.book ?? 0)}.</div>` : '<div>£0 amortisation, so £0 book value for Liverpool.</div>'}
        ${p.fee.detail ? `<div>${escapeHtml(p.fee.detail)}</div>` : ''}
        ${extras}
        <div>Contract end: ${extLink(wage.contractEndSource.href, wage.contractEndSource.label)}</div>
      </div>`;
    }
    const amortLabel = p.fee.kind ? `Pitch &amp; Purse estimate · ${escapeHtml(p.fee.kind)}` : 'Pitch &amp; Purse estimate';
    const bookLabel = p.fee.kind === 'Illustrative' ? 'Pitch &amp; Purse estimate · illustrative' : 'Pitch &amp; Purse estimate';
    const feeSrc = sourceMeta(wage, p.fee.source);
    return `<tr class="player-row${open ? ' open' : ''}" data-player="${escapeHtml(p.name)}">
      <td><div style="font-weight:600">${escapeHtml(p.name)}</div><div style="font-size:11px;color:var(--subtext)">Age ${p.age}${p.note ? ' · ' + escapeHtml(p.note) : ''}</div>${detail}</td>
      <td>${escapeHtml(p.pos)}</td>
      <td class="num"><div class="money">${shownWage(cons)}</div><div class="money" style="font-size:11px;color:var(--subtext2)">${state.period === 'Weekly' ? mfmt((cons * 52) / 1000) + '/yr' : kfmt(cons) + '/wk'}</div></td>
      <td class="num money" style="color:var(--subtext2)">${lo === hi ? shownWage(lo) : shownWage(lo) + ' – ' + shownWage(hi)}</td>
      <td><div class="src-chips">${chips}</div><div style="font-size:11px;color:var(--subtext);margin-top:4px">${xs.length} of 3</div></td>
      <td class="num"><div class="money">${p.fee.amount < 5 ? bfmt(p.amort) : mfmt(p.amort)}</div><div style="font-size:10px;color:var(--subtext2)">${amortLabel}</div><div style="font-size:10px">${extLink(feeSrc.href, feeSrc.label)}</div></td>
      <td class="num"><div class="money">${bfmt(p.book)}</div><div style="font-size:10px;color:var(--subtext2)">${bookLabel}</div></td>
      <td class="num">${cost === null ? '<span class="gap">Gap</span>' : `<span class="money">${mfmt(cost)}</span>`}</td>
      <td class="money">${p.end ?? 'Gap'}${p.end === 2027 ? (p.name === 'Ronald Araujo' ? ' · loan ends' : ' · expiring') : ''}</td>
      <td>${escapeHtml(conf)}</td>
    </tr>`;
  }).join('');

  return `<div class="controls-row">
      <div class="seg" id="posSeg">${['All','GK','DEF','MID','ATT'].map(v => `<button type="button" data-pos="${v}" class="${state.pos===v?'active':''}">${v}</button>`).join('')}</div>
      <div class="seg" id="periodSeg">${['Weekly','Annual'].map(v => `<button type="button" data-period="${v}" class="${state.period===v?'active':''}">${v}</button>`).join('')}</div>
      <label class="label">Sort by
        <select id="sortSelect">
          <option value="consensus"${state.sort==='consensus'?' selected':''}>Consensus wage</option>
          <option value="cost"${state.sort==='cost'?' selected':''}>Annual club cost</option>
          <option value="amort"${state.sort==='amort'?' selected':''}>Amortisation</option>
          <option value="book"${state.sort==='book'?' selected':''}>Book value</option>
          <option value="end"${state.sort==='end'?' selected':''}>Contract end</option>
          <option value="name"${state.sort==='name'?' selected':''}>Name</option>
        </select>
      </label>
      <button type="button" class="ghost${state.expiringOnly?' active':''}" id="expireToggle">Contracts ending 2027 only</button>
    </div>
    <div class="table-wrap"><table>
      <thead><tr>
        <th>Player</th><th>Pos</th>
        <th class="num">${state.period} wage · consensus</th>
        <th class="num">${state.period} range</th>
        <th>Sources</th>
        <th class="num">Amort. / yr</th>
        <th class="num">Book value</th>
        <th class="num">Annual club cost</th>
        <th>Contract end</th>
        <th>Confidence</th>
      </tr></thead>
      <tbody>${body}</tbody>
    </table></div>
    <p class="caption" style="margin-top:10px">${rows.length} players shown. Open a row to see each source's weekly estimate. Consensus is the median of the available estimates from Salary Sport, Spotrac and Capology. Annual = weekly × 52. The secondary figure shows the other period. Annual club cost = consensus annual wage + Pitch &amp; Purse estimated amortisation. Book values are Pitch &amp; Purse straight-line estimates as of 30 Dec 2026. Confidence: High = 3+ sources within 1.35× of each other; Medium = within 1.8×; Low = wider spread or fewer than 2 sources.</p>`;
}

function renderExpiryChart() {
  const players = state.wage.players || [];
  const years = [2027, 2028, 2029, 2030, 2031, 2032];
  const counts = years.map(y => players.filter(p => p.end === y).length);
  const max = Math.max(...counts, 1);
  return `<div class="label">Contracts ending by year · players in the table</div>
    <div class="bars">${years.map((y, i) => `<div class="bar-col"><span class="money" style="font-size:12px">${counts[i]}</span><div class="bar" style="height:${Math.max(4, (counts[i] / max) * 110)}px"></div><span class="money" style="font-size:12px;color:var(--subtext2)">${y}</span></div>`).join('')}</div>
    <p class="caption">Contract end years as reported by ${extLink(state.wage.contractEndSource.href, state.wage.contractEndSource.label)}. 2027 expiries include van Dijk, Alisson, Gomez, Araujo (loan), Tsimikas and Endo.</p>`;
}

function renderWageTrend() {
  const trend = state.wage.wageTrend || [];
  const max = Math.max(...trend.map(d => d.staffCostsM), 1);
  return `<div class="label">Staff costs by season · filed accounts, £m</div>
    <div class="bars">${trend.map(d => `<div class="bar-col"><span class="money" style="font-size:11px">£${d.staffCostsM}m</span><div class="bar" style="height:${Math.max(4, (d.staffCostsM / max) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(d.label)}</span></div>`).join('')}</div>
    <p class="caption">Source: ${extLink(state.wage.wageTrendSource.href, state.wage.wageTrendSource.label)}. Staff costs cover all employees, not only players.</p>`;
}

function renderSquadStrip() {
  const a = state.wage.accounts;
  const scr = state.wage.scr;
  const roomPl = Math.round((scr.domesticCap - scr.pct) * 10) / 10;
  const roomUefa = Math.round((scr.uefaCap - scr.pct) * 10) / 10;
  const yoy = Math.round(((a.staffCostsDisplayM - a.priorStaffCostsDisplayM) / a.priorStaffCostsDisplayM) * 1000) / 10;
  const tiles = [
    { label: 'Wage bill · filed 2024/25', value: '£' + a.staffCostsDisplayM + 'm', detail: `Staff costs, all employees · +${yoy}% on 2023/24` },
    { label: 'Revenue · filed 2024/25', value: '£' + a.revenueDisplayM + 'm', detail: 'Wages / revenue ' + a.wageRevenuePct + '%' },
    { label: 'Amortisation · filed 2024/25', value: '£' + a.amortisationDisplayM + 'm', detail: 'Player registrations · squad book value £' + a.squadBookValueDisplayM + 'm' },
    { label: 'SCR estimate · 2026/27', value: scr.pct + '%', detail: scr.label, spend: { text: 'Within both caps', cls: 'green' } },
    { label: 'Room to PL 85% cap', value: roomPl + ' pts', detail: '85 − ' + scr.pct + ', in ratio points, not £' },
    { label: 'Room to UEFA 70% cap', value: roomUefa + ' pts', detail: '70 − ' + scr.pct + ', in ratio points, not £', spend: { text: 'Tight', cls: 'amber' } }
  ];
  return `<div class="strip">${tiles.map(t => `<div class="tile"><div class="label">${t.label}</div><div class="value">${t.value}</div><div class="detail">${escapeHtml(t.detail)}</div>${t.spend ? `<div class="spend ${t.spend.cls}">● ${t.spend.text}</div>` : ''}</div>`).join('')}</div>`;
}

function renderRumourCost() {
  const incoming = state.rumours.filter(r => r.direction === 'in');
  const example = state.wage && state.wage.workedRumourExample;
  let live = '';
  if (state.rumoursFailed) {
    live = '<p class="empty">Stored rumours could not be loaded. The cost line below uses the approved mockup example only.</p>';
  } else if (!incoming.length) {
    live = '<p class="empty">No incoming rumours are stored for this club. The latest stored rumours on the site date from March 2026, so this board needs a fresh data pipeline.</p>';
  } else {
    live = incoming.map(r => `<div class="rumour">
      <div class="r-dir in">Incoming</div>
      <div style="font-weight:600">${escapeHtml(r.player)}</div>
      <div class="caption">${escapeHtml(r.detail || '')}</div>
      <div class="caption">Source: ${escapeHtml(r.source || 'Not stored')} · ${escapeHtml(r.status || 'open')}</div>
      <div class="strip" style="margin-top:8px">
        <div class="tile"><div class="label">Fee</div><div class="value">—</div><div class="detail">Not stored on this rumour</div></div>
        <div class="tile"><div class="label">Wage</div><div class="value">—</div><div class="detail">Not stored on this rumour</div></div>
        <div class="tile"><div class="label">Annual club cost</div><div class="value">—</div><div class="detail">Needs a reported fee, wage and contract length</div></div>
      </div>
    </div>`).join('');
  }

  let worked = '';
  if (example) {
    const wageOpt = example.wages.find(w => w.source === state.rumourWage) || example.wages[0];
    const annualM = (wageOpt.weeklyK * 52) / 1000;
    const amortM = example.feeM / Number(state.rumourYears);
    const costM = annualM + amortM;
    const filed = state.wage.accounts.staffCostsDisplayM;
    const impact = Math.round((annualM / filed) * 1000) / 10;
    worked = `<div class="rumour">
      <div class="placeholder-flag">Mockup example</div>
      <div style="font-weight:600;margin-top:8px">${escapeHtml(example.player)} · ${escapeHtml(example.fromClub)} → ${escapeHtml(example.toClub)} · ${escapeHtml(example.window)}</div>
      <p class="caption">${escapeHtml(example.detail)} ${extLink(example.rumourHref, example.rumourLabel)}</p>
      <div class="controls-row">
        <div class="seg" id="rumourWageSeg">${example.wages.map(w => `<button type="button" data-rwage="${escapeHtml(w.source)}" class="${state.rumourWage===w.source?'active':''}">${escapeHtml(w.source)}</button>`).join('')}</div>
        <label class="label">Assumed new contract length (example)
          <select id="rumourYears">${['3','4','5'].map(y => `<option value="${y}"${state.rumourYears===y?' selected':''}>${y} years</option>`).join('')}</select>
        </label>
      </div>
      <div class="strip">
        <div class="tile"><div class="label">Current wage estimate</div><div class="value">${kfmt(wageOpt.weeklyK)}/wk</div><div class="detail">${escapeHtml(wageOpt.detail)}</div></div>
        <div class="tile"><div class="label">Annual wage</div><div class="value">${mfmt(annualM)}</div><div class="detail">Weekly × 52, at his current Monaco wage</div></div>
        <div class="tile"><div class="label">Fee assumption</div><div class="value">${mfmt(example.feeM)}</div><div class="detail">${escapeHtml(example.feeNote)}</div></div>
        <div class="tile"><div class="label">Amortisation / yr</div><div class="value">${mfmt(amortM)}</div><div class="detail">Fee ÷ ${escapeHtml(state.rumourYears)} years, before agent fees. Pitch &amp; Purse estimate.</div></div>
        <div class="tile"><div class="label">Annual club cost</div><div class="value">${mfmt(costM)}</div><div class="detail">Annual wage + amortisation</div></div>
        <div class="tile"><div class="label">Wage bill impact</div><div class="value">+${impact}%</div><div class="detail">Annual wage vs filed 2024/25 staff costs £${filed}m; ignores any sale</div></div>
      </div>
      <p class="caption">${escapeHtml(example.note)}</p>
    </div>`;
  }
  return live + worked;
}

function rumourRow(r) {
  return `<div class="rumour" style="display:grid;grid-template-columns:1fr auto;gap:10px;">
    <div>
      <div class="r-dir ${r.direction==='in'?'in':'out'}">${r.direction==='in'?'Incoming':'Outgoing'}</div>
      <div style="font-weight:600">${escapeHtml(r.player)}</div>
      <div class="caption">${escapeHtml(r.detail || '')}</div>
      <div class="caption">Stage: ${escapeHtml(r.stage || 'not stored')} · ${sourceLink(r.source)}${r.created_at ? ' · ' + escapeHtml(String(r.created_at).slice(0,10)) : ''}</div>
    </div>
    ${rumourBadge(r)}
  </div>`;
}

function rumourColumns() {
  const incoming = state.rumours.filter(r => r.direction === 'in');
  const outgoing = state.rumours.filter(r => r.direction !== 'in');
  const col = (title, rows) => `<div><div class="label" style="margin-bottom:8px">${title}</div>${
    rows.length ? rows.map(rumourRow).join('') : '<p class="empty">None stored.</p>'
  }</div>`;
  const stale = state.rumours.length && state.rumours.every(r => (Date.now() - new Date(r.created_at).getTime()) > 30 * 86400000);
  return `${stale ? '<div class="notice">These stored reports are more than 30 days old and may no longer be current. The latest stored rumours date from 8 March 2026.</div>' : ''}${state.rumoursFailed ? '<p class="empty">Rumours could not be loaded.</p>' : `<div class="cols">${col('Incoming', incoming)}${col('Outgoing', outgoing)}</div>`}`;
}

function windowTracker(club) {
  const confirmed = state.rumours.filter(r => r.status === 'confirmed');
  const loans = confirmed.filter(r => /loan/i.test(`${r.detail || ''} ${r.stage || ''}`));
  const ins = confirmed.filter(r => r.direction === 'in' && !loans.includes(r));
  const outs = confirmed.filter(r => r.direction !== 'in' && !loans.includes(r));
  const targets = state.rumours.filter(r => r.direction === 'in' && r.status !== 'confirmed' && r.status !== 'denied');
  const list = (rows, empty) => rows.length ? rows.map(r => `<div class="caption">${escapeHtml(r.player)} · ${escapeHtml(r.stage || 'stage not stored')}</div>`).join('') : `<p class="empty">${empty}</p>`;
  return `<p class="caption">${escapeHtml(windowCountdown(club.leagueSlug))}</p>
    <div class="strip">
      <div class="tile"><div class="label">Confirmed in</div><div class="value">${ins.length}</div>${list(ins, 'No confirmed arrivals stored.')}</div>
      <div class="tile"><div class="label">Confirmed out</div><div class="value">${outs.length}</div>${list(outs, 'No confirmed departures stored.')}</div>
      <div class="tile"><div class="label">Confirmed loans</div><div class="value">${loans.length}</div>${list(loans, 'No confirmed loans stored.')}</div>
      <div class="tile"><div class="label">Net spend</div><div class="value">—</div><div class="detail">Fees are not stored on confirmed rumour rows, so net spend is not calculated.</div></div>
    </div>
    <div style="margin-top:12px"><div class="label">Rumoured targets</div>${targets.length ? targets.map(r => `<div class="caption">${escapeHtml(r.player)} · ${escapeHtml(r.stage || 'stage not stored')}</div>`).join('') : '<p class="empty">No open incoming rumours stored.</p>'}</div>`;
}

function affordBlock() {
  const targets = state.rumours.filter(r => r.direction === 'in' && r.status !== 'denied');
  if (!targets.length) return '<p class="empty">No rumoured target is stored for this club, so affordability cannot be assessed.</p>';
  const selected = targets.find(r => r.player === state.affordPlayer) || targets[0];
  state.affordPlayer = selected.player;
  const c = state.compliance;
  return `<label class="label">Rumoured target
      <select id="affordPick">${targets.map(r => `<option value="${escapeHtml(r.player)}"${r.player===selected.player?' selected':''}>${escapeHtml(r.player)}</option>`).join('')}</select>
    </label>
    <div class="strip" style="margin-top:12px">
      <div class="tile"><div class="label">Estimated fee</div><div class="value">—</div><div class="detail">Not reported on this rumour</div></div>
      <div class="tile"><div class="label">Estimated wages</div><div class="value">—</div><div class="detail">Not reported on this rumour</div></div>
      <div class="tile"><div class="label">Headroom</div><div class="value" style="font-size:18px">${escapeHtml(c && c.spend_range ? c.spend_range : '—')}</div><div class="detail">${c && c.spend_range ? 'From the 2025/26 compliance row' : 'Headroom not stored'}</div></div>
      <div class="tile"><div class="label">SCR before</div><div class="value">${c && c.domestic_limit_used != null ? '~' + escapeHtml(c.domestic_limit_used) + '%' : '—'}</div><div class="detail">Domestic limit used, where stored</div></div>
      <div class="tile"><div class="label">SCR after</div><div class="value">—</div><div class="detail">Not calculated: fee and wages are not reported</div></div>
    </div>`;
}

function windowDays() {
  const open = Date.parse('2027-01-01T00:00:00Z');
  const close = Date.parse('2027-02-02T00:00:00Z');
  const now = Date.now();
  if (now < open) {
    const days = Math.ceil((open - now) / 86400000);
    return days + (days === 1 ? ' day' : ' days') + ' until the January window opens';
  }
  if (now < close) {
    const days = Math.ceil((close - now) / 86400000);
    return days + (days === 1 ? ' day' : ' days') + ' until the January window closes';
  }
  return 'The January 2027 window dates have passed';
}

function moneyStrip() {
  const c = state.compliance;
  if (!c) {
    return '<p class="empty">Compliance figures for this club are not loaded. Unverified fields are left empty.</p>';
  }
  const statusCls = ['green','amber','red'].includes(c.status) ? c.status : '';
  const confidence = c.confidence || c.confidence_tier || 'Not stored';
  return `<div class="strip">
    <div class="tile"><div class="label">Est. transfer headroom</div><div class="value" style="font-size:18px">${escapeHtml(c.spend_range || '—')}</div><div class="detail">${escapeHtml(DISPLAY_SEASON)} compliance row</div></div>
    <div class="tile"><div class="label">Domestic limit used</div><div class="value">${c.domestic_limit_used == null ? '—' : '~' + c.domestic_limit_used + '%'}</div><div class="detail">${escapeHtml(c.compliance_framework || 'Domestic league rules')}. Premier League SCR cap is 85% from 2026/27.</div></div>
    <div class="tile"><div class="label">UEFA limit used</div><div class="value">${c.uefa_limit_used == null ? '—' : '~' + c.uefa_limit_used + '%'}</div><div class="detail">UEFA squad-cost cap: 70%</div></div>
    <div class="tile"><div class="label">Revenue</div><div class="value">${fmtRev(c.revenue)}</div><div class="detail">compliance_data, raw EUR</div></div>
    <div class="tile"><div class="label">Wage / revenue</div><div class="value">${escapeHtml(c.wage_ratio || '—')}</div><div class="detail">${statusCls ? `<span class="spend ${statusCls}">${escapeHtml(c.status_label || '')}</span>` : escapeHtml(c.status_label || '')}</div></div>
    <div class="tile"><div class="label">Confidence</div><div class="value" style="font-size:18px">${escapeHtml(confidence)}</div><div class="detail">Shown only when the compliance row stores it</div></div>
  </div>`;
}

function financeBreakdown() {
  const rows = state.analyticsRows || [];
  if (!rows.length) return '<p class="empty">No analytics row is stored for this club. Premier League finance detail currently covers the years present in the analytics table.</p>';
  const latest = rows[rows.length - 1];
  const cell = (label, v) => `<div class="tile"><div class="label">${label}</div><div class="value">${v == null ? '—' : '£' + v + 'm'}</div></div>`;
  const trend = rows.length > 1
    ? `<div class="bars">${rows.map(r => `<div class="bar-col"><span class="money" style="font-size:11px">${r.revenue == null ? '—' : '£' + r.revenue + 'm'}</span><div class="bar" style="height:${Math.max(4, ((r.revenue || 0) / Math.max(...rows.map(x => x.revenue || 0), 1)) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(r.financial_year || '')}</span></div>`).join('')}</div><p class="caption">Revenue trend from analytics, £ millions.</p>`
    : '<p class="empty">Only one analytics year is stored for this club, so a multi-year trend is not available.</p>';
  const wages = rows.some(r => r.wages != null)
    ? `<div class="bars">${rows.map(r => `<div class="bar-col"><span class="money" style="font-size:11px">${r.wages == null ? '—' : '£' + r.wages + 'm'}</span><div class="bar" style="height:${Math.max(4, ((r.wages || 0) / Math.max(...rows.map(x => x.wages || 0), 1)) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(r.financial_year || '')}</span></div>`).join('')}</div><p class="caption">Wage figures from analytics, £ millions. These are not the Liverpool filed staff-cost series.</p>`
    : '<p class="empty">No wage figures are stored in analytics for this club.</p>';
  return `<div class="strip">${cell('Revenue', latest.revenue)}${cell('Broadcast', latest.broadcast)}${cell('Matchday', latest.matchday)}${cell('Commercial', latest.commercial)}${cell('Wages', latest.wages)}${cell('Net transfer', latest.net_transfer)}${cell('Op. profit / loss', latest.op_profit)}${cell('Debt', latest.debt)}</div>
    <p class="caption">Latest stored analytics year: ${escapeHtml(latest.financial_year || 'not stored')}. Figures are £ millions.</p>
    <div class="label" style="margin-top:12px">Multi-year revenue</div>${trend}
    <div class="label" style="margin-top:12px">Wage-bill trend</div>${wages}`;
}

function fixturesBlock() {
  const fixtures = state.fixtures || [];
  const standing = state.standing;
  if (!fixtures.length && !standing) {
    return '<p class="empty">No cached API-Football standings or fixtures are available for this club yet.</p>';
  }
  const standingHtml = standing
    ? `<p class="caption">Cached standing: rank ${escapeHtml(standing.rank ?? '—')}, ${escapeHtml(standing.points ?? '—')} points, played ${escapeHtml(standing.played ?? '—')}. API-Football season ${escapeHtml(standing.season ?? '2024')}.</p>`
    : '<p class="empty">No cached standing row for this club.</p>';
  const fixtureHtml = fixtures.length
    ? fixtures.slice(0, 5).map(f => `<div class="caption">${escapeHtml(String(f.kickoff_at || '').slice(0, 10))} · ${escapeHtml(f.home_club_name || f.home_team_name || '')} ${f.goals_home ?? '–'}–${f.goals_away ?? '–'} ${escapeHtml(f.away_club_name || f.away_team_name || '')}</div>`).join('')
    : '<p class="empty">No cached fixtures for this club.</p>';
  return standingHtml + fixtureHtml;
}

function sourcesMethod(club) {
  if (!state.wage) {
    return `<ul class="method"><li>Club identity and spending figures come from the public compliance and clubs tables where a row exists.</li><li>Rumours come from rumours_with_heat, plus confirmed rows from the rumours table.</li><li>Wage, contract and amortisation data are published for Liverpool only in this release.</li></ul>`;
  }
  const a = state.wage.accounts;
  return `<ul class="method">
    <li>Anchor: Liverpool's ${a.sources.map(s => extLink(s.href, s.label)).join('; ')}. Staff costs £427,727,000, revenue £702,722,000, wages/revenue 60.9%. Amortisation £117m and squad book value £334m. The filed accounts report club-wide figures, not individual players' book values.</li>
    <li>SCR: ${extLink(state.wage.scr.href, 'The Orange Ledger')} estimates Liverpool at 69.1% for 2026/27, updated 28 Dec 2026. It is an estimate, not an official figure.</li>
    <li>Format adapted from Valuball's cost view. No Valuball data is used.</li>
    <li>Player wages: ${extLink(state.wage.wageSources.salary_sport.href, 'Salary Sport')} and ${extLink(state.wage.wageSources.spotrac.href, 'Spotrac')}, read 30 Dec 2026; ${extLink(state.wage.wageSources.capology.href, 'Capology from an archived copy dated 16 Jul 2026')}.</li>
    <li>Per-player amortisation and book value are Pitch &amp; Purse straight-line estimates. The reported transfer fee is written off from the signing or joining date to the end of the original contract. On each renewal, the remaining book value is spread over the time left until the new expiry. Conditional add-ons, agent fees and impairments are excluded. Estimates are not capped at five years, so they are not necessarily UEFA squad-cost figures.</li>
    <li>Contract ends: ${extLink(state.wage.contractEndSource.href, state.wage.contractEndSource.label)}.</li>
    <li>Consensus = median of available weekly estimates; range = lowest to highest. No wage source is treated as official.</li>
    <li>Headroom is shown in ratio points, not pounds, because the amounts behind the SCR estimate are not published.</li>
    <li>Data origin for this page load: ${state.wageOrigin === 'supabase' ? 'Supabase wage tables' : 'bundled Liverpool JSON, used because the wage tables are not available yet'}.</li>
  </ul>`;
}

function headerBlock(club, europe, pageType) {
  const leagueSlug = club.leagueSlug || (state.compliance && state.compliance.league) || '';
  const badge = club.onHomepage === false ? '' : badgeUrl(club.name, leagueSlug);
  const status = state.compliance && state.compliance.status_label
    ? `<span class="status-badge ${['green','amber','red'].includes(state.compliance.status) ? state.compliance.status : ''}">${escapeHtml(state.compliance.status_label)}</span>`
    : '';
  return `<div class="club-hero">
    ${badge ? `<img src="${badge}" alt="" onerror="this.style.display='none'">` : ''}
    <div>
      <h1>${escapeHtml(club.name)}</h1>
      <div class="chips">
        <span class="chip">${escapeHtml(club.league || 'League not stored')}</span>
        ${club.country ? `<span class="chip">${escapeHtml(club.country)}</span>` : ''}
        ${europe === 'unknown' ? '<span class="chip">European status unknown</span>' : europe ? `<span class="chip">${escapeHtml(europe)} 2026/27</span>` : '<span class="chip">No European competition 2026/27</span>'}
        ${pageType === 'placeholder' ? '<span class="placeholder-flag">Team page coming</span>' : ''}
        ${club.stub ? '<span class="placeholder-flag">Full-page stub</span>' : ''}
        ${status}
      </div>
    </div>
  </div>`;
}

function renderFull(club, europe) {
  const wageBlock = state.wage ? `
    <section class="module" id="squad-cost"><h2>Squad cost summary</h2><p class="caption">Filed figures from the 2024/25 accounts. SCR is a third-party estimate for 2026/27. ${state.wageOrigin === 'supabase' ? 'Wage rows loaded from Supabase.' : 'Wage rows loaded from the bundled Liverpool JSON because the wage tables are not in Supabase yet.'}</p>${renderSquadStrip()}</section>
    <section class="module" id="wages"><h2>Squad and contracts</h2><p class="caption">Market estimates, each labelled by source. Open a row for the source breakdown. Amortisation and book value are Pitch &amp; Purse straight-line estimates.</p><div id="wageTable">${renderWageTable()}</div></section>
    <section class="module" id="charts"><h2>Contracts and wage-bill trend</h2><div class="charts"><div>${renderExpiryChart()}</div><div>${renderWageTrend()}</div></div></section>
  ` : `
    <section class="module" id="wages"><h2>Squad and contracts</h2><p class="empty">Wage data coming. Player wages, contracts and amortisation are published for Liverpool only. No figures are estimated for this club.</p></section>
  `;
  return `${headerBlock(club, europe, 'full')}
    <section class="module"><h2>Money strip</h2>${moneyStrip()}</section>
    <section class="module"><h2>January window tracker</h2>${windowTracker(club)}</section>
    <section class="module"><h2>Rumours board</h2>${rumourColumns()}</section>
    <section class="module"><h2>Can they afford it?</h2><p class="caption">Fee and wages are used only when a rumour reports them. Otherwise the page says not reported. SCR after a deal is not calculated without those figures.</p><div id="affordBlock">${affordBlock()}</div>${state.wage ? '<div id="rumourCost" style="margin-top:14px">' + renderRumourCost() + '</div>' : ''}</section>
    ${wageBlock}
    <section class="module"><h2>Finance breakdown</h2>${financeBreakdown()}${state.wage ? '<div style="margin-top:14px">' + renderWageTrend() + '</div>' : ''}</section>
    <section class="module"><h2>Fixtures and standing</h2>${fixturesBlock()}</section>
    <section class="module"><h2>Regulation notes</h2><p class="caption">${state.compliance ? escapeHtml(state.compliance.verdict || 'No verdict stored.') : 'No compliance row is stored for this club.'}</p><p class="caption">${europe && europe !== 'unknown' ? 'This club is in ' + escapeHtml(europe) + ' in 2026/27, so UEFA’s 70% squad-cost limit applies alongside the domestic framework. ' : europe === 'unknown' ? 'European status for this club is unknown, so UEFA applicability is not stated. ' : 'This club is not recorded in a 2026/27 UEFA league phase. '}Displayed compliance figures are from ${DISPLAY_SEASON}. <a href="/rules">SCR and UEFA explainer</a>.</p></section>
    <section class="module"><h2>Sources and method</h2>${sourcesMethod(club)}</section>`;
}

function renderPlaceholder(club) {
  const why = club.why || `${club.name} is not in the UEFA Champions League, Europa League or Conference League league phase in 2026/27. A full club page is published for clubs in those competitions.`;
  const counterparties = [];
  state.rumours.forEach(r => {
    const text = `${r.detail || ''} ${r.player || ''}`;
    Object.entries(state.directory.europeBySlug || {}).forEach(([slug, comp]) => {
      const label = slug.replace(/-/g, ' ');
      if (text.toLowerCase().includes(label) && !counterparties.find(c => c.slug === slug)) {
        counterparties.push({ slug, name: label.replace(/\b\w/g, ch => ch.toUpperCase()), comp });
      }
    });
  });
  return `${headerBlock(club, null, 'placeholder')}
    <section class="module"><h2>Why this page is a placeholder</h2><p class="caption">${escapeHtml(why)} A full page unlocks when the club is in a UEFA club competition.</p></section>
    <section class="module"><h2>Rumours involving this club</h2>${rumourColumns()}</section>
    <section class="module"><h2>Links to full pages</h2>${
      counterparties.length
        ? counterparties.map(c => `<div><a href="/clubs/${c.slug}">${escapeHtml(c.name)}</a> · ${escapeHtml(c.comp)}</div>`).join('')
        : '<p class="empty">No European-club counterparty could be matched from the stored rumours.</p>'
    }</section>
    <section class="module"><h2>Basic facts</h2>
      <div class="strip">
        ${club.league ? `<div class="tile"><div class="label">League</div><div class="value" style="font-size:18px">${escapeHtml(club.league)}</div></div>` : ''}
        ${club.tier ? `<div class="tile"><div class="label">Tier</div><div class="value">${club.tier}</div></div>` : ''}
        ${club.country ? `<div class="tile"><div class="label">Country</div><div class="value" style="font-size:18px">${escapeHtml(club.country)}</div></div>` : ''}
      </div>
      ${club.league || club.country ? '' : '<p class="empty">No sourced basic facts are stored for this club.</p>'}
    </section>`;
}

function bindWageControls() {
  const table = document.getElementById('wageTable');
  if (table) {
    table.querySelectorAll('[data-pos]').forEach(btn => btn.addEventListener('click', () => { state.pos = btn.dataset.pos; refreshWage(); }));
    table.querySelectorAll('[data-period]').forEach(btn => btn.addEventListener('click', () => { state.period = btn.dataset.period; refreshWage(); }));
    const sort = document.getElementById('sortSelect');
    if (sort) sort.addEventListener('change', () => { state.sort = sort.value; refreshWage(); });
    const exp = document.getElementById('expireToggle');
    if (exp) exp.addEventListener('click', () => { state.expiringOnly = !state.expiringOnly; refreshWage(); });
    table.querySelectorAll('.player-row').forEach(row => row.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      state.openPlayer = state.openPlayer === row.dataset.player ? null : row.dataset.player;
      refreshWage();
    }));
  }
  const cost = document.getElementById('rumourCost');
  if (cost) {
    cost.querySelectorAll('[data-rwage]').forEach(btn => btn.addEventListener('click', () => { state.rumourWage = btn.dataset.rwage; refreshRumourCost(); }));
    const years = document.getElementById('rumourYears');
    if (years) years.addEventListener('change', () => { state.rumourYears = years.value; refreshRumourCost(); });
  }
  const afford = document.getElementById('affordPick');
  if (afford) afford.addEventListener('change', () => {
    state.affordPlayer = afford.value;
    const block = document.getElementById('affordBlock');
    if (block) block.innerHTML = affordBlock();
    bindWageControls();
  });
}

function refreshWage() {
  const table = document.getElementById('wageTable');
  if (!table) return;
  table.innerHTML = renderWageTable();
  bindWageControls();
}
function refreshRumourCost() {
  const cost = document.getElementById('rumourCost');
  if (!cost) return;
  cost.innerHTML = renderRumourCost();
  bindWageControls();
}

function assembleWageFromSupabase(wageRowsDb, contractRows, billRows, scrRows, fallback) {
  if (!wageRowsDb || !wageRowsDb.length || !contractRows || !contractRows.length) return null;
  const byPlayer = {};
  contractRows.forEach(row => {
    byPlayer[row.player_name] = {
      name: row.player_name,
      pos: row.position,
      age: row.age,
      end: row.contract_end_year,
      note: row.note || undefined,
      src: {},
      fee: {
        amount: (row.fee_gbp || 0) / 1e6,
        start: row.fee_start,
        end: row.original_contract_end,
        source: 'db-fee-' + row.player_name,
        contractSource: 'db-contract-' + row.player_name,
        extensions: (row.extensions || []).map(ext => ({ date: ext.date, end: ext.end, source: 'db-ext-' + row.player_name + '-' + ext.date })),
        detail: row.fee_detail || '',
        kind: row.fee_kind || undefined,
        extra: []
      }
    };
  });
  const feeSources = { ...(fallback.feeSources || {}) };
  contractRows.forEach(row => {
    feeSources['db-fee-' + row.player_name] = { label: row.fee_source_label, href: row.fee_source_url };
    feeSources['db-contract-' + row.player_name] = { label: row.contract_source_label, href: row.contract_source_url };
    (row.extensions || []).forEach(ext => {
      feeSources['db-ext-' + row.player_name + '-' + ext.date] = { label: ext.label, href: ext.href };
    });
    (row.extra_sources || []).forEach((src, i) => {
      const key = 'db-extra-' + row.player_name + '-' + i;
      feeSources[key] = { label: src.label, href: src.href };
      if (byPlayer[row.player_name]) byPlayer[row.player_name].fee.extra.push(key);
    });
  });
  const keyMap = { salary_sport: 'ss', spotrac: 'sp', capology: 'cap' };
  wageRowsDb.forEach(row => {
    if (!byPlayer[row.player_name]) return;
    byPlayer[row.player_name].src[keyMap[row.source_key]] = row.weekly_wage_gbp / 1000;
    if (row.notes) byPlayer[row.player_name].note = row.notes;
  });
  const players = Object.values(byPlayer);
  if (players.length < 1) return null;
  const trend = (billRows || []).slice().sort((a, b) => a.season.localeCompare(b.season)).map(row => ({
    season: row.season,
    label: row.season_label || row.season,
    staffCostsM: Math.round((row.staff_costs_gbp / 1e6) * 10) / 10
  }));
  const latest = (billRows || []).find(r => r.season === '2024/25');
  const scr = (scrRows && scrRows[0]) || null;
  return {
    ...fallback,
    feeSources,
    players,
    wageTrend: trend.length ? trend : fallback.wageTrend,
    accounts: latest ? {
      ...fallback.accounts,
      staffCostsGbp: latest.staff_costs_gbp,
      staffCostsDisplayM: Math.round((latest.staff_costs_gbp / 1e6) * 10) / 10,
      revenueGbp: latest.revenue_gbp || fallback.accounts.revenueGbp,
      revenueDisplayM: latest.revenue_gbp ? Math.round((latest.revenue_gbp / 1e6) * 10) / 10 : fallback.accounts.revenueDisplayM,
      amortisationDisplayM: latest.amortisation_gbp ? Math.round(latest.amortisation_gbp / 1e6) : fallback.accounts.amortisationDisplayM,
      squadBookValueDisplayM: latest.squad_book_value_gbp ? Math.round(latest.squad_book_value_gbp / 1e6) : fallback.accounts.squadBookValueDisplayM
    } : fallback.accounts,
    scr: scr ? {
      ...fallback.scr,
      pct: Number(scr.scr_pct),
      season: scr.scr_season,
      asOf: scr.scr_as_of,
      href: scr.scr_source_url || fallback.scr.href,
      domesticCap: Number(scr.domestic_cap_pct) || 85,
      uefaCap: Number(scr.uefa_cap_pct) || 70
    } : fallback.scr
  };
}

async function loadRumours(clubName) {
  const active = await sbFetchSoft('rumours_with_heat', 'select=*&order=created_at.desc');
  const confirmed = await sbFetchSoft('rumours', 'select=*&status=eq.confirmed&order=created_at.desc');
  if (!active && !confirmed) {
    state.rumoursFailed = true;
    state.rumours = [];
    return;
  }
  const rows = [...(active || []), ...(confirmed || [])];
  const seen = new Set();
  state.rumours = rows.filter(r => {
    if (r.club_name !== clubName) return false;
    const id = r.id ?? `${r.player}-${r.created_at}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

async function boot() {
  const app = document.getElementById('app');
  const slug = currentSlug();
  if (!slug) {
    app.innerHTML = '<p class="empty">No club slug in the URL. Open a club from the homepage.</p>';
    return;
  }
  const [directory, fallbackWage] = await Promise.all([
    fetch('/data/club-directory.json').then(r => r.json()),
    fetch('/data/liverpool-wages.json').then(r => r.json())
  ]);
  state.directory = directory;

  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  let listed = resolveDirectoryClub(canonical, directory);

  const [complianceRows, clubRows, analyticsRows] = await Promise.all([
    sbFetchSoft('compliance_data', `season=eq.${encodeURIComponent(DISPLAY_SEASON)}&select=*`),
    sbFetchSoft('clubs', 'select=*'),
    sbFetchSoft('analytics', 'select=*')
  ]);

  const compliance = (complianceRows || []).find(r => slugify(r.club_name) === canonical || slugify(r.club_name) === slug);
  const clubRow = (clubRows || []).find(r => slugify(r.name) === canonical || slugify(r.name) === slug);
  state.compliance = compliance || null;
  state.clubRow = clubRow || null;
  state.analyticsRows = (analyticsRows || [])
    .filter(r => slugify(r.club_name) === canonical || slugify(r.club_name) === slug)
    .sort((a, b) => String(a.financial_year || '').localeCompare(String(b.financial_year || '')));
  state.analytics = state.analyticsRows[state.analyticsRows.length - 1] || null;

  const name = (listed && listed.name) || (compliance && compliance.club_name) || (clubRow && clubRow.name);
  if (!name) {
    app.innerHTML = `<p class="empty">No club page is published for “${escapeHtml(slug)}”.</p><p class="caption"><a href="/">Back to all clubs</a></p>`;
    document.title = 'Club not found · Pitch & Purse';
    return;
  }

  const europe = europeFor(canonical, directory, listed);
  const pageType = listed ? listed.page : (europe && europe !== 'unknown' ? 'full' : 'placeholder');
  const club = {
    name,
    league: (listed && listed.league) || (compliance && String(compliance.league || '').replace(/-/g, ' ')) || (clubRow && clubRow.league) || '',
    leagueSlug: (listed && listed.leagueSlug) || (compliance && compliance.league) || (clubRow && clubRow.league) || '',
    country: (listed && listed.country) || (clubRow && clubRow.country) || '',
    tier: listed && listed.tier,
    why: listed && listed.why,
    stub: listed && listed.stub,
    onHomepage: listed ? listed.onHomepage : true
  };

  document.title = `${club.name} · Pitch & Purse`;
  if (!listed && europe === 'unknown') {
    club.why = `${club.name} is on the site, but its 2026/27 European status has not been confirmed from the queued-club summary or a matched UEFA league-phase list. The page stays a placeholder until that status is sourced.`;
  }
  await loadRumours(name);
  const [standings, fixtures] = await Promise.all([
    sbFetchSoft('standings_with_clubs', `club_name=eq.${encodeURIComponent(name)}&select=rank,points,played,season,league_id&limit=1`),
    sbFetchSoft('fixtures_with_clubs', `or=(home_club_name.eq.${encodeURIComponent(name)},away_club_name.eq.${encodeURIComponent(name)})&select=kickoff_at,home_club_name,away_club_name,home_team_name,away_team_name,goals_home,goals_away&order=kickoff_at.desc&limit=5`)
  ]);
  state.standing = standings && standings[0] ? standings[0] : null;
  state.fixtures = Array.isArray(fixtures) ? fixtures : [];

  if (canonical === 'liverpool' || slug === 'liverpool') {
    const [wagesDb, contractsDb, billsDb, scrDb] = await Promise.all([
      sbFetchSoft('player_wage_sources', 'club_name=eq.Liverpool&select=*'),
      sbFetchSoft('player_contracts', 'club_name=eq.Liverpool&select=*'),
      sbFetchSoft('club_wage_bill', 'club_name=eq.Liverpool&select=*'),
      sbFetchSoft('club_squad_cost', 'club_name=eq.Liverpool&select=*')
    ]);
    const assembled = assembleWageFromSupabase(wagesDb, contractsDb, billsDb, scrDb, fallbackWage);
    if (assembled) {
      state.wage = assembled;
      state.wageOrigin = 'supabase';
    } else {
      state.wage = fallbackWage;
      state.wageOrigin = 'bundled';
    }
  }

  app.innerHTML = pageType === 'placeholder' ? renderPlaceholder(club) : renderFull(club, europe);
  bindWageControls();
}

boot().catch(() => {
  const app = document.getElementById('app');
  if (app) app.innerHTML = '<p class="empty">This club page could not be loaded.</p>';
});
