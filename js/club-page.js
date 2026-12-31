/* Club page template for /clubs/{slug}. Vanilla JS, public Supabase reads only.
   Shared helpers and the public anon key live in /js/site.js, loaded first. */
const DISPLAY_SEASON = '2025/26';
const BADGE_BASE = 'https://mypiidduemhkiumuxahv.supabase.co/storage/v1/object/public/badges';
const VALUATION_DATE = '2026-12-30';

const state = {
  directory: null,
  wage: null,
  financeSources: [],
  academy: null,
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
function feeFmt(fee) {
  if (!fee || fee.amount == null) return '—';
  const shown = fee.currency === 'EUR' ? '€' + Number(fee.amount).toFixed(2) + 'm' : bfmt(fee.amount);
  if (fee.originalCurrency === 'EUR' && fee.originalAmount != null) {
    const euros = Number(fee.originalAmount);
    const euroText = Number.isInteger(euros) ? String(euros) : String(euros);
    return shown + ' (€' + euroText + 'm)';
  }
  return shown;
}
function dateFmt(d) {
  return new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

const SRC_KEY = { salary_sport: 'ss', spotrac: 'sp', capology: 'cap' };

function wageSourceEntries(wage) {
  const sources = (wage && wage.wageSources) || {};
  return Object.keys(sources).map(key => ({ key, short: SRC_KEY[key] || key, ...(sources[key] || {}) }));
}

function vals(src) {
  if (!src) return [];
  return Object.keys(src).map(k => src[k]).filter(v => v !== undefined && v !== null && Number.isFinite(Number(v)));
}

function wageFigures(player) {
  const figures = vals(player && player.src);
  ((player && player.sources) || []).forEach(source => {
    if (source && source.weeklyK != null && Number.isFinite(Number(source.weeklyK))) figures.push(Number(source.weeklyK));
  });
  return figures;
}

const WAGE_DISAGREE_RATIO = 1.10;

function independentWageSourceKey(source, fallback) {
  const text = `${(source && source.label) || ''} ${(source && source.key) || ''} ${fallback || ''}`.toLowerCase();
  if (text.includes('capology') || fallback === 'cap') return 'capology';
  if (text.includes('salary sport') || fallback === 'ss') return 'salary_sport';
  if (text.includes('spotrac') || fallback === 'sp') return 'spotrac';
  if (text.includes('bbc')) return 'bbc';
  return (text.trim() || fallback || 'source');
}

function wageSourceCount(player) {
  const keys = new Set();
  const src = (player && player.src) || {};
  Object.keys(src).forEach(key => {
    if (src[key] != null && Number.isFinite(Number(src[key]))) keys.add(independentWageSourceKey(null, key));
  });
  ((player && player.sources) || []).forEach(source => {
    if (source && source.weeklyK != null && Number.isFinite(Number(source.weeklyK))) keys.add(independentWageSourceKey(source));
  });
  return keys.size;
}

function wageFlags(player, figures) {
  const hasWage = figures.length > 0 || (player && player.wageK != null);
  const laLiga = state.leagueSlug === 'la-liga';
  const verified = player && player.wageMarker === 'none';
  const fewSources = hasWage && (
    !!(player && player.wageUnverified)
    || (laLiga && wageSourceCount(player) < 3)
    || (!verified && !laLiga && wageSourceCount(player) < 3)
  );
  const range = player && player.wageRange;
  const disagree = !!(range && range.low != null && range.high != null && range.low !== range.high)
    || (figures.length >= 2 && Math.min(...figures) > 0 && (Math.max(...figures) / Math.min(...figures) > WAGE_DISAGREE_RATIO));
  return { fewSources, disagree, inQuestion: fewSources || disagree };
}

function wageMarkers(flags) {
  return (flags.fewSources ? '*' : '') + (flags.disagree ? '†' : '');
}

function wageInQuestion(player, figures) {
  return wageFlags(player, figures).inQuestion;
}

function sourceChip(source) {
  const label = escapeHtml(sourceChipLabel(source));
  if (source && source.href) return `<a class="chip" href="${escapeHtml(source.href)}" target="_blank" rel="noreferrer">${label}</a>`;
  return `<span class="chip">${label}</span>`;
}

function playerNote(p) {
  return p.notes || p.note || '';
}

function fileNotesRelegation(wage) {
  if (!wage) return false;
  return /relegat|championship|segunda|ligue 2|2\. bundesliga|serie b/i.test(JSON.stringify(wage));
}

function isOrangeLedger(scr) {
  const blob = `${(scr && scr.label) || ''} ${(scr && scr.href) || ''}`.toLowerCase();
  return blob.includes('orange ledger') || blob.includes('theorangeledger.com');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function archiveMonthYear(source) {
  const href = String((source && source.href) || '');
  const fromUrl = href.match(/web\.archive\.org\/web\/(\d{4})(\d{2})\d{2}/i);
  const fromAsOf = String((source && source.asOf) || '').match(/^(\d{4})-(\d{2})/);
  const parts = fromUrl || fromAsOf;
  if (!parts) return '';
  const month = MONTHS[Number(parts[2]) - 1];
  return month ? month + ' ' + parts[1] : '';
}

function sourceChipLabel(source) {
  const label = (source && source.label) || SOURCE_LABELS[source && (source.key || source.short)] || 'Source';
  const href = String((source && source.href) || '');
  const capology = source && (source.key === 'capology' || source.short === 'cap' || /capology/i.test(label));
  if (!capology || !/web\.archive\.org/i.test(href)) return label;
  const when = archiveMonthYear(source);
  return when ? label + ' · archived ' + when : label + ' · archived';
}

function filedGbp(raw, displayM) {
  if (raw != null && Number.isFinite(Number(raw))) return Number(raw);
  if (displayM != null && Number.isFinite(Number(displayM))) return Number(displayM) * 1e6;
  return null;
}

function scrMoneyBase(wage) {
  const accounts = wage && wage.accounts;
  const scr = wage && wage.scr;
  const revenue = filedGbp(accounts && accounts.revenueGbp, accounts && accounts.revenueDisplayM);
  if (revenue != null) return { gbp: revenue, label: 'filed revenue' };
  const squad = filedGbp(
    (scr && scr.squadCostGbp) ?? (accounts && accounts.squadCostGbp),
    (scr && scr.squadCostDisplayM) ?? (accounts && accounts.squadCostDisplayM)
  );
  const pct = scr && scr.pct;
  if (squad != null && pct) return { gbp: squad / (Number(pct) / 100), label: 'filed squad cost' };
  return null;
}

function headroomEstimate(roomPts, base) {
  if (!base || roomPts == null || !Number.isFinite(Number(roomPts))) return '';
  const millions = (Number(roomPts) / 100) * (base.gbp / 1e6);
  return 'estimate ' + mfmt(millions) + ' · ' + base.label;
}

function reportedRaisePct(player, wage) {
  const raw = player && (player.raisePct ?? player.raise);
  const club = wage && (wage.raisePct ?? wage.raise);
  const value = raw ?? club;
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
function median(xs) {
  const a = [...xs].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function confidence(xs, inQuestion, sourceCount) {
  if (xs.length < 2) return 'Low';
  const spread = Math.max(...xs) / Math.min(...xs);
  if (!inQuestion && sourceCount >= 3 && xs.length >= 3 && spread <= WAGE_DISAGREE_RATIO) return 'High';
  if (spread <= 1.8) return 'Medium';
  return 'Low';
}

function calculateBook(fee, valuationDate) {
  if (!fee || fee.amount == null || !fee.start || !fee.end) return { amort: null, book: null, steps: [] };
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
  return ((wage && wage.players) || []).map(p => {
    const fee = p.fee && p.fee.start && p.fee.end ? p.fee : null;
    const book = fee ? calculateBook(fee, (wage && wage.valuationDate) || VALUATION_DATE) : { amort: null, book: null, steps: [] };
    return { ...p, src: p.src || {}, fee: fee || { amount: null, extra: [] }, ...book };
  });
}

const SOURCE_LABELS = { salary_sport: 'Salary Sport', spotrac: 'Spotrac', capology: 'Capology', ss: 'Salary Sport', sp: 'Spotrac', cap: 'Capology' };

function sourceMeta(wage, key) {
  if (!key) return { label: '', href: '' };
  const fee = wage && wage.feeSources && wage.feeSources[key];
  if (fee && fee.label) return { label: fee.label, href: fee.href || '' };
  const wageSrc = wage && wage.wageSources && wage.wageSources[key];
  if (wageSrc && wageSrc.label) return { label: wageSrc.label, href: wageSrc.href || '' };
  if (SOURCE_LABELS[key]) {
    const mapped = wage && wage.wageSources && wage.wageSources[key === 'ss' ? 'salary_sport' : key === 'sp' ? 'spotrac' : key === 'cap' ? 'capology' : key];
    return { label: (mapped && mapped.label) || SOURCE_LABELS[key], href: (mapped && mapped.href) || '' };
  }
  return { label: '', href: '' };
}

function sourceCite(src, suffix) {
  if (!src || !src.label) return '';
  const label = src.label + (suffix || '');
  if (src.href && src.href !== '#') return extLink(src.href, label);
  return escapeHtml(label);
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
    const xs = wageFigures(p);
    const cons = p.wageK != null && Number.isFinite(Number(p.wageK)) ? Number(p.wageK) : (xs.length ? median(xs) : null);
    const sourceCount = wageSourceCount(p);
    const flags = wageFlags(p, xs);
    const inQuestion = flags.inQuestion;
    const annualM = cons == null ? null : (cons * 52) / 1000;
    const cost = cons == null || p.amort === null || p.amort === undefined ? null : annualM + p.amort;
    return { p, xs, cons, lo: xs.length ? Math.min(...xs) : null, hi: xs.length ? Math.max(...xs) : null, annualM, cost, conf: xs.length ? confidence(xs, inQuestion, sourceCount) : '', sourceCount, inQuestion, fewSources: flags.fewSources, disagree: flags.disagree, markers: cons == null ? '' : wageMarkers(flags) };
  });
  if (state.pos !== 'All') rows = rows.filter(x => x.p.pos === state.pos);
  if (state.expiringOnly) rows = rows.filter(x => x.p.end === 2027);
  rows.sort((a, b) => {
    if (state.sort === 'name') return String(a.p.name || '').localeCompare(String(b.p.name || ''));
    if (state.sort === 'end') return (a.p.end ?? 9999) - (b.p.end ?? 9999) || (b.cons ?? -1) - (a.cons ?? -1);
    if (state.sort === 'amort') return (b.p.amort ?? -1) - (a.p.amort ?? -1);
    if (state.sort === 'book') return (b.p.book ?? -1) - (a.p.book ?? -1);
    if (state.sort === 'cost') return (b.cost ?? -1) - (a.cost ?? -1);
    return (b.cons ?? -1) - (a.cons ?? -1);
  });
  return rows;
}

function shownWage(k) {
  if (k == null || !Number.isFinite(Number(k))) return 'not available';
  return state.period === 'Weekly' ? kfmt(k) : mfmt((k * 52) / 1000);
}

function contractEndText(p) {
  const star = p && p.endUnverified ? '*' : '';
  if (p && p.endLabel) return p.endLabel + star;
  if (p && p.end != null) return String(p.end) + star + (p.end === 2027 ? (p.name === 'Ronald Araujo' ? ' · loan ends' : ' · expiring') : '');
  return 'Gap';
}

function playerAge(p) {
  if (p && p.dob) {
    const parts = String(p.dob).split('-').map(Number);
    if (parts.length === 3 && parts.every(n => Number.isFinite(n))) {
      const now = new Date();
      let age = now.getFullYear() - parts[0];
      const month = now.getMonth() + 1;
      const day = now.getDate();
      if (month < parts[1] || (month === parts[1] && day < parts[2])) age -= 1;
      return age;
    }
  }
  return p && p.age != null ? p.age : null;
}

function loanUntilText(value) {
  if (!value) return '';
  const parsed = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(parsed.getTime())) return String(value);
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function playerSubtitle(p) {
  const bits = [];
  const age = playerAge(p);
  if (age != null) bits.push('Age ' + age);
  if (p.nationality) bits.push(p.nationality);
  if (p.loanFrom) bits.push('On loan from ' + p.loanFrom);
  if (p.loanClub) bits.push('On loan at ' + p.loanClub + (p.loanUntil ? ' until ' + loanUntilText(p.loanUntil) : ''));
  if (p.parentContractEnd) bits.push('Parent contract to ' + p.parentContractEnd);
  if (p.endLabel) bits.push(p.endLabel);
  const note = playerNote(p);
  if (note) bits.push(note);
  return bits.join(' · ');
}

function accountsCurrency(accounts) {
  return accounts && accounts.currency === 'EUR' ? '€' : '£';
}

function accountsMoney(accounts, displayM) {
  if (displayM == null) return null;
  return accountsCurrency(accounts) + displayM + 'm';
}

function comingSoon(section) {
  return '<p class="empty">' + escapeHtml(section) + ' coming soon.</p>';
}

function usesComingSoon() {
  return !!(state.wage && state.wage.emptySections === 'coming-soon');
}

function extLink(href, label) {
  return `<a href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a>`;
}

function renderWageTable() {
  const wage = state.wage;
  const rows = wageRows();
  const sourceEntries = wageSourceEntries(wage).filter(s => s.short === 'ss' || s.short === 'sp' || s.short === 'cap' || (wage.players || []).some(p => p.src && p.src[s.short] != null));
  const body = rows.map(({ p, xs, cons, lo, hi, cost, conf, markers }) => {
    const open = state.openPlayer === p.name;
    const chips = sourceEntries.map(s => p.src && p.src[s.short] != null
      ? sourceChip(s)
      : '').join('') || '<span class="gap">No wage source</span>';
    const star = markers || '';
    let detail = '';
    const raisePct = reportedRaisePct(p, wage);
    const rangeLo = p.wageRange && p.wageRange.low != null ? p.wageRange.low : lo;
    const rangeHi = p.wageRange && p.wageRange.high != null ? p.wageRange.high : hi;
    const rangeText = rangeLo == null ? 'Range not available' : rangeLo === rangeHi ? shownWage(rangeLo) : shownWage(rangeLo) + '–' + shownWage(rangeHi);
    if (open) {
      const feeSrc = sourceMeta(wage, p.fee && p.fee.source);
      const steps = (p.steps || []).map((s, i) => {
        const src = sourceMeta(wage, s.source);
        const cite = sourceCite(src);
        return `<div>${i === 0 ? 'Initial contract' : 'Extension'}: ${dateFmt(s.from)} to ${dateFmt(s.to)}, contract ending ${dateFmt(s.end)}. Opening ${bfmt(s.opening)} at ${bfmt(s.rate)}/yr; charged ${bfmt(s.charged)}; remaining ${bfmt(s.closing)}.${cite ? ' ' + cite : ''}</div>`;
      }).join('');
      const extras = ((p.fee && p.fee.extra) || []).map(k => {
        const cite = sourceCite(sourceMeta(wage, k));
        return cite ? `<div>Also: ${cite}</div>` : '';
      }).join('');
      detail = `<div class="detail-box">
        <div>${p.pos ? 'Position ' + escapeHtml(p.pos) + ' · ' : ''}range ${escapeHtml(rangeText)} · confidence ${escapeHtml(conf)}</div>
        <div>Amortisation ${p.amort == null ? 'not available' : mfmt(p.amort)} · book value ${p.book == null ? 'not available' : bfmt(p.book)}</div>
        <div>${sourceEntries.filter(s => p.src && p.src[s.short] != null).map(s => `${sourceChip(s)} ${kfmt(p.src[s.short])}/wk`).join(' ') || '<span class="gap">No wage source</span>'}</div>
        ${(p.sources || []).map(source => `<div>${source.href ? extLink(source.href, source.label || source.href) : escapeHtml(source.label || 'Source')}${source.weeklyK != null ? ' · ' + kfmt(source.weeklyK) + '/wk' : ''}</div>`).join('')}
        ${raisePct == null ? '' : `<div>+${escapeHtml(raisePct)}% raise · assumption. The wage shown stays the current wage.</div>`}
        ${playerNote(p) ? `<div>${escapeHtml(playerNote(p))}</div>` : ''}
        <div style="margin-top:6px;"><strong>Pitch &amp; Purse estimate</strong> · fee ${p.fee && p.fee.amount != null ? feeFmt(p.fee) : '—'}${feeIsUpfront(p.fee) ? ' · initial fee, excluding add-ons' : ''}${sourceCite(feeSrc, p.fee && p.fee.amount === 0 ? ' source' : ' fee report') ? ' · ' + sourceCite(feeSrc, p.fee && p.fee.amount === 0 ? ' source' : ' fee report') : ''}</div>
        ${p.fee && p.fee.amount > 0 ? steps + `<div>Book value on 30 Dec 2026 = ${feeFmt(p.fee)} − ${p.fee.currency === 'EUR' ? '€' + Number(p.fee.amount - (p.book ?? 0)).toFixed(2) + 'm' : bfmt(p.fee.amount - (p.book ?? 0))} accumulated amortisation = ${p.fee.currency === 'EUR' ? '€' + Number(p.book ?? 0).toFixed(2) + 'm' : bfmt(p.book ?? 0)}.</div>` : '<div>No transfer fee is recorded, so amortisation and book value are not estimated.</div>'}
        ${p.fee && p.fee.detail ? `<div>${escapeHtml(p.fee.detail)}</div>` : ''}
        ${extras}
        ${wage.contractEndSource && wage.contractEndSource.label ? `<div>Contract end: ${sourceCite(wage.contractEndSource)}</div>` : ''}
      </div>`;
    }
    const amortLabel = p.fee && p.fee.kind ? `Pitch &amp; Purse estimate · ${escapeHtml(p.fee.kind)}` : 'Pitch &amp; Purse estimate';
    const bookLabel = p.fee && p.fee.kind === 'Illustrative' ? 'Pitch &amp; Purse estimate · illustrative' : 'Pitch &amp; Purse estimate';
    const feeSrc = sourceMeta(wage, p.fee && p.fee.source);
    const feeAmount = p.fee && p.fee.amount != null ? p.fee.amount : null;
    return `<tr class="player-row${open ? ' open' : ''}" data-player="${escapeHtml(p.name)}">
      <td class="col-player"><div style="font-weight:600">${escapeHtml(p.name || 'Player not named')}</div><div style="font-size:11px;color:var(--subtext)">${escapeHtml(playerSubtitle(p))}</div>${detail}</td>
      <td class="col-pos">${escapeHtml(p.pos || '—')}</td>
      <td class="num col-wage"><div class="money">${shownWage(cons)}${star}</div><div class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(rangeText)}</div></td>
      <td class="num money col-range" style="color:var(--subtext2)">${escapeHtml(rangeText)}</td>
      <td class="col-sources"><div class="src-chips">${chips}</div></td>
      <td class="num col-amort"><div class="money">${p.amort == null ? 'not available' : (p.fee && p.fee.currency === 'EUR' ? '€' + Number(p.amort).toFixed(2) + 'm' : (feeAmount != null && feeAmount < 5 ? bfmt(p.amort) : mfmt(p.amort)))}</div><div style="font-size:10px;color:var(--subtext2)">${p.amort == null ? 'Fee data missing' : amortLabel}</div><div style="font-size:10px">${sourceCite(feeSrc)}</div></td>
      <td class="num col-book"><div class="money">${p.book == null ? 'not available' : (p.fee && p.fee.currency === 'EUR' ? '€' + Number(p.book).toFixed(2) + 'm' : bfmt(p.book))}</div><div style="font-size:10px;color:var(--subtext2)">${p.book == null ? 'Fee data missing' : bookLabel}</div></td>
      <td class="num col-cost">${cost === null ? '<span class="gap">Gap</span>' : `<span class="money">${mfmt(cost)}</span>`}</td>
      <td class="money col-end">${escapeHtml(contractEndText(p))}</td>
      <td class="col-conf">${escapeHtml(conf)}</td>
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
    <div class="table-wrap"><table class="wage-table">
      <thead><tr>
        <th class="col-player">Player</th><th class="col-pos">Pos</th>
        <th class="num col-wage">${state.period} wage · consensus</th>
        <th class="num col-range">${state.period} range</th>
        <th class="col-sources">Sources</th>
        <th class="num col-amort">Amort. / yr</th>
        <th class="num col-book">Book value</th>
        <th class="num col-cost">Annual club cost</th>
        <th class="col-end">Contract end</th>
        <th class="col-conf">Confidence</th>
      </tr></thead>
      <tbody>${body}</tbody>
    </table></div>
    <p class="caption" style="margin-top:10px">${rows.length} players shown. Open a row to see each stored source's weekly estimate. Consensus is the unweighted median of the wage figures present for that player, with the source range underneath, unless a corrected wage is stored. Annual = weekly × 52. Annual club cost = consensus annual wage + Pitch &amp; Purse estimated amortisation, only when fee data is present. Missing wage, amortisation or book value is shown as not available. Confidence: High only when the wage has no marker and at least 3 independent sources agree within 10%; Medium = within 1.8×; Low = wider spread or fewer than 2 sources.</p>
    ${rows.some(row => row.fewSources && row.cons != null) ? `<p class="caption">* Our best estimate, but we've found it in fewer than three sources, so we can't fully verify it yet.</p>` : ''}
    ${rows.some(row => row.disagree && row.cons != null) ? `<p class="caption">† Sources disagree by more than 10%, so we show our best-supported figure, with the full range below.</p>` : ''}
    ${rows.some(row => row.p && row.p.endUnverified) ? `<p class="caption">* Contract end not fully verified; sources differ.</p>` : ''}
    ${wageSourceEntries(wage).filter(s => !['ss','sp','cap'].includes(s.short)).map(s => `<p class="caption">${sourceCite(s)}${s.note ? ' · ' + escapeHtml(s.note) : ''}</p>`).join('')}
    ${[...new Set(rows.map(row => row.p && row.p.wageBasis).filter(Boolean))].map(note => `<p class="caption">${escapeHtml(note)}.</p>`).join('')}
    ${wage.notes ? `<p class="caption">${escapeHtml(wage.notes)}</p>` : ''}`;
}

function renderExpiryChart() {
  const players = state.wage.players || [];
  const years = [2027, 2028, 2029, 2030, 2031, 2032];
  const counts = years.map(y => players.filter(p => p.end === y).length);
  const max = Math.max(...counts, 1);
  return `<div class="label">Contracts ending by year · players in the table</div>
    <div class="bars">${years.map((y, i) => `<div class="bar-col"><span class="money" style="font-size:12px">${counts[i]}</span><div class="bar" style="height:${Math.max(4, (counts[i] / max) * 110)}px"></div><span class="money" style="font-size:12px;color:var(--subtext2)">${y}</span></div>`).join('')}</div>
    ${state.wage.contractEndSource && state.wage.contractEndSource.label ? `<p class="caption">Contract end years as reported by ${sourceCite(state.wage.contractEndSource)}.</p>` : ''}`;
}

function renderWageTrend() {
  const trend = (state.wage && state.wage.wageTrend) || [];
  if (!trend.length) return usesComingSoon() ? comingSoon('Wage-bill trend') : '<p class="empty">Wage-bill trend not yet available.</p>';
  const max = Math.max(...trend.map(d => d.staffCostsM || 0), 1);
  const source = state.wage.wageTrendSource;
  const cur = accountsCurrency(state.wage && state.wage.accounts);
  return `<div class="label">Staff costs by season · filed accounts, ${cur}m</div>
    <div class="bars">${trend.map(d => `<div class="bar-col"><span class="money" style="font-size:11px">${d.staffCostsM == null ? '—' : cur + d.staffCostsM + 'm'}</span><div class="bar" style="height:${Math.max(4, ((d.staffCostsM || 0) / max) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(d.label || d.season || '')}</span></div>`).join('')}</div>
    <p class="caption">${source && source.href ? 'Source: ' + extLink(source.href, source.label) + '. ' : ''}Staff costs cover all employees, not only players.</p>`;
}

function feeIsUpfront(fee) {
  const detail = String((fee && fee.detail) || '');
  return !!(fee && fee.amount) && /initial fee|initial £|excludes .{0,40}add-ons|excluding add-ons/i.test(detail);
}

function figureValue(figure) {
  if (!figure) return '';
  if (figure.displayText) return figure.displayText + (figure.markers || '');
  if (figure.displayM == null || figure.displayM === '') return '';
  const cur = figure.currency === 'EUR' || (state.wage && state.wage.accounts && state.wage.accounts.currency === 'EUR') ? '€' : '£';
  return cur + figure.displayM + 'm' + (figure.markers || '');
}

function figureLine(figure) {
  if (!figure) return '';
  const bits = [figure.label ? escapeHtml(figure.label) : ''];
  if (figure.href) bits.push(extLink(figure.href, figure.linkLabel || 'Filed accounts'));
  return bits.filter(Boolean).join(' · ');
}

function financeMoney(value) {
  const n = Math.round(Number(value) * 10) / 10;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const text = Number.isInteger(abs) ? String(abs) : abs.toFixed(1);
  return sign + '£' + text + 'm';
}

function normalEntity(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/\(.*?\)/g, '')
    .replace(/^the\s+/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function filedEntityLabel(entry) {
  const raw = String(entry.entity || '');
  const group = /group|consolidated|holdings|plc/i.test(raw);
  const name = raw.replace(/\s*\(.*\)\s*$/, '').trim();
  const alreadyNamedGroup = /\bgroup\b/i.test(name);
  return name + (group && !alreadyNamedGroup ? ' group accounts, ' : ' accounts, ') + (entry.period || '');
}

function conversionNote(figure) {
  return /converted at ECB|period-end rate|period end/i.test((figure && figure.note) || '') ? 'converted at period-end rate' : '';
}

function entityNote(entry, metric) {
  const raw = String(entry.entity || '');
  if (/City Football Group/i.test(raw)) return 'City Football Group is a multi-club group, so these figures are not Manchester City alone.';
  if (/Brighton & Hove Albion Holdings/i.test(raw)) return metric === 'revenue' ? 'Brighton & Hove Albion Holdings Limited revenue includes property development.' : 'These are group accounts, not the club company alone.';
  if (/includes other clubs/i.test(raw)) return 'These accounts include other clubs, so they are not club-only.';
  if (/consolidated|group|holdings|plc/i.test(raw)) return 'These are group accounts, not the club company alone.';
  return '';
}

function metricKey(metric) {
  return metric === 'wages' ? 'staffCosts' : metric;
}

function analystSourceName(row) {
  const entity = String((row && row.entity) || '').trim();
  const known = ['Swiss Ramble', 'PSRwatch', 'Kieran Maguire / Price of Football'];
  if (known.includes(entity)) return entity;
  const note = String((row && row.note) || '');
  if (/^Swiss Ramble\b/i.test(note)) return 'Swiss Ramble';
  if (/^Futebol e Neg[oó]cios\b/i.test(note)) return 'Futebol e Negócios';
  if (/^PSRwatch\b/i.test(note)) return 'PSRwatch';
  const host = String((row && row.source_url) || '');
  if (/swissramble/i.test(host)) return 'Swiss Ramble';
  if (/futebolnegocios/i.test(host)) return 'Futebol e Negócios';
  if (/psrw/i.test(host)) return 'PSRwatch';
  return entity || 'Source';
}

function missingFinanceMetrics(finance, accounts) {
  const has = (metric) => (finance.filed || []).some(f => f.metric === metric && figureValue(f))
    || (finance.analysts || []).some(f => f.metric === metric && figureValue(f))
    || (metric === 'staffCosts' && accounts && accounts.staffCostsDisplayM != null)
    || (metric === 'revenue' && accounts && accounts.revenueDisplayM != null)
    || (metric === 'amortisation' && accounts && accounts.amortisationDisplayM != null)
    || (metric === 'squadBookValue' && accounts && accounts.squadBookValueDisplayM != null);
  return [
    ['staffCosts', 'Wage bill'],
    ['revenue', 'Revenue'],
    ['amortisation', 'Amortisation'],
    ['squadBookValue', 'Squad book value'],
    ['profit_on_player_sales', 'Profit on player sales'],
    ['pretax_result', 'Pre-tax result'],
    ['impairment', 'Player impairment']
  ].filter(([metric]) => !has(metric)).map(([, title]) => title);
}

function comingSoonMetricsNote(finance, accounts) {
  if (!usesComingSoon()) return '';
  const missing = missingFinanceMetrics(finance, accounts);
  if (!missing.length) return '';
  return `<div class="coming-soon"><strong>Finance data coming soon</strong><p>${missing.map(escapeHtml).join(', ')}</p></div>`;
}

function clubFinanceRows(slug) {
  return (state.financeSources || []).filter(row => row && row.club === slug);
}

function existingFigures(accounts) {
  if (!accounts) return [];
  if (Array.isArray(accounts.figures) && accounts.figures.length) return accounts.figures.map(f => ({ ...f }));
  const label = accounts.entityLabel || '';
  const href = accounts.filingHref || '';
  const figures = [];
  if (accounts.staffCostsDisplayM != null) figures.push({ metric: 'staffCosts', displayM: accounts.staffCostsDisplayM, label, href, linkLabel: 'Filed accounts', kind: 'club', markers: '', period: accounts.period || '' });
  if (accounts.revenueDisplayM != null) figures.push({ metric: 'revenue', displayM: accounts.revenueDisplayM, label, href, linkLabel: 'Filed accounts', kind: 'club', markers: '', period: accounts.period || '' });
  if (accounts.amortisationDisplayM != null) figures.push({ metric: 'amortisation', displayM: accounts.amortisationDisplayM, label: accounts.amortisationLabel || label, href: accounts.amortisationHref || href, linkLabel: 'Filed accounts', kind: 'club', markers: '', period: accounts.period || '' });
  if (accounts.squadBookValueDisplayM != null) figures.push({ metric: 'squadBookValue', displayM: accounts.squadBookValueDisplayM, label, href, linkLabel: 'Filed accounts', kind: 'club', markers: '', period: accounts.period || '' });
  return figures;
}

function mergedFinance(accounts, slug) {
  const existing = existingFigures(accounts);
  const rows = clubFinanceRows(slug);
  const used = new Set();
  const filed = [];
  existing.forEach(figure => {
    const match = rows.find(row => row.source_type === 'filed' && metricKey(row.metric) === figure.metric && (row.period || '') === (figure.period || accounts.period || '') && normalEntity(row.entity) === normalEntity(accounts.entity));
    if (match) {
      used.add(match);
      filed.push({
        ...figure,
        markers: match.markers || '',
        href: match.source_url || figure.href,
        note: match.note || '',
        entity: match.entity,
        primary: true
      });
    } else {
      filed.push({ ...figure, primary: true });
    }
  });
  rows.filter(row => row.source_type === 'filed' && row.metric !== 'wage_revenue_ratio' && !used.has(row)).forEach(row => {
    if (row.value_gbp_m == null || Number(row.value_gbp_m) === 0) return;
    filed.push({
      metric: metricKey(row.metric),
      displayM: row.value_gbp_m,
      displayText: financeMoney(row.value_gbp_m),
      label: filedEntityLabel(row),
      period: row.period || '',
      kind: /group|consolidated|holdings|plc/i.test(row.entity || '') ? 'group' : 'club',
      markers: row.markers || '',
      href: row.source_url || '',
      linkLabel: 'Filed accounts',
      note: row.note || '',
      entity: row.entity,
      primary: false
    });
  });
  const analysts = rows.filter(row => row.source_type === 'analyst' && row.metric !== 'wage_revenue_ratio' && row.value_gbp_m != null && Number(row.value_gbp_m) !== 0).map(row => ({
    metric: metricKey(row.metric),
    displayText: financeMoney(row.value_gbp_m),
    label: row.period || '',
    markers: row.markers || '',
    href: row.source_url || '',
    linkLabel: analystSourceName(row),
    note: row.note || '',
    entity: row.entity || '',
    kind: 'analyst'
  }));
  return { filed, analysts, rows };
}

function ratioFor(accounts, slug, figure, finance) {
  if (!figure) return '';
  const same = (metric) => finance.filed.find(f => f.metric === metric && normalEntity(f.entity || accounts.entity) === normalEntity(figure.entity || accounts.entity) && (f.period || '') === (figure.period || ''));
  if (figure.primary && accounts && accounts.wageRevenuePct != null && (figure.period || '') === (accounts.period || '')) {
    const computed = clubFinanceRows(state.wage && state.wage.slug).length ? ', computed from filed figures for the same entity' : '';
    return 'Wages / revenue ' + accounts.wageRevenuePct + '%' + computed;
  }
  const wages = same('staffCosts');
  const revenue = same('revenue');
  const wageValue = wages ? Number(wages.displayM) : null;
  const revenueValue = revenue ? Number(revenue.displayM) : null;
  if (!wageValue || !revenueValue) return '';
  const pct = Math.round((wageValue / revenueValue) * 1000) / 10;
  return 'Wages / revenue ' + pct + '%, computed from filed figures for the same entity';
}

function analystBlock(metric, analysts) {
  const rows = analysts.filter(f => f.metric === metric);
  if (!rows.length) return '';
  return `<details class="finance-more"><summary>More sources</summary>${rows.map(f => `<div class="finance-analyst">${escapeHtml(figureValue(f))} · ${f.href ? extLink(f.href, f.linkLabel) : escapeHtml(f.linkLabel || 'Source')}${f.label ? ' · ' + escapeHtml(f.label) : ''}${f.note ? ' · ' + escapeHtml(f.note) : ''}</div>`).join('')}</details>`;
}

function metricTile(metric, title, finance, accounts, extraDetail) {
  const rows = finance.filed.filter(f => f.metric === metric && figureValue(f));
  if (!rows.length) {
    const analysts = finance.analysts.filter(f => f.metric === metric && figureValue(f));
    if (!analysts.length) return null;
    const primary = analysts[0];
    const converted = conversionNote(primary);
    const detail = [
      primary.href ? extLink(primary.href, primary.linkLabel || 'Source') : escapeHtml(primary.linkLabel || 'Source'),
      primary.entity ? escapeHtml(primary.entity) : '',
      primary.label ? escapeHtml(primary.label) : '',
      primary.note ? escapeHtml(primary.note) : '',
      converted ? escapeHtml(converted) : '',
      extraDetail ? escapeHtml(extraDetail) : ''
    ].filter(Boolean).join(' · ') + (analysts.length > 1 ? analystBlock(metric, analysts.slice(1)) : '');
    return { label: title, value: figureValue(primary), detail, htmlDetail: true };
  }
  const storedPeriod = (accounts && accounts.period) || '';
  const primary = rows.find(f => f.primary) || rows.find(f => (f.period || '') === storedPeriod) || rows[0];
  const others = rows.filter(f => f !== primary);
  const filedLines = others.map(f => {
    const ratio = metric === 'revenue' ? ratioFor(accounts, state.wage && state.wage.slug, f, finance) : '';
    const note = entityNote({ entity: f.entity }, metric);
    const converted = conversionNote(f);
    return `<div class="finance-source"><span class="finance-source-value">${escapeHtml(figureValue(f))}</span><span>${figureLine(f)}${ratio ? ' · ' + escapeHtml(ratio) : ''}${converted ? ' · ' + escapeHtml(converted) : ''}${note ? ' · ' + escapeHtml(note) : ''}</span></div>`;
  }).join('');
  const primaryRatio = metric === 'revenue' ? ratioFor(accounts, state.wage && state.wage.slug, primary, finance) : '';
  const primaryConverted = conversionNote(primary);
  const detail = [figureLine(primary), extraDetail, primaryRatio, primaryConverted].filter(Boolean).join(' · ') + filedLines + analystBlock(metric, finance.analysts);
  return { label: title, value: figureValue(primary), detail, htmlDetail: true };
}

function renderSquadStrip() {
  const a = state.wage && state.wage.accounts;
  const scr = state.wage && state.wage.scr;
  if (!a && !scr) return usesComingSoon() ? comingSoon('Finance data') : '<p class="empty">Wage data not yet available.</p>';
  const tiles = [];
  const finance = mergedFinance(a, state.wage && state.wage.slug);
  if (a && (a.staffCostsDisplayM != null || finance.filed.some(f => f.metric === 'staffCosts'))) {
    const yoy = a.priorStaffCostsDisplayM ? Math.round(((a.staffCostsDisplayM - a.priorStaffCostsDisplayM) / a.priorStaffCostsDisplayM) * 1000) / 10 : null;
    const tile = metricTile('staffCosts', 'Wage bill', finance, a, yoy == null ? 'Staff costs, all employees' : `Staff costs, all employees · ${yoy > 0 ? '+' : ''}${yoy}% on the prior stored season`);
    if (tile) tiles.push(tile);
  }
  if (a && (a.revenueDisplayM != null || finance.filed.some(f => f.metric === 'revenue'))) {
    const tile = metricTile('revenue', 'Revenue', finance, a, '');
    if (tile) tiles.push(tile);
  }
  if (a) {
    const amortRows = finance.filed.filter(f => f.metric === 'amortisation');
    const bookCur = a.currency === 'EUR' ? '€' : '£';
    const bookDetail = a.squadBookValueDisplayM == null ? 'Squad book value not disclosed' : 'Player registrations · squad book value ' + bookCur + a.squadBookValueDisplayM + 'm';
    if (amortRows.length) {
      const primary = amortRows.find(f => f.primary) || amortRows[0];
      const tile = metricTile('amortisation', primary.title || 'Amortisation', finance, a, bookDetail);
      if (tile) tiles.push(tile);
    } else {
      tiles.push({ label: 'Amortisation', value: 'not disclosed', detail: [a.entityLabel, bookDetail || 'Squad book value not disclosed'].filter(Boolean).join(' · ') });
    }
    [['profit_on_player_sales', 'Profit on player sales'], ['pretax_result', 'Pre-tax result'], ['impairment', 'Player impairment']].forEach(([metric, title]) => {
      const tile = metricTile(metric, title, finance, a, '');
      if (tile) tiles.push(tile);
    });
  }
  if (scr && scr.pct != null) {
    const orange = isOrangeLedger(scr);
    const detail = orange
      ? 'Third-party estimate' + (scr.href ? '' : '')
      : (scr.label || 'Estimate, not official');
    tiles.push({ label: (orange ? 'SCR · Orange Ledger · ' : 'SCR · ') + (scr.season || ''), value: scr.pct + '%', detail: orange ? 'Orange Ledger estimate, not a filed figure' : detail, href: scr.href || '', linkLabel: scr.label || 'Source' });
    ((state.wage && state.wage.scrEstimates) || []).forEach(extra => {
      tiles.push({ label: 'SCR · ' + (extra.label || 'second estimate') + ' · ' + (extra.season || ''), value: extra.pct + '%', detail: extra.note || 'Second estimate, not official', href: extra.href || '', linkLabel: extra.label || 'Source' });
    });
    const moneyBase = scrMoneyBase(state.wage);
    if (scr.domesticCap != null) {
      const room = Math.round((scr.domesticCap - scr.pct) * 10) / 10;
      const money = headroomEstimate(room, moneyBase);
      tiles.push({ label: 'Room to ' + scr.domesticCap + '% cap', value: room + ' pts', detail: scr.domesticCap + ' − ' + scr.pct + ', in ratio points' + (money ? ' · ' + money : '') });
    }
    if (scr.uefaCap != null) {
      const room = Math.round((scr.uefaCap - scr.pct) * 10) / 10;
      const money = headroomEstimate(room, moneyBase);
      tiles.push({ label: 'Room to UEFA ' + scr.uefaCap + '% cap', value: room + ' pts', detail: scr.uefaCap + ' − ' + scr.pct + ', in ratio points' + (money ? ' · ' + money : '') });
    }
  } else if (scr && scr.label) {
    tiles.push({ label: 'SCR', value: 'not disclosed', detail: scr.label, href: scr.href || '', linkLabel: 'Source' });
  }
  if (!tiles.length) return usesComingSoon() ? comingSoon('Finance data') : '<p class="empty">Wage data not yet available.</p>';
  const notes = [a && a.notes, a && a.note, a && a.currencyNote, scr && scr.note].filter(Boolean);
  const markers = finance.filed.concat(finance.analysts).map(f => f.markers || '').join('');
  const footnotes = [];
  if (markers.includes('*')) footnotes.push('* Fewer than three independent sources so far.');
  if (markers.includes('†')) footnotes.push('† Sources disagree.');
  return `<div class="strip">${tiles.map(t => `<div class="tile"><div class="label">${escapeHtml(t.label)}</div><div class="value">${escapeHtml(t.value)}</div><div class="detail">${t.htmlDetail ? (t.detail || '') : escapeHtml(t.detail)}${t.href ? (t.detail ? ' · ' : '') + extLink(t.href, t.linkLabel || 'Source') : ''}</div></div>`).join('')}</div>${comingSoonMetricsNote(finance, a)}${footnotes.map(n => `<p class="caption">${escapeHtml(n)}</p>`).join('')}${notes.map(n => `<p class="caption">${escapeHtml(n)}</p>`).join('')}`;
}

function renderRumourCost() {
  const incoming = state.rumours.filter(r => r.direction === 'in');
  const example = state.wage && state.wage.workedRumourExample;
  let live = '';
  if (state.rumoursFailed) {
    live = '<p class="empty">Stored rumours could not be loaded. The cost line below uses the approved mockup example only.</p>';
  } else if (!incoming.length) {
    live = '<p class="empty">No current rumors yet</p>';
  } else {
    live = incoming.map(r => `<div class="rumour">
      <div class="r-dir in">Incoming</div>${itemTypeBadge(r)}
      <div style="font-weight:600">${escapeHtml(r.player)}</div>
      <div class="caption">${escapeHtml(r.detail || '')}</div>
      <div class="caption">Source: ${escapeHtml(r.source || 'Not reported')} · ${escapeHtml(r.status || 'open')}</div>
      <div class="strip" style="margin-top:8px">
        <div class="tile"><div class="label">Fee</div><div class="value">—</div><div class="detail">Not reported on this rumour</div></div>
        <div class="tile"><div class="label">Wage</div><div class="value">—</div><div class="detail">Not reported on this rumour</div></div>
        <div class="tile"><div class="label">Annual club cost</div><div class="value">—</div><div class="detail">Needs a reported fee, wage and contract length</div></div>
      </div>
    </div>`).join('');
  }

  let worked = '';
  if (example && Array.isArray(example.wages) && example.wages.length) {
    const wageOpt = example.wages.find(w => w.source === state.rumourWage) || example.wages[0];
    const annualM = wageOpt && wageOpt.weeklyK != null ? (wageOpt.weeklyK * 52) / 1000 : null;
    const amortM = example.feeM != null ? example.feeM / Number(state.rumourYears) : null;
    const costM = annualM != null && amortM != null ? annualM + amortM : null;
    const filed = state.wage && state.wage.accounts && state.wage.accounts.staffCostsDisplayM;
    const impact = annualM != null && filed ? Math.round((annualM / filed) * 1000) / 10 : null;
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
        <div class="tile"><div class="label">Current wage estimate</div><div class="value">${wageOpt && wageOpt.weeklyK != null ? kfmt(wageOpt.weeklyK) + '/wk' : '—'}</div><div class="detail">${escapeHtml((wageOpt && wageOpt.detail) || 'Wage not reported')}</div></div>
        <div class="tile"><div class="label">Annual wage</div><div class="value">${annualM == null ? '—' : mfmt(annualM)}</div><div class="detail">Weekly × 52, where a weekly wage is stored</div></div>
        <div class="tile"><div class="label">Fee assumption</div><div class="value">${example.feeM == null ? '—' : mfmt(example.feeM)}</div><div class="detail">${escapeHtml(example.feeNote || 'Fee not reported')}</div></div>
        <div class="tile"><div class="label">Amortisation / yr</div><div class="value">${amortM == null ? '—' : mfmt(amortM)}</div><div class="detail">Fee ÷ ${escapeHtml(state.rumourYears)} years, before agent fees. Pitch &amp; Purse estimate.</div></div>
        <div class="tile"><div class="label">Annual club cost</div><div class="value">${costM == null ? '—' : mfmt(costM)}</div><div class="detail">Annual wage + amortisation</div></div>
        <div class="tile"><div class="label">Wage bill impact</div><div class="value">${impact == null ? '—' : '+' + impact + '%'}</div><div class="detail">${filed ? 'Annual wage vs filed staff costs £' + filed + 'm; ignores any sale' : 'Filed wage bill not published'}</div></div>
      </div>
      <p class="caption">${escapeHtml(example.note)}</p>
    </div>`;
  }
  return live + worked;
}

function itemTypeBadge(r) {
  const news = itemKind(r) === 'news';
  return `<span class="item-type ${news ? 'news' : 'rumor'}">${news ? 'NEWS' : 'RUMOR'}</span>`;
}

function rumourRow(r) {
  return `<div class="rumour" style="display:grid;grid-template-columns:1fr auto;gap:10px;">
    <div>
      <div class="r-dir ${r.direction==='in'?'in':'out'}">${r.direction==='in'?'Incoming':'Outgoing'}</div>${itemTypeBadge(r)}
      <div style="font-weight:600">${escapeHtml(r.player)}</div>
      <div class="caption">${escapeHtml(r.detail || '')}</div>
      <div class="caption">${r.stage ? 'Stage: ' + escapeHtml(r.stage) + ' · ' : ''}${sourceLink(r.source)}${r.created_at ? ' · ' + escapeHtml(String(r.created_at).slice(0,10)) : ''}</div>
    </div>
    ${rumourBadge(r)}
  </div>`;
}

function rumourColumns() {
  if (state.rumoursFailed) return '<p class="empty">Rumours could not be loaded.</p>';
  if (!state.rumours.length) return '<p class="empty">No current rumors yet</p>';
  const news = state.rumours.filter(r => itemKind(r) === 'news');
  const rumors = state.rumours.filter(r => itemKind(r) === 'rumor');
  return `<div class="cols">
      <div class="news-block"><div class="label">News</div>${news.length ? news.map(r => itemCard(r, state.directory)).join('') : '<p class="empty">No current news yet</p>'}</div>
      <div class="rumors-block"><div class="label">Rumors</div>${rumors.length ? rumors.map(r => itemCard(r, state.directory)).join('') : '<p class="empty">No current rumors yet</p>'}</div>
    </div>`;
}

function windowTracker(club) {
  const confirmed = state.rumours.filter(r => r.status === 'confirmed');
  const loans = confirmed.filter(r => /loan/i.test(`${r.detail || ''} ${r.stage || ''}`));
  const ins = confirmed.filter(r => r.direction === 'in' && !loans.includes(r));
  const outs = confirmed.filter(r => r.direction !== 'in' && !loans.includes(r));
  const targets = state.rumours.filter(r => r.direction === 'in' && r.status !== 'confirmed' && r.status !== 'denied');
  const list = (rows, empty) => rows.length ? rows.map(r => `<div class="caption">${escapeHtml(r.player)}${r.stage ? ' · ' + escapeHtml(r.stage) : ''}</div>`).join('') : `<p class="empty">${empty}</p>`;
  if (usesComingSoon() && !state.rumours.length && !state.rumoursFailed) {
    return comingSoon('January window tracker');
  }
  return `<p class="caption">${escapeHtml(windowCountdown(club.leagueSlug))}</p>
    <div class="strip">
      <div class="tile"><div class="label">Confirmed in</div><div class="value">${ins.length}</div>${list(ins, 'No confirmed arrivals stored.')}</div>
      <div class="tile"><div class="label">Confirmed out</div><div class="value">${outs.length}</div>${list(outs, 'No confirmed departures stored.')}</div>
      <div class="tile"><div class="label">Confirmed loans</div><div class="value">${loans.length}</div>${list(loans, 'No confirmed loans stored.')}</div>
      <div class="tile"><div class="label">Net spend</div><div class="value">—</div><div class="detail">Fees are not recorded on confirmed deals, so net spend is not calculated.</div></div>
    </div>
    <div style="margin-top:12px"><div class="label">Rumoured targets</div>${targets.length ? targets.map(r => `<div class="caption">${escapeHtml(r.player)}${r.stage ? ' · ' + escapeHtml(r.stage) : ''}</div>`).join('') : '<p class="empty">No open incoming rumours stored.</p>'}</div>`;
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
      <div class="tile"><div class="label">Headroom</div><div class="value" style="font-size:18px">${escapeHtml(c && c.spend_range ? c.spend_range : '—')}</div><div class="detail">${c && c.spend_range ? 'From the 2025/26 compliance figures' : 'Headroom not published'}</div></div>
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

function moneyStripHeadroom(c) {
  const scr = state.wage && state.wage.scr;
  const cap = scr && scr.pct != null ? (scr.domesticCap != null ? scr.domesticCap : scr.uefaCap) : null;
  if (scr && scr.pct != null && cap != null) {
    const room = Math.round((cap - scr.pct) * 10) / 10;
    const source = scr.href ? extLink(scr.href, scr.label || 'Source') : escapeHtml(scr.label || 'Source not listed');
    const thirdParty = isOrangeLedger(scr) ? 'third-party estimate · ' : '';
    return `<div class="tile"><div class="label">SCR headroom 2026/27</div><div class="value">${room} pts</div><div class="detail">${escapeHtml(String(cap))} − ${escapeHtml(String(scr.pct))} · ${thirdParty}${source}</div></div>`;
  }
  const premierLeague = /premier league/i.test(c.league || '');
  return `<div class="tile"><div class="label">2025/26 PSR headroom (last season)</div><div class="value" style="font-size:18px">${escapeHtml(c.spend_range || '—')}</div><div class="detail">${premierLeague ? 'Superseded by SCR from 2026/27' : escapeHtml(DISPLAY_SEASON) + ' compliance figures'}</div></div>`;
}

function moneyStrip() {
  const c = state.compliance;
  if (!c) {
    return usesComingSoon() ? comingSoon('Compliance figures') : '<p class="empty">Compliance figures for this club are not loaded. Unverified fields are left empty.</p>';
  }
  const statusCls = ['green','amber','red'].includes(c.status) ? c.status : '';
  const confidence = c.confidence || c.confidence_tier || 'Not published';
  return `<div class="strip">
    ${moneyStripHeadroom(c)}
    <div class="tile"><div class="label">Domestic limit used</div><div class="value">${c.domestic_limit_used == null ? '—' : '~' + c.domestic_limit_used + '%'}</div><div class="detail">${escapeHtml(c.compliance_framework || 'Domestic league rules')}. Premier League SCR cap is 85% from 2026/27.</div></div>
    <div class="tile"><div class="label">UEFA limit used</div><div class="value">${c.uefa_limit_used == null ? '—' : '~' + c.uefa_limit_used + '%'}</div><div class="detail">UEFA squad-cost cap: 70%</div></div>
    <div class="tile"><div class="label">Revenue</div><div class="value">${fmtRev(c.revenue)}</div><div class="detail">From the ${escapeHtml(DISPLAY_SEASON)} compliance figures</div></div>
    <div class="tile"><div class="label">Wage / revenue</div><div class="value">${escapeHtml(c.wage_ratio || '—')}</div><div class="detail">${statusCls ? `<span class="spend ${statusCls}">${escapeHtml(c.status_label || '')}</span>` : escapeHtml(c.status_label || '')}</div></div>
    <div class="tile"><div class="label">Confidence</div><div class="value" style="font-size:18px">${escapeHtml(confidence)}</div><div class="detail">${confidence === 'Not published' ? 'Not published for this club' : 'From the club compliance record'}</div></div>
  </div>`;
}

function financeBreakdown() {
  const rows = state.analyticsRows || [];
  if (!rows.length) {
    const a = state.wage && state.wage.accounts;
    if (a && (a.revenueDisplayM != null || a.staffCostsDisplayM != null)) {
      const tiles = [];
      if (a.revenueDisplayM != null) tiles.push(`<div class="tile"><div class="label">Revenue</div><div class="value">${escapeHtml(accountsMoney(a, a.revenueDisplayM))}</div></div>`);
      if (a.staffCostsDisplayM != null) tiles.push(`<div class="tile"><div class="label">Staff costs</div><div class="value">${escapeHtml(accountsMoney(a, a.staffCostsDisplayM))}</div></div>`);
      if (a.amortisationDisplayM != null) tiles.push(`<div class="tile"><div class="label">Amortisation</div><div class="value">${escapeHtml(accountsMoney(a, a.amortisationDisplayM))}</div></div>`);
      if (a.squadBookValueDisplayM != null) tiles.push(`<div class="tile"><div class="label">Squad book value</div><div class="value">${escapeHtml(accountsMoney(a, a.squadBookValueDisplayM))}</div></div>`);
      const finance = mergedFinance(a, state.wage && state.wage.slug);
      [['profit_on_player_sales', 'Profit on player sales'], ['pretax_result', 'Pre-tax result'], ['impairment', 'Player impairment']].forEach(([metric, title]) => {
        const tile = metricTile(metric, title, finance, a, '');
        if (tile) tiles.push(`<div class="tile"><div class="label">${escapeHtml(tile.label)}</div><div class="value">${escapeHtml(tile.value)}</div><div class="detail">${tile.detail || ''}</div></div>`);
      });
      const source = a.sources && a.sources[0];
      return `<div class="strip">${tiles.join('')}</div>
        <p class="caption">${escapeHtml(a.entity || 'Filed accounts')} · ${escapeHtml(a.period || a.season || '')}. Figures are filed ${a.currency === 'EUR' ? 'euro' : 'sterling'} millions.${clubFinanceRows(state.wage && state.wage.slug).length ? ' Sterling figures from the finance source rows are converted at the period-end rate and labelled on those tiles.' : ''}${source && source.href ? ' Source: ' + extLink(source.href, source.label || 'Filed accounts') + '.' : ''}</p>${comingSoonMetricsNote(finance, a)}`;
    }
    const finance = mergedFinance(a, state.wage && state.wage.slug);
    const sourced = ['staffCosts', 'revenue', 'amortisation', 'profit_on_player_sales', 'pretax_result', 'impairment'].map(metric => metricTile(metric, metric === 'staffCosts' ? 'Staff costs' : metric === 'revenue' ? 'Revenue' : metric === 'amortisation' ? 'Amortisation' : metric === 'profit_on_player_sales' ? 'Profit on player sales' : metric === 'pretax_result' ? 'Pre-tax result' : 'Player impairment', finance, a, '')).filter(Boolean);
    if (sourced.length) {
      return `<div class="strip">${sourced.map(tile => `<div class="tile"><div class="label">${escapeHtml(tile.label)}</div><div class="value">${escapeHtml(tile.value)}</div><div class="detail">${tile.detail || ''}</div></div>`).join('')}</div>${comingSoonMetricsNote(finance, a)}`;
    }
    return usesComingSoon() ? '<p class="empty">Finance data coming soon</p>' : '<p class="empty">No finance breakdown is stored for this club. Premier League finance detail currently covers the years on record.</p>';
  }
  const latest = rows[rows.length - 1];
  const cell = (label, v) => `<div class="tile"><div class="label">${label}</div><div class="value">${v == null ? '—' : '£' + v + 'm'}</div></div>`;
  const trend = rows.length > 1
    ? `<div class="bars">${rows.map(r => `<div class="bar-col"><span class="money" style="font-size:11px">${r.revenue == null ? '—' : '£' + r.revenue + 'm'}</span><div class="bar" style="height:${Math.max(4, ((r.revenue || 0) / Math.max(...rows.map(x => x.revenue || 0), 1)) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(r.financial_year || '')}</span></div>`).join('')}</div><p class="caption">Revenue trend from the club finance figures, £ millions.</p>`
    : '<p class="empty">Only one finance year is stored for this club, so a multi-year trend is not available.</p>';
  const wages = rows.some(r => r.wages != null)
    ? `<div class="bars">${rows.map(r => `<div class="bar-col"><span class="money" style="font-size:11px">${r.wages == null ? '—' : '£' + r.wages + 'm'}</span><div class="bar" style="height:${Math.max(4, ((r.wages || 0) / Math.max(...rows.map(x => x.wages || 0), 1)) * 110)}px"></div><span class="money" style="font-size:11px;color:var(--subtext2)">${escapeHtml(r.financial_year || '')}</span></div>`).join('')}</div><p class="caption">Wage figures from the club finance records, £ millions. These are not the Liverpool filed staff-cost series.</p>`
    : '<p class="empty">No wage figures are stored in the club finance records.</p>';
  return `<div class="strip">${cell('Revenue', latest.revenue)}${cell('Broadcast', latest.broadcast)}${cell('Matchday', latest.matchday)}${cell('Commercial', latest.commercial)}${cell('Wages', latest.wages)}${cell('Net transfer', latest.net_transfer)}${cell('Op. profit / loss', latest.op_profit)}${cell('Debt', latest.debt)}</div>
    <p class="caption">Latest finance year: ${escapeHtml(latest.financial_year || 'not listed')}. Figures are £ millions.</p>
    <div class="label" style="margin-top:12px">Multi-year revenue</div>${trend}
    <div class="label" style="margin-top:12px">Wage-bill trend</div>${wages}`;
}

function fixturesBlock() {
  const fixtures = state.fixtures || [];
  const standing = state.standing;
  if (!fixtures.length && !standing) {
    return '<div class="coming-soon"><strong>Fixtures coming soon</strong><p>Cached fixture tables are empty or unavailable, so no scores or kick-off times are shown.</p></div>';
  }
  const standingHtml = standing
    ? `<p class="caption">Cached standing: rank ${escapeHtml(standing.rank ?? 'not available')}, ${escapeHtml(standing.points ?? 'not available')} points, played ${escapeHtml(standing.played ?? 'not available')}.</p>`
    : '<p class="empty">No cached standing for this club.</p>';
  const fixtureHtml = fixtures.length
    ? fixtures.slice(0, 8).map(f => {
        const local = formatKickoff(f.kickoff_at);
        const score = f.goals_home == null || f.goals_away == null ? '' : ` · ${f.goals_home}–${f.goals_away}`;
        return `<div class="caption">${escapeHtml(local.day)} · ${escapeHtml(local.time)} · ${escapeHtml(f.home_club_name || f.home_team_name || '')} v ${escapeHtml(f.away_club_name || f.away_team_name || '')}${score}</div>`;
      }).join('')
    : '<p class="empty">No cached fixtures for this club.</p>';
  return standingHtml + fixtureHtml;
}

function sourcesMethod(club) {
  const wage = state.wage;
  const items = [
    'Club identity and spending figures come from the published club and compliance records where they exist.',
    'Rumours come from the stored rumour list, including confirmed deals.',
    'Finance figures come from the stored finance records where a row exists.'
  ];
  if (!wage) {
    items.push('Wage data not yet available for this club. No wage, contract or amortisation figures are invented.');
  } else {
    const a = wage.accounts;
    if (a && Array.isArray(a.sources) && a.sources.length) {
      items.push('Filed accounts: ' + a.sources.map(s => s && s.href ? extLink(s.href, s.label || s.href) : escapeHtml((s && s.label) || '')).join('; ') + '.');
    } else {
      items.push('Filed account sources are not listed for this club.');
    }
    if (wage.scr && wage.scr.pct != null && isOrangeLedger(wage.scr)) items.push('SCR: third-party estimate from ' + (wage.scr.href ? extLink(wage.scr.href, 'The Orange Ledger') : 'The Orange Ledger') + ', not a filed figure.');
    else if (wage.scr && wage.scr.href) items.push('SCR: ' + extLink(wage.scr.href, wage.scr.label || 'source') + '.');
    if (wage.notes) items.push(escapeHtml(wage.notes));
    items.push('Format adapted from Valuball\'s cost view. No Valuball data is used.');
    items.push('Per-player amortisation and book value, where shown, are Pitch & Purse straight-line estimates.');
    items.push('Wage figures on this page come from the club wage file.');
  }
  return `<ul class="method">${items.map(item => `<li>${item}</li>`).join('')}</ul>`;
}

function headerBlock(club, europe, pageType) {
  const status = state.compliance && state.compliance.status_label
    ? `<span class="status-badge ${state.compliance.status === 'green' ? 'green' : 'amber'}">${escapeHtml(state.compliance.status_label)}</span>`
    : '';
  const saved = savedClubs().includes(club.slug);
  return `<div class="club-header">
    ${crestHtml(club.name, 64, club.slug)}
    <div>
      <h1>${escapeHtml(club.name)}</h1>
      <div class="chips">
        <span class="chip">${escapeHtml(club.league || 'League not listed')}</span>
        ${club.country ? `<span class="chip">${escapeHtml(club.country)}</span>` : ''}
        ${europe === 'unknown' ? '<span class="chip">European status unknown</span>' : europe ? `<span class="chip">${escapeHtml(europe)} 2026/27</span>` : '<span class="chip">No European competition 2026/27</span>'}
        ${pageType === 'placeholder' ? '<span class="placeholder-flag">Team page coming</span>' : ''}
        ${club.stub ? '<span class="placeholder-flag">Full-page stub</span>' : ''}
        ${fileNotesRelegation(state.wage) ? '<span class="chip">Relegated 2026/27</span>' : ''}
        ${status}
        <button type="button" class="saved-btn" id="saveClubBtn">${saved ? 'Saved' : 'Save club'}</button>
      </div>
    </div>
  </div>
  <nav class="club-subnav" aria-label="Club">
    <a href="#overview" aria-current="true">Overview</a>
    <a href="#wages">Squad and contracts</a>
    <a href="#depth">Squad building</a>
    <a href="#academy">Academy</a>
    <a href="#news">News &amp; Rumors</a>
    <a href="#finance">Finance</a>
    <a href="#fixtures">Fixtures</a>
    <a href="/rules">Rules</a>
    <a href="/compare">Compare</a>
  </nav>`;
}

function clubSubnavBind(club) {
  const btn = document.getElementById('saveClubBtn');
  if (btn) btn.addEventListener('click', () => {
    const next = toggleSavedClub(club.slug);
    btn.textContent = next.includes(club.slug) ? 'Saved' : 'Save club';
  });
}

function notifyForm(club) {
  return `<div class="notify-box">
    <div style="font-weight:600">Notify me when ${escapeHtml(club.name)}'s full page is ready</div>
    <form name="notify-club-page" method="POST" data-netlify="true" netlify-honeypot="bot-field">
      <input type="hidden" name="form-name" value="notify-club-page">
      <p hidden><label>Leave blank <input name="bot-field"></label></p>
      <input type="hidden" name="club" value="${escapeHtml(club.name)}">
      <input type="hidden" name="club-slug" value="${escapeHtml(club.slug)}">
      <input type="email" name="email" required placeholder="Email address" aria-label="Email address">
      <button type="submit">Notify me</button>
    </form>
    <p class="caption">One confirmation email, and a link to unsubscribe. Used only to say when this club's page is ready.</p>
    <p class="caption" id="notifyStatus"></p>
  </div>`;
}

function bindNotifyForm() {
  const form = document.querySelector('.notify-box form');
  if (!form) return;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    fetch('/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(new FormData(form)).toString()
    }).then(() => {
      const status = document.getElementById('notifyStatus');
      if (status) status.textContent = 'Thanks. We will email you when this page is ready.';
    }).catch(() => {
      const status = document.getElementById('notifyStatus');
      if (status) status.textContent = 'The sign-up could not be sent. Please try again later.';
    });
  });
}

function depthChart() {
  const players = (state.wage && state.wage.players) || [];
  const academy = ((state.academy && state.academy.prospects) || (state.wage && (state.wage.academy || state.wage.prospects)) || []);
  const groups = [
    { id: 'ATT', label: 'Attack' },
    { id: 'MID', label: 'Midfield' },
    { id: 'DEF', label: 'Defence' },
    { id: 'GK', label: 'Goalkeeper' }
  ];
  const rumors = state.rumours.filter(r => itemKind(r) === 'rumor');
  const card = (g) => {
    const current = players.filter(p => p.pos === g.id);
    const prospects = academy.filter(a => {
      const pos = String(a.position || a.pos || '').toUpperCase();
      if (!pos) return false;
      if (g.id === 'GK') return pos.includes('GK');
      if (g.id === 'DEF') return /CB|FB|LB|RB|DEF|WB/.test(pos);
      if (g.id === 'MID') return /DM|CM|AM|MID|W/.test(pos) && !/ST|ATT/.test(pos);
      return /ST|ATT|W|AM/.test(pos);
    });
    return `<article class="pos-card">
      <div style="font-family:var(--display);font-weight:700">${escapeHtml(g.label)}</div>
      <div class="label">Current squad</div>
      ${current.length ? current.map(p => `<div class="caption"><strong>${escapeHtml(p.name)}</strong> · Age ${escapeHtml(playerAge(p) ?? '—')} · to ${escapeHtml(contractEndText(p))} · ${p.wageK != null ? kfmt(p.wageK) : 'wage not available'}${p.loanFrom || p.loanClub ? ' · loan' : ''}</div>`).join('') : '<p class="empty">No players stored in this band.</p>'}
      <div class="academy">
        <div class="label">Academy pipeline</div>
        ${prospects.length ? prospects.map(a => `<div class="prospect-card"><strong>${escapeHtml(a.name)}</strong> <span class="scout-estimate">Scout estimate</span><div class="caption">${escapeHtml(a.level || a.note || '')}</div></div>`).join('') : '<p class="empty">Academy data coming in a later update. Projected timelines will be labelled Scout estimate.</p>'}
      </div>
    </article>`;
  };
  const tableRows = groups.map(g => {
    const current = players.filter(p => p.pos === g.id);
    return `<tr><td>${escapeHtml(g.label)}</td><td>${current.map(p => escapeHtml(p.name)).join(', ') || '—'}</td><td>${rumors.filter(r => true).slice(0, 0).length ? '' : ''}${current.length}</td></tr>`;
  }).join('');
  return `<div class="pitch">
      <div class="pitch-row cols-1">${card(groups[0])}</div>
      <div class="pitch-row cols-1">${card(groups[1])}</div>
      <div class="pitch-row cols-1">${card(groups[2])}</div>
      <div class="pitch-row cols-1">${card(groups[3])}</div>
    </div>
    <div class="pos-table-wrap table-wrap"><table class="pos-table"><thead><tr><th>Position</th><th>Current squad</th><th>Count</th></tr></thead><tbody>${tableRows}</tbody></table></div>
    <div class="rumors-block" style="margin-top:12px"><h2>Rumoured targets</h2>${rumors.length ? rumors.map(r => itemCard(r, state.directory)).join('') : '<p class="empty">No rumoured targets stored. Denied rumors stay listed and marked Denied when they exist.</p>'}</div>`;
}

function scrEstimatesBlock() {
  const estimates = [];
  const scr = state.wage && state.wage.scr;
  if (scr && scr.pct != null) estimates.push(scr);
  ((state.wage && state.wage.scrEstimates) || []).forEach(row => estimates.push(row));
  if (!estimates.length) return '';
  return `<div class="strip">${estimates.map(row => {
    const over = row.uefaCap != null && row.pct > row.uefaCap;
    const tight = row.uefaCap != null && (row.uefaCap - row.pct) <= 5;
    return `<div class="tile"><div class="label">SCR estimate · ${escapeHtml(row.label || 'Estimate')}</div><div class="value">${escapeHtml(String(row.pct))}%</div><div class="detail">${escapeHtml(row.season || '')} · not official</div>${over || tight ? `<div class="pill finance-warn">${over ? 'Over cap · estimate only' : 'Tight'}</div>` : '<div class="pill finance-ok">Comfortable</div>'}</div>`;
  }).join('')}</div>`;
}

function academyValue(value) {
  return value == null || value === '' ? 'not assessed' : String(value);
}

function renderAcademy() {
  const academy = state.academy;
  if (!academy) return '';
  const byName = {};
  (academy.prospects || []).forEach(prospect => { byName[prospect.name] = prospect; });
  const groups = (academy.groups || []).map(group => {
    const cards = (group.prospects || []).map(name => {
      const prospect = byName[name] || { name };
      return `<article class="prospect-card">
        <h4 class="prospect-name">${escapeHtml(prospect.name || 'not assessed')}</h4>
        <p class="scout-estimate">Scout estimate</p>
        <p class="prospect-meta">${escapeHtml(academyValue(prospect.position))} · ${escapeHtml(academyValue(prospect.age))}</p>
        <dl class="prospect-ratings">
          <div><dt>Current Level</dt><dd>${escapeHtml(academyValue(prospect.currentLevel))}</dd></div>
          <div><dt>Ceiling</dt><dd>${escapeHtml(academyValue(prospect.ceiling))}</dd></div>
          <div><dt>Readiness</dt><dd>${escapeHtml(academyValue(prospect.readiness))}</dd></div>
        </dl>
        <p class="prospect-timeline"><span class="label">Expected timeline</span> ${escapeHtml(academyValue(prospect.timeline))}</p>
        <p class="prospect-level">${escapeHtml(academyValue(prospect.currentLevelText))}</p>
      </article>`;
    }).join('');
    return `<section class="academy-group">
      <h3>${escapeHtml(group.position || 'Prospects')}</h3>
      ${group.note ? `<p class="caption">${escapeHtml(group.note)}</p>` : ''}
      ${cards ? `<div class="prospect-grid">${cards}</div>` : '<p class="empty">not assessed</p>'}
    </section>`;
  }).join('');
  const pathway = (academy.pathway || []).map(section => `<section class="pathway-block">
      <h3>${escapeHtml(section.title || 'Pathway history')}</h3>
      <ul class="pathway-list">${(section.items || []).map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
    </section>`).join('');
  return `<section class="module academy" id="academy">
    <h2>Academy</h2>
    <p class="scout-estimate">Scout estimate</p>
    <p class="caption academy-method-note">Current Level, Ceiling, Readiness and timelines are Pitch &amp; Purse scout estimates, not reported facts. <a href="${escapeHtml(academy.methodHref || '/academy-method.html')}">Academy method</a>. Report date: ${escapeHtml(academyValue(academy.reportDate))}.</p>
    <p class="caption">${escapeHtml(academyValue(academy.academy))}</p>
    <div class="academy-prospects">
      <h3>Top prospects</h3>
      ${groups || '<p class="empty">not assessed</p>'}
    </div>
    <div class="academy-pathway">
      <h3>Pathway history</h3>
      ${pathway || '<p class="empty">not assessed</p>'}
    </div>
  </section>`;
}

function renderFull(club, europe) {
  const hasPlayers = !!(state.wage && Array.isArray(state.wage.players) && state.wage.players.length);
  const wageBlock = `
    <section class="module" id="squad-cost"><h2>Squad cost summary</h2>${state.wage ? renderSquadStrip() : (usesComingSoon() ? comingSoon('Squad cost summary') : '<p class="empty">Wage data not yet available.</p>')}</section>
    <section class="module" id="wages"><h2>Squad and contracts</h2>${hasPlayers ? '<p class="caption">Market estimates, each labelled by source. Open a row for the source breakdown. Amortisation and book value are Pitch &amp; Purse straight-line estimates.</p><div id="wageTable">' + renderWageTable() + '</div>' : (usesComingSoon() ? comingSoon('Squad and contracts') : '<p class="empty">Wage data not yet available.</p>')}</section>
    <section class="module" id="charts"><h2>Contracts and wage-bill trend</h2>${hasPlayers || (state.wage && state.wage.wageTrend && state.wage.wageTrend.length) ? '<div class="charts"><div>' + (hasPlayers ? renderExpiryChart() : (usesComingSoon() ? comingSoon('Contract data') : '<p class="empty">Contract data not yet available.</p>')) + '</div><div>' + renderWageTrend() + '</div></div>' : (usesComingSoon() ? comingSoon('Contracts and wage-bill trend') : '<p class="empty">Wage data not yet available.</p>')}</section>
  `;
  return `${headerBlock(club, europe, 'full')}
    <section class="module" id="overview"><h2>Money strip</h2>${moneyStrip()}${scrEstimatesBlock()}</section>
    <section class="module"><h2>January window tracker</h2>${windowTracker(club)}</section>
    <section class="module" id="news"><h2>News &amp; rumors</h2>${rumourColumns()}</section>
    <section class="module" id="depth"><h2>Squad building</h2><p class="caption">Desktop shows a pitch depth chart. Phones show a position table. Academy figures, when present, are labelled Scout estimate.</p>${depthChart()}</section>
    <section class="module"><h2>Can they afford it?</h2><p class="caption">Fee and wages are used only when a rumour reports them. Otherwise the page says not reported. SCR after a deal is not calculated without those figures.</p><div id="affordBlock">${affordBlock()}</div>    <div id="rumourCost" style="margin-top:14px">${renderRumourCost()}</div></section>
    ${wageBlock}
    ${renderAcademy()}
    <section class="module" id="finance"><h2>Finance breakdown</h2>${financeBreakdown()}${state.wage && state.wage.wageTrend && state.wage.wageTrend.length ? '<div style="margin-top:14px">' + renderWageTrend() + '</div>' : ''}</section>
    <section class="module" id="fixtures"><h2>Fixtures and standing</h2>${fixturesBlock()}</section>
    <section class="module"><h2>Regulation notes</h2><p class="caption">${state.compliance ? escapeHtml(state.compliance.verdict || 'No verdict published.') : 'No compliance figures are stored for this club.'}</p><p class="caption">${europe && europe !== 'unknown' ? 'This club is in ' + escapeHtml(europe) + ' in 2026/27, so UEFA’s 70% squad-cost limit applies alongside the domestic framework. ' : europe === 'unknown' ? 'European status for this club is unknown, so UEFA applicability is not stated. ' : 'This club is not recorded in a 2026/27 UEFA league phase. '}Displayed compliance figures are from ${DISPLAY_SEASON}. <a href="/rules">SCR and UEFA explainer</a>.</p></section>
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
    <section class="module"><h2>Why this page is a placeholder</h2><p class="caption">${escapeHtml(why)} A full page unlocks when the club is in a UEFA club competition. News and rumors involving ${escapeHtml(club.name)} still appear on News &amp; Rumors.</p>${notifyForm(club)}</section>
    <section class="module"><h2>News and rumors involving this club</h2>${rumourColumns()}</section>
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
  const latest = (billRows || []).slice().sort((a, b) => String(b.season || '').localeCompare(String(a.season || '')))[0] || null;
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
  const wanted = slugify(clubName);
  const wantedMapped = (state.directory && state.directory.aliases && state.directory.aliases[wanted]) || wanted;
  state.rumours = filterCurrentRumours(rows, state.directory).filter(r => {
    const raw = slugify(r.club_name);
    const mapped = (state.directory && state.directory.aliases && state.directory.aliases[raw]) || raw;
    if (r.club_name !== clubName && mapped !== wantedMapped && raw !== wanted) return false;
    const id = r.id ?? `${r.player}-${r.created_at}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function renderOutOfScope(club) {
  const name = (club && club.name) || 'This club';
  return `<div class="club-header"><div>
      <h1>Not in this season's top flight</h1>
      <p class="caption">${escapeHtml(name)} is not covered for 2026/27. This club is not in a current top-five league on this site.</p>
      <p><a href="/clubs">Back to clubs</a></p>
    </div></div>`;
}

async function boot() {
  const app = document.getElementById('app');
  const slug = currentSlug();
  if (!slug) {
    app.innerHTML = '<p class="empty">No club slug in the URL. Open a club from the homepage.</p>';
    return;
  }
  const directory = await fetch('/data/club-directory.json').then(r => r.json()).catch(() => ({ clubs: [], aliases: {} }));
  state.directory = directory;
  state.leagueSlug = '';

  const canonical = (directory.aliases && directory.aliases[slug]) || slug;
  let listed = resolveDirectoryClub(canonical, directory);
  const blocked = outOfScopeClub(canonical, directory) || outOfScopeClub(slug, directory);

  const [complianceRows, clubRows, analyticsRows] = await Promise.all([
    sbFetchSoft('compliance_data', `season=eq.${encodeURIComponent(DISPLAY_SEASON)}&select=*`),
    sbFetchSoft('clubs', 'select=*'),
    sbFetchSoft('analytics', 'select=*')
  ]);

  const matchesSlug = (name) => {
    const raw = slugify(name);
    const mapped = (directory.aliases && directory.aliases[raw]) || raw;
    return raw === slug || raw === canonical || mapped === slug || mapped === canonical;
  };
  const compliance = (complianceRows || []).find(r => matchesSlug(r.club_name));
  const clubRow = (clubRows || []).find(r => matchesSlug(r.name));
  state.compliance = compliance || null;
  state.clubRow = clubRow || null;
  state.analyticsRows = (analyticsRows || [])
    .filter(r => matchesSlug(r.club_name))
    .sort((a, b) => String(a.financial_year || '').localeCompare(String(b.financial_year || '')));
  state.analytics = state.analyticsRows[state.analyticsRows.length - 1] || null;

  if (blocked || (!listed && (compliance || clubRow))) {
    const blockedClub = blocked || { name: (compliance && compliance.club_name) || (clubRow && clubRow.name) || slug };
    await loadCrestConfig();
    mountHeader('clubs');
    mountBreadcrumbs([{ label: 'Home', href: '/' }, { label: 'Clubs', href: '/clubs' }, { label: blockedClub.name || 'Club' }]);
    document.title = 'Not in this season\'s top flight · Pitch & Purse';
    app.innerHTML = renderOutOfScope(blockedClub);
    return;
  }

  const name = (listed && listed.name) || (compliance && compliance.club_name) || (clubRow && clubRow.name);
  if (!name) {
    app.innerHTML = `<p class="empty">No club page is published for “${escapeHtml(slug)}”.</p><p class="caption"><a href="/clubs">Back to clubs</a></p>`;
    document.title = 'Club not found · Pitch & Purse';
    return;
  }

  const europe = europeFor(canonical, directory, listed);
  const pageType = (listed && listed.page === 'placeholder') ? 'placeholder' : ((listed && listed.page === 'full') ? 'full' : 'placeholder');
  const club = {
    slug: canonical,
    name,
    league: (listed && listed.league) || (compliance && String(compliance.league || '').replace(/-/g, ' ')) || (clubRow && clubRow.league) || '',
    leagueSlug: (listed && listed.leagueSlug) || (compliance && compliance.league) || (clubRow && clubRow.league) || '',
    country: (listed && listed.country) || (clubRow && clubRow.country) || '',
    tier: listed && listed.tier,
    why: listed && listed.why,
    stub: listed && listed.stub,
    onHomepage: listed ? listed.onHomepage : true
  };
  state.leagueSlug = club.leagueSlug;

  document.title = `${club.name} · Pitch & Purse`;
  await loadRumours(name);
  const [standings, fixtures] = await Promise.all([
    sbFetchSoft('standings_with_clubs', `club_name=eq.${encodeURIComponent(name)}&select=rank,points,played,season,league_id&limit=1`),
    sbFetchSoft('fixtures_with_clubs', `or=(home_club_name.eq.${encodeURIComponent(name)},away_club_name.eq.${encodeURIComponent(name)})&select=kickoff_at,home_club_name,away_club_name,home_team_name,away_team_name,goals_home,goals_away&order=kickoff_at.desc&limit=5`)
  ]);
  state.standing = standings && standings[0] ? standings[0] : null;
  state.fixtures = Array.isArray(fixtures) ? fixtures : [];

  if (!state.financeSources.length) {
    state.financeSources = await fetch('/data/finance-sources.json').then(r => r.ok ? r.json() : []).catch(() => []);
  }
  let clubJson = null;
  try {
    const res = await fetch('/data/clubs/' + encodeURIComponent(canonical) + '.json');
    if (res.ok) clubJson = await res.json();
    else if (canonical !== slug) {
      const alt = await fetch('/data/clubs/' + encodeURIComponent(slug) + '.json');
      if (alt.ok) clubJson = await alt.json();
    }
  } catch (err) {
    clubJson = null;
  }
  state.academy = null;
  if (pageType === 'full') {
    try {
      const academyRes = await fetch('/data/academy/' + encodeURIComponent(canonical) + '.json');
      if (academyRes.ok) state.academy = await academyRes.json();
    } catch (err) {
      state.academy = null;
    }
  }
  const clubNameForWages = name;
  const [wagesDb, contractsDb, billsDb, scrDb] = await Promise.all([
    sbFetchSoft('player_wage_sources', `club_name=eq.${encodeURIComponent(clubNameForWages)}&select=*`),
    sbFetchSoft('player_contracts', `club_name=eq.${encodeURIComponent(clubNameForWages)}&select=*`),
    sbFetchSoft('club_wage_bill', `club_name=eq.${encodeURIComponent(clubNameForWages)}&select=*`),
    sbFetchSoft('club_squad_cost', `club_name=eq.${encodeURIComponent(clubNameForWages)}&select=*`)
  ]);
  const assembled = clubJson ? assembleWageFromSupabase(wagesDb, contractsDb, billsDb, scrDb, clubJson) : null;
  if (assembled) {
    state.wage = assembled;
    state.wageOrigin = 'supabase';
  } else if (clubJson) {
    state.wage = clubJson;
    state.wageOrigin = 'bundled';
  } else {
    state.wage = null;
    state.wageOrigin = 'missing';
  }

  await loadCrestConfig();
  mountHeader('clubs');
  mountBreadcrumbs([{ label: 'Home', href: '/' }, { label: 'Clubs', href: '/clubs' }, { label: club.league || 'League', href: '/clubs' }, { label: club.name }]);
  app.innerHTML = pageType === 'placeholder' ? renderPlaceholder(club) : renderFull(club, europe);
  bindWageControls();
  clubSubnavBind(club);
  bindNotifyForm();
}

boot().catch(() => {
  const app = document.getElementById('app');
  if (app) app.innerHTML = '<p class="empty">This club page could not be loaded.</p>';
});
