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
            ${crestHtml(c.name, 40, c.slug)}
            <span>${escapeHtml(c.name)}
            <span class="meta">${escapeHtml(europeLabel(c.europe))} · ${c.page === 'placeholder' ? 'Team page coming' : 'Full page'}</span></span>
          </a>`).join('')}
      </div>
    </section>`).join('');
}

const LEAGUE_NAMES = {
  'premier-league': 'Premier League',
  championship: 'Championship',
  bundesliga: 'Bundesliga',
  'bundesliga-2': '2. Bundesliga',
  'la-liga': 'La Liga',
  'la-liga-2': 'Segunda División',
  'ligue-1': 'Ligue 1',
  'ligue-2': 'Ligue 2',
  'serie-a': 'Serie A',
  'serie-b': 'Serie B',
  'primeira-liga': 'Primeira Liga'
};

function leagueFromClubFile(club) {
  const hrefs = [];
  Object.values((club && club.wageSources) || {}).forEach(src => { if (src && src.href) hrefs.push(src.href); });
  if (club && club.wageTrendSource && club.wageTrendSource.href) hrefs.push(club.wageTrendSource.href);
  const match = hrefs.join(' ').match(/\/football\/([^/]+)\//);
  return match ? (LEAGUE_NAMES[match[1]] || leagueLabel(match[1])) : 'League not listed';
}

async function clubsFromFiles(directory) {
  const listed = directory.clubs || [];
  const files = await Promise.all([
    '1-fc-heidenheim','1-fc-koln','1-fc-union-berlin','alaves','angers','arsenal','as-roma','aston-villa','atalanta','athletic-bilbao','atletico-madrid','auxerre','barcelona','bayer-leverkusen','bayern-munich','benfica','bologna','borussia-dortmund','borussia-monchengladbach','bournemouth','braga','brentford','brest','brighton','burnley','cagliari','celta-vigo','chelsea','como','cremonese','crystal-palace','eintracht-frankfurt','elche','espanyol','everton','fc-augsburg','fc-st-pauli','fiorentina','fulham','genoa','getafe','girona','hamburger-sv','hellas-verona','inter','juventus','le-havre','lecce','leeds-united','lens','levante','lille','liverpool','lorient','lyon','mainz-05','mallorca','manchester-city','manchester-united','marseille','metz','milan','monaco','nantes','napoli','newcastle','nice','nottingham-forest','osasuna','oviedo','paris-fc','paris-saint-germain','parma','pisa','porto','rayo-vallecano','rb-leipzig','real-betis','real-madrid','real-sociedad','rennes','sassuolo','sc-freiburg','sevilla','sporting-cp','ss-lazio','strasbourg','sunderland','torino','tottenham','toulouse','tsg-1899-hoffenheim','udinese','valencia','vfb-stuttgart','vfl-wolfsburg','villarreal','werder-bremen','west-ham','wolves'
  ].map(async slug => {
    const res = await fetch('/data/clubs/' + slug + '.json');
    if (!res.ok) return null;
    const club = await res.json();
    const canonical = club.slug || slug;
    const listedClub = listed.find(c => c.slug === canonical) || listed.find(c => c.slug === slug) || null;
    return {
      slug: (listedClub && listedClub.slug) || slug,
      name: (listedClub && listedClub.name) || club.clubName || canonical,
      league: (listedClub && listedClub.league) || leagueFromClubFile(club),
      europe: resolveEurope((listedClub && listedClub.slug) || slug, directory, listedClub),
      page: (listedClub && listedClub.page) || 'full'
    };
  }));
  return files.filter(Boolean);
}

function clubsFromCompliance(compliance, directory) {
  return compliance.map(row => {
    const slug = slugify(row.club_name);
    const canonical = (directory.aliases && directory.aliases[slug]) || slug;
    const listed = (directory.clubs || []).find(c => c.slug === canonical) || null;
    return {
      slug: canonical,
      name: row.club_name,
      league: leagueLabel(row.league),
      europe: resolveEurope(canonical, directory, listed),
      page: (listed && listed.page) || 'full'
    };
  });
}

function mergeDirectoryFullClubs(directory) {
  const seen = new Set(clubs.map(c => c.slug));
  (directory.clubs || []).forEach(c => {
    if (seen.has(c.slug)) return;
    clubs.push({
      slug: c.slug,
      name: c.name,
      league: c.league,
      europe: resolveEurope(c.slug, directory, c),
      page: c.page || 'full'
    });
    seen.add(c.slug);
  });
}

async function boot() {
  await loadCrestConfig();
  const directory = await fetch('/data/club-directory.json').then(r => r.json()).catch(() => ({ clubs: [], aliases: {}, europeBySlug: {} }));
  const compliance = await sbFetchSoft('compliance_data', 'season=eq.2025%2F26&select=club_name,league');
  if (Array.isArray(compliance) && compliance.length) {
    clubs = clubsFromCompliance(compliance, directory);
    if (clubs.length < 96) {
      const local = await clubsFromFiles(directory);
      const seen = new Set(clubs.map(c => c.slug));
      local.forEach(club => { if (!seen.has(club.slug)) clubs.push(club); });
    }
  } else {
    clubs = await clubsFromFiles(directory);
  }
  mergeDirectoryFullClubs(directory);
  if (!clubs.length) {
    document.getElementById('clubIndex').innerHTML = '<p class="empty">The club list could not be loaded.</p>';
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
