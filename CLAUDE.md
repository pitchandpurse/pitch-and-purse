# Pitch & Purse — Claude Code Project Context

## What this is
pitchandpurse.com — a European football finance platform covering the top five leagues (Premier League, Bundesliga, La Liga, Serie A, Ligue 1). 100 listed clubs for the 2026/27 season: the 96 top-five clubs plus Sporting CP, Porto, Benfica and Braga.

## Stack
- Frontend: vanilla HTML/CSS/JS (no frameworks)
- Hosting: Netlify (auto-deploys from this GitHub repo)
- Backend: Supabase (REST API, no SDK)
- Editor: GitHub web editor only — no local dev environment

## Key files
- index.html — public-facing tracker page
- admin.html — password-protected admin panel for data updates
- netlify/functions/supabase-proxy.js — server-side Supabase proxy (holds service-role key)
- supabase/functions/fetch-x-football/index.ts — Deno edge function pulling X posts via TwitterAPI.io
- supabase/migrations/ — SQL migration files

## Supabase tables
- clubs — core club data
- compliance_data — PSR/financial compliance data per club per season (referenced as psr_data in earlier docs)
- rumours — transfer rumours (hand-curated)
- analytics — revenue and financial breakdown data (values stored in £m, not raw)
- x_football_posts — ingested X/Twitter posts, keyed by post id

## Revenue field conventions
- compliance_data.revenue is raw EUR bigint (e.g. 978000000 = €978m). Format on the client with fmtRev().
- analytics.revenue is £-millions integer (e.g. 715 = £715m). Format with fmt().
- The two tables use different scales — do not mix them.

## Conventions
- All revenue stored as raw EUR bigint integers
- Display currency conversion handled on the frontend
- Never expose the service role key client-side
- Never delete historical data — flag inactive, don't delete
- Always query existing schema before writing any SQL or making data changes

## What NOT to do
- Do not refactor or rebuild features unless explicitly asked
- Do not change the visual design
- Do not add npm packages or build tools
- Do not create a local dev environment setup
