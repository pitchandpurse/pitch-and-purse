// Bundle af-sync and run it against local mock API-Football + Supabase servers.
// Never calls the real API or a real database. Non-local fetch is blocked.
import { startMocks, apiCalls, state } from "./mock-servers.mjs";
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "af-sync-mock-"));
const cfgPath = path.join(outDir, "af-sync.mjs");

await build({
  entryPoints: [path.join(root, "netlify/functions/af-sync.mts")],
  bundle: true,
  format: "esm",
  platform: "node",
  outfile: cfgPath,
  logLevel: "silent",
});

const { tables } = await startMocks();

const realFetch = globalThis.fetch;
const blockedRequests = [];
globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1") {
    blockedRequests.push(url.origin);
    return Promise.reject(new Error("Mock test blocked non-local request"));
  }
  return realFetch(input, init);
};

let cfg = fs.readFileSync(cfgPath, "utf8");
cfg = cfg.replace(/API_BASE = "[^"]+"/, 'API_BASE = "http://127.0.0.1:' + globalThis.__apiPort + '"');
if (!cfg.includes('API_BASE = "http://127.0.0.1:' + globalThis.__apiPort)) {
  throw new Error("Mock API redirect failed; aborting");
}
if (process.env.FAST) cfg = cfg.replace(/MIN_GAP_MS = [^;]+;/, "MIN_GAP_MS = 50;");
fs.writeFileSync(cfgPath, cfg);

process.env.SUPABASE_URL = "http://127.0.0.1:" + globalThis.__sbPort;
process.env.SUPABASE_SERVICE_KEY = "mock-service";
process.env.API_FOOTBALL_KEY = "mock-key";
process.env.API_FOOTBALL_TEST_TODAY = "2024-12-14";

const handler = (await import(pathToFileURL(cfgPath).href + "?x=" + Date.now())).default;

async function run(label) {
  const before = apiCalls.length;
  await handler(new Request("http://localhost"));
  console.log(label, "api calls this run:", apiCalls.length - before);
}

await run("disabled");
process.env.API_FOOTBALL_SYNC_ENABLED = "true";
delete process.env.SUPABASE_SERVICE_KEY;
process.env.SUPABASE_SERVICE_ROLE_KEY = "mock-service";
await run("wrong env name");
if (apiCalls.length !== 0) throw new Error("sync must read SUPABASE_SERVICE_KEY, not SUPABASE_SERVICE_ROLE_KEY");
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
process.env.SUPABASE_SERVICE_KEY = "mock-service";

state.force429Once = true;

for (let i = 1; i <= 14; i++) await run("run " + i);

const gaps = apiCalls.slice(1).map((c, i) => c.t - apiCalls[i].t);
console.log("total api calls:", apiCalls.length, "min gap ms:", Math.min(...gaps));
console.log("keys sent:", [...new Set(apiCalls.map((c) => c.key))]);
console.log("endpoints:", apiCalls.map((c) => c.path + c.q).join("\n  "));
console.log("fixtures:", tables.fixtures.length, "league ids:", [...new Set(tables.fixtures.map((f) => f.league_id))], "seasons:", [...new Set(tables.fixtures.map((f) => f.season))]);
console.log("details:", tables.fixture_details.length, "fixtures with details_synced_at:", tables.fixtures.filter((f) => f.details_synced_at).length);
console.log("standings:", tables.standings.length, "injuries:", tables.injuries.length, "team_map:", tables.team_map.length);
console.log("sync_log rows:", tables.sync_log.length, "ok:", tables.sync_log.filter((r) => r.ok).length, "429s:", tables.sync_log.filter((r) => r.http_status === 429).length);
console.log("log contains key?", JSON.stringify(tables.sync_log).includes("mock-key"));
console.log("lock released:", JSON.stringify(tables.sync_state.find((r) => r.key === "lock").value));

const { default: assert } = await import("node:assert/strict");
assert.equal(tables.fixtures.length, 18);
assert.deepEqual([...new Set(tables.fixtures.map((f) => f.league_id))].sort((a, b) => a - b), [2, 39, 78, 94, 140]);
const expected = [39, 140, 135, 78, 61, 94, 2, 3, 848].sort((a, b) => a - b);
for (const kind of ["standings", "injuries"]) {
  const got = apiCalls.filter((c) => c.path === "/" + kind).map((c) => Number(new URLSearchParams(c.q).get("league"))).sort((a, b) => a - b);
  assert.deepEqual(got, expected, kind);
}
assert.equal(tables.standings.length, 30);
assert.equal(tables.injuries.length, 18);
assert.equal(tables.fixture_details.length, 10);
assert.equal(apiCalls.length, 23); // 3 fixtures + 9 standings + 9 injuries + 1 detail batch + 1 retry
assert(tables.team_map.some((t) => t.api_team_name === "Sporting CP"));
assert(!tables.team_map.some((t) => t.api_team_id >= 901 && t.api_team_id <= 910));
assert(!JSON.stringify(tables.sync_log).includes("mock-key"));
assert.equal(tables.sync_log.filter((r) => r.http_status === 429).length, 1);
assert(Math.min(...gaps) >= (process.env.FAST ? 40 : 7700));

const day = new Date().toISOString().slice(0, 10);
for (let i = 0; i < 100; i++) tables.sync_log.push({ id: 10000 + i, quota_day: day, counted: true, ok: true, job: "x", endpoint: "x" });
tables.sync_state.find((r) => r.key === "last_call").value = { at: null };
tables.standings.length = 0;
const before = apiCalls.length;
await handler(new Request("http://localhost"));
console.log("after budget exhausted, new api calls:", apiCalls.length - before);

tables.sync_log = tables.sync_log.filter((r) => r.job !== "x");
state.planError = true;
const b2 = apiCalls.length;
await handler(new Request("http://localhost"));
console.log("plan error run calls:", apiCalls.length - b2, "paused:", JSON.stringify(tables.sync_state.find((r) => r.key === "paused").value));
const b3 = apiCalls.length;
await handler(new Request("http://localhost"));
console.log("next run while paused calls:", apiCalls.length - b3);
assert.equal(b2, before); // budget test made no API calls
assert.equal(b3 - b2, 1); // one plan-error call
assert.equal(apiCalls.length, b3); // no further calls while paused
assert.deepEqual(blockedRequests, []);
console.log("ALL MOCK ASSERTIONS PASSED");
process.exit(0);
