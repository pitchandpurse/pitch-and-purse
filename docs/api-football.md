# API-Football sync

Server-side cache of fixtures, match details, standings, and injuries. The browser is not wired to these tables yet. `docs/api-football-read-example.js` is an example only.

The scheduled function stays off until `API_FOOTBALL_SYNC_ENABLED` is exactly `true`. Deploying this code does not call API-Football.

## What it does

- Netlify scheduled function `af-sync` (`netlify/functions/af-sync.mts`) runs every 5 minutes.
- It calls API-Football with `API_FOOTBALL_KEY` and upserts into Supabase with the service-role key. Neither key is sent to the browser.
- Shared helpers live in `netlify/lib/` so Netlify does not treat them as functions.
- Season and the league list live only in `netlify/lib/config.ts`. `SEASON` is `2024` now; change it to `2026` after the Pro upgrade.
- Nine competitions: Premier League 39, La Liga 140, Serie A 135, Bundesliga 78, Ligue 1 61, Primeira Liga 94, Champions League 2, Europa League 3, Conference League 848.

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

## Environment variables (Netlify)

Set these in Site configuration → Environment variables. Mark the two secrets as secret. Do not put values in the repo.

| Name | Required | Notes |
|---|---|---|
| `API_FOOTBALL_KEY` | yes | API-Football key |
| `SUPABASE_URL` | yes | Same project the site already reads |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service-role key. The existing write proxy uses `SUPABASE_SERVICE_KEY`; this function uses the name from the draft and the X-posts edge function. |
| `API_FOOTBALL_SYNC_ENABLED` | yes | Leave unset or `false` until ready. Must be `true` to run. |
| `API_FOOTBALL_SEASON` | no | Overrides `SEASON` in config |
| `API_FOOTBALL_DAILY_BUDGET` | no | Overrides `DAILY_REQUEST_BUDGET` |
| `API_FOOTBALL_TEST_TODAY` | no | `YYYY-MM-DD` for a known match day |

## Setup order

1. Review this PR. Do not merge until ready.
2. After the owner confirms database access, run `supabase/migrations/20261231120000_api_football_cache.sql` in the Supabase SQL editor. Do not run it before that confirmation. It creates cache tables, `sync_state`, and the `af_try_lock` / `af_unlock` functions. It does not change existing tables, but `team_map.club_id` references `public.clubs(id)` and the club views select `public.clubs.name`. Confirm those columns on the live `clubs` table first; this repo does not contain the `clubs` schema.
3. Set the Netlify env vars above, with `API_FOOTBALL_SYNC_ENABLED` still off.
4. Merge/deploy only when the owner wants the scheduled function present. It still no-ops while the switch is off.
5. Confirm league IDs in the API-Football dashboard, then set `API_FOOTBALL_SYNC_ENABLED=true`.
6. Frontend reads stay unwired. Use `docs/api-football-read-example.js` later if needed.

## Unverified

- League IDs **135, 78, 3, 848, 94** are unverified until the key exists.
- League ID **140** is partly confirmed (third-party free-plan check with Real Madrid); not confirmed from an official list here.
- Free-plan season range: the pricing page only says free plans are limited in available seasons. `SEASON = 2024` comes from the brief. If 2024 is blocked, the function pauses until the next UTC day and logs the error in `sync_log`.
- Whether `/fixtures?date=` is season-limited on the free plan, and whether it paginates.
- Daily quota reset time. The budget counts by UTC day.
- Live `clubs.id` type and whether the name column is `name` or `club_name`.

## Local checks

```
npm install
npm run typecheck
npm run test:mock
```

The mock test talks only to `127.0.0.1` and blocks every other request.
