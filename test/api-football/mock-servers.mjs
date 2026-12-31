
// Local mock of API-Football + Supabase PostgREST. No real network, no real keys.
import http from "node:http";

const tables = {
  sync_state: [
    { key: "lock", value: { until: null, run_id: null } },
    { key: "last_call", value: { at: null } },
    { key: "paused", value: { paused: false } },
  ],
  sync_log: [],
  fixtures: [],
  fixture_details: [],
  standings: [],
  injuries: [],
  team_map: [],
};
const PK = {
  sync_state: ["key"], sync_log: ["id"], fixtures: ["fixture_id"], fixture_details: ["fixture_id"],
  standings: ["league_id", "season", "group_name", "team_id"],
  injuries: ["league_id", "season", "fixture_id", "team_id", "player_id"],
  team_map: ["api_team_id"],
};
let logId = 1;
export const apiCalls = [];
export const state = { force429Once: false, planError: false };

function team(id, name) { return { id, name, logo: "logo" + id }; }
function fixture(id, league, season, date, status, h, a) {
  return {
    fixture: { id, referee: null, timezone: "UTC", date, timestamp: Date.parse(date) / 1000, venue: { id: 1, name: "Ground", city: "City" }, status: { long: status, short: status, elapsed: 90 } },
    league: { id: league, name: "L" + league, country: "X", season, round: "Regular Season - 1" },
    teams: { home: { ...team(...h), winner: true }, away: { ...team(...a), winner: false } },
    goals: { home: 2, away: 1 },
    score: { halftime: { home: 1, away: 0 }, fulltime: { home: 2, away: 1 }, extratime: { home: null, away: null }, penalty: { home: null, away: null } },
  };
}

function apiResponse(path, q) {
  if (path === "/fixtures" && q.get("date")) {
    const d = q.get("date");
    const resp = [
      fixture(1001, 39, 2024, d + "T15:00:00+00:00", "FT", [42, "Arsenal"], [47, "Tottenham"]),
      fixture(1002, 39, 2024, d + "T17:30:00+00:00", "FT", [40, "Liverpool"], [45, "Everton"]),
      fixture(1003, 140, 2024, d + "T20:00:00+00:00", "NS", [541, "Real Madrid"], [543, "Real Betis"]),
      fixture(1004, 78, 2024, d + "T14:30:00+00:00", "FT", [157, "Bayern Munich"], [165, "Borussia Dortmund"]),
      fixture(1005, 2, 2024, d + "T20:00:00+00:00", "FT", [541, "Real Madrid"], [50, "Manchester City"]),
      fixture(1099, 40, 2024, d + "T15:00:00+00:00", "FT", [60, "Untracked"], [61, "Other"]), // Championship, filtered out
      fixture(1098, 39, 2023, d + "T15:00:00+00:00", "FT", [42, "Arsenal"], [47, "Tottenham"]), // wrong season
      fixture(1100, 94, 2024, d + "T19:00:00+00:00", "FT", [228, "Sporting CP"], [211, "Benfica"]),
      fixture(1101, 141, 2024, d + "T19:00:00+00:00", "FT", [901, "Excluded 1"], [902, "Excluded 2"]), // Segunda División
      fixture(1102, 62, 2024, d + "T19:00:00+00:00", "FT", [903, "Excluded 3"], [904, "Excluded 4"]), // Ligue 2
      fixture(1103, 41, 2024, d + "T19:00:00+00:00", "FT", [905, "Excluded 5"], [906, "Excluded 6"]), // League One
      fixture(1104, 88, 2024, d + "T19:00:00+00:00", "FT", [907, "Excluded 7"], [908, "Excluded 8"]), // Eredivisie
      fixture(1105, 179, 2024, d + "T19:00:00+00:00", "FT", [909, "Excluded 9"], [910, "Excluded 10"]), // Scottish Premiership
    ];
    // make ids unique per date
    const off = Number(d.replace(/-/g, "")) % 1000;
    resp.forEach((f) => (f.fixture.id = (Number(d.replace(/-/g, "")) * 10000) + f.fixture.id));
    return { get: "fixtures", parameters: {}, errors: [], results: resp.length, paging: { current: 1, total: 1 }, response: resp };
  }
  if (path === "/fixtures" && q.get("ids")) {
    const ids = q.get("ids").split("-").map(Number);
    if (ids.length > 20) return { errors: { ids: "Maximum of 20 fixtures ids" }, results: 0, response: [] };
    const resp = ids.map((id) => {
      const base = tables.fixtures.find((f) => f.fixture_id === id);
      const raw = base ? base.raw : fixture(id, 39, 2024, "2024-12-14T15:00:00+00:00", "FT", [1, "A"], [2, "B"]);
      return { ...raw, events: [{ type: "Goal" }], lineups: [{ formation: "4-3-3" }], statistics: [], players: [] };
    });
    return { errors: [], results: resp.length, paging: { current: 1, total: 1 }, response: resp };
  }
  if (path === "/standings") {
    const league = Number(q.get("league"));
    const rows = [1, 2, 3].map((r) => ({ rank: r, team: team(league * 100 + r, "Team" + r), points: 30 - r, goalsDiff: 10 - r, group: "G", form: "WWDLW", status: "same", description: null, all: { played: 15, win: 9, draw: 2, lose: 4, goals: { for: 30, against: 20 } }, home: {}, away: {}, update: "2024-12-14T00:00:00+00:00" }));
    const groups = league === 2 ? [rows, rows.map((x) => ({ ...x, team: team(x.team.id + 50, x.team.name + "b"), group: "H" }))] : [rows];
    return { errors: [], results: 1, paging: { current: 1, total: 1 }, response: [{ league: { id: league, season: Number(q.get("season")), standings: groups } }] };
  }
  if (path === "/injuries") {
    const league = Number(q.get("league"));
    const mk = (p, f) => ({ player: { id: p, name: "P" + p, photo: "", type: "Missing Fixture", reason: "Knee" }, team: team(league * 100 + 1, "Team1"), fixture: { id: f, date: "2024-12-15T15:00:00+00:00" }, league: { id: league, season: 2024 } });
    return { errors: [], results: 3, paging: { current: 1, total: 1 }, response: [mk(1, 5001), mk(2, 5001), mk(1, 5001)] };
  }
  return { errors: { endpoint: "unknown" }, results: 0, response: [] };
}

function matchFilter(row, key, expr) {
  const [op, ...rest] = expr.split(".");
  const val = rest.join(".");
  const v = row[key];
  switch (op) {
    case "eq": return String(v) === val;
    case "is": return val === "null" ? v == null : String(v) === val;
    case "gte": return new Date(v) >= new Date(val) || String(v) >= val;
    case "lt": return new Date(v) < new Date(val);
    case "in": return val.replace(/[()]/g, "").split(",").includes(String(v));
    default: throw new Error("unsupported op " + expr);
  }
}
function query(table, params) {
  let rows = tables[table].slice();
  for (const [k, v] of params) {
    if (["select", "order", "limit", "on_conflict"].includes(k)) continue;
    rows = rows.filter((r) => matchFilter(r, k, v));
  }
  const order = params.get("order");
  if (order) {
    const [col, dir] = order.split(".");
    rows.sort((a, b) => (a[col] > b[col] ? 1 : a[col] < b[col] ? -1 : 0) * (dir === "desc" ? -1 : 1));
  }
  const limit = params.get("limit");
  if (limit) rows = rows.slice(0, Number(limit));
  return rows;
}

function readBody(req) {
  return new Promise((resolve) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => resolve(b ? JSON.parse(b) : null)); });
}

export function startMocks() {
  const api = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    apiCalls.push({ path: u.pathname, q: u.search, t: Date.now(), key: req.headers["x-apisports-key"] });
    const headers = { "content-type": "application/json", "x-ratelimit-requests-remaining": String(100 - apiCalls.length), "x-ratelimit-remaining": "8" };
    if (state.force429Once) { state.force429Once = false; res.writeHead(429, headers); res.end(JSON.stringify({ errors: { rateLimit: "Too many requests" }, response: [] })); return; }
    if (state.planError) { res.writeHead(200, { "content-type": "application/json" }); res.end(JSON.stringify({ errors: { plan: "Free plans do not have access to this season" }, results: 0, response: [] })); return; }
    res.writeHead(200, headers);
    res.end(JSON.stringify(apiResponse(u.pathname, u.searchParams)));
  });
  const sb = http.createServer(async (req, res) => {
    const u = new URL(req.url, "http://x");
    const p = u.searchParams;
    const send = (code, body, h = {}) => { res.writeHead(code, { "content-type": "application/json", ...h }); res.end(body === undefined ? "" : JSON.stringify(body)); };
    if (u.pathname.startsWith("/rest/v1/rpc/")) {
      const fn = u.pathname.split("/").pop();
      const args = await readBody(req);
      const lock = tables.sync_state.find((r) => r.key === "lock");
      if (fn === "af_try_lock") {
        const until = lock.value.until ? Date.parse(lock.value.until) : 0;
        if (until && until > Date.now()) return send(200, false);
        lock.value = { until: new Date(Date.now() + args.p_seconds * 1000).toISOString(), run_id: args.p_run };
        return send(200, true);
      }
      if (fn === "af_unlock") { if (lock.value.run_id === args.p_run) lock.value = { until: null, run_id: null }; return send(204); }
      return send(404, {});
    }
    const table = u.pathname.replace("/rest/v1/", "");
    if (!tables[table]) return send(404, { message: "no table " + table });
    if (req.method === "GET" || req.method === "HEAD") {
      const rows = query(table, p);
      if (req.method === "HEAD") return send(200, undefined, { "content-range": "0-0/" + rows.length });
      return send(200, rows);
    }
    if (req.method === "POST") {
      let body = await readBody(req);
      const rows = Array.isArray(body) ? body : [body];
      const prefer = req.headers.prefer || "";
      const conflict = (p.get("on_conflict") || PK[table].join(",")).split(",");
      for (const row of rows) {
        if (table === "sync_log" && !row.id) row.id = logId++;
        if (table === "team_map" && row.club_name === undefined) row.club_name = null;
        const existing = tables[table].find((r) => conflict.every((c) => String(r[c]) === String(row[c])));
        if (existing) {
          if (prefer.includes("ignore-duplicates")) continue;
          if (prefer.includes("merge-duplicates")) { Object.assign(existing, row); continue; }
          return send(409, { message: "duplicate" });
        }
        tables[table].push({ ...row });
      }
      return send(201);
    }
    if (req.method === "PATCH") {
      const body = await readBody(req);
      for (const r of query(table, p)) Object.assign(r, body);
      return send(204);
    }
    if (req.method === "DELETE") {
      if (![...p.keys()].some((k) => !["select"].includes(k))) return send(400, { message: "no filter" });
      const del = new Set(query(table, p));
      tables[table] = tables[table].filter((r) => !del.has(r));
      return send(204);
    }
    send(405, {});
  });
  return Promise.all([
    new Promise((r) => api.listen(0, () => r(api.address().port))).then((port) => (globalThis.__apiPort = port)),
    new Promise((r) => sb.listen(0, () => r(sb.address().port))).then((port) => (globalThis.__sbPort = port)),
  ]).then(() => ({ api, sb, tables }));
}
