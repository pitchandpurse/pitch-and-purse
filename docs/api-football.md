# API-Football sync

Server-side cache of fixtures, match details, standings, and injuries. The browser is not wired to these tables yet. `docs/api-football-read-example.js` is an example only.

The scheduled function stays off until `API_FOOTBALL_SYNC_ENABLED` is exactly `true`. Deploying this code does not call API-Football.

## What it does

- Netlify scheduled function `af-sync` (`netlify/functions/af-sync.mts`) runs every 5 minutes.
- It calls API-Football with `API_FOOTBALL_KEY` and upserts into Supabase with `SUPABASE_SERVICE_KEY`. Neither key is sent to the browser.
- Shared helpers live in `netlify/lib/` so Netlify does not treat them as functions.
- Season and the league list live only in `netlify/lib/config.ts`. `SEASON` is `2024`. Change it to `2026` only after the Pro upgrade.
- Nine competitions, IDs verified with a real key: Premier League 39, La Liga 140, Serie A 135, Bundesliga 78, Ligue 1 61, Primeira Liga 94, Champions League 2, Europa League 3, Conference League 848.

```
API-Football ──(server-side, key in env)──> Netlify Scheduled Function af-sync
                                                   │ upserts (service role)
                                                   v
                                               Supabase cache tables
                                                   │ public read (anon key, RLS)
                                                   v
                                               pitchandpurse.com (later)
```

## Request budget

Free plan: 100 requests/day, 10/minute.

| Job | Requests/day |
|---|---|
| Daily fixtures (`/fixtures?date=` for yesterday, today, tomorrow) | 3 |
| Nightly details (`/fixtures?ids=`, batches of 20) | ~2–6 |
| Standings (9 leagues) | 9 |
| Injuries (9 leagues) | 9 |
| **Total** | **~23–27** |

- Hard stop in code: `DAILY_REQUEST_BUDGET = 90`.
- Calls are spaced at least 7,750 ms (`MIN_GAP_MS`), including across runs.
- At most 3 API requests per scheduled run (`MAX_CALLS_PER_RUN`), inside Netlify's 30-second limit.

## Free-plan seasons

The free plan allows seasons **2022–2024** only. Requests for 2025 and 2026 are rejected with `Free plans do not have access to this season`. Keep `SEASON = 2024` until the Pro upgrade. If a plan error still occurs, the function pauses until the next UTC day and logs it in `sync_log`.

## Environment variables (Netlify)

Set these in Site configuration → Environment variables. Mark the two secrets as secret. Do not put values in the repo.

| Name | Required | Notes |
|---|---|---|
| `API_FOOTBALL_KEY` | yes | API-Football key |
| `SUPABASE_URL` | yes | Same project the site already reads |
| `SUPABASE_SERVICE_KEY` | yes | Same service-role env var the existing `supabase-proxy.js` write proxy uses |
| `API_FOOTBALL_SYNC_ENABLED` | yes | Leave unset or `false` until ready. Must be `true` to run. |
| `API_FOOTBALL_SEASON` | no | Overrides `SEASON` in config |
| `API_FOOTBALL_DAILY_BUDGET` | no | Overrides `DAILY_REQUEST_BUDGET` |
| `API_FOOTBALL_TEST_TODAY` | no | `YYYY-MM-DD` for a known match day |

## Setup order

1. Review this PR. Do not merge until ready.
2. After the owner confirms database access, run `supabase/migrations/20261231120000_api_football_cache.sql` in the Supabase SQL editor. Do not run it before that confirmation. It creates cache tables, `sync_state`, and the `af_try_lock` / `af_unlock` functions. It does not change existing tables.
3. `team_map` stores `club_name` text and has no foreign key to `clubs.id`. A public read of `clubs?select=id,name` returned numeric ids and a `name` column, but `/rest/v1/` OpenAPI requires the service-role key, so integer vs bigint could not be confirmed.
4. Set the Netlify env vars above, with `API_FOOTBALL_SYNC_ENABLED` still off.
5. Merge/deploy only when the owner wants the scheduled function present. It still no-ops while the switch is off.
6. Set `API_FOOTBALL_SYNC_ENABLED=true` when ready to start the verified league sync.
7. Frontend reads stay unwired. Use `docs/api-football-read-example.js` later if needed.

## Still unconfirmed

- Whether `/fixtures?date=` is season-limited on the free plan, and whether it paginates.
- Daily quota reset time. The budget counts by UTC day.
- Exact SQL type of live `clubs.id` (integer vs bigint). Public REST showed JSON numbers, not UUIDs.

## Local checks

```
npm install
npm run typecheck
npm run test:mock
```

The mock test talks only to `127.0.0.1` and blocks every other request.
