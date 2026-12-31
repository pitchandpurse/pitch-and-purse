-- Pitch & Purse API-Football cache tables
-- Migration file only. Do not run this from CI or from an agent.
-- Run in the Supabase SQL editor only after the owner confirms database access.
-- Safe to re-run: every statement uses IF NOT EXISTS / OR REPLACE / DROP POLICY IF EXISTS.
-- Does not alter existing tables. It only adds a foreign key pointing at public.clubs(id).
-- clubs.id type and clubs.name are assumed from the draft; the live clubs schema is not in this repo.
--
-- The sync_state table and its lock functions stay in this same SQL, as approved.

begin;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. team_map: API-Football team id → existing clubs.id
--    The site matches clubs by exact name, and API-Football names differ
--    (e.g. "Tottenham" on the site vs API-Football's own spelling), so joins go
--    through this table instead of names.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.team_map (
  api_team_id    integer primary key,
  api_team_name  text not null,
  club_id        integer references public.clubs(id) on delete set null,
  match_method   text not null default 'unmatched'
                 check (match_method in ('unmatched', 'exact_name', 'alias', 'manual')),
  notes          text,
  first_seen_at  timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists team_map_club_id_idx on public.team_map (club_id);
create index if not exists team_map_unmatched_idx on public.team_map (api_team_id) where club_id is null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. fixtures: one row per match from /fixtures?date= (and refreshed by ids=)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.fixtures (
  fixture_id       bigint primary key,          -- API-Football fixture.id (never changes, per docs)
  league_id        integer not null,
  season           integer not null,            -- season start year, e.g. 2024 = 2024/25
  round            text,
  kickoff_at       timestamptz not null,
  kickoff_date     date not null,               -- UTC date of kickoff
  status_short     text,
  status_long      text,
  elapsed          integer,
  home_team_id     integer not null,
  home_team_name   text,
  home_team_logo   text,
  away_team_id     integer not null,
  away_team_name   text,
  away_team_logo   text,
  goals_home       integer,
  goals_away       integer,
  score            jsonb,                       -- halftime / fulltime / extratime / penalty
  venue_name       text,
  venue_city       text,
  referee          text,
  details_synced_at timestamptz,                -- set when /fixtures?ids= stored details
  raw              jsonb not null,              -- full fixture object as returned
  updated_at       timestamptz not null default now()
);
create index if not exists fixtures_league_season_kickoff_idx on public.fixtures (league_id, season, kickoff_at);
create index if not exists fixtures_kickoff_date_idx on public.fixtures (kickoff_date);
create index if not exists fixtures_home_team_idx on public.fixtures (home_team_id);
create index if not exists fixtures_away_team_idx on public.fixtures (away_team_id);
create index if not exists fixtures_details_pending_idx on public.fixtures (kickoff_at) where details_synced_at is null;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. fixture_details: events, lineups, statistics, players from /fixtures?ids=
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.fixture_details (
  fixture_id  bigint primary key references public.fixtures(fixture_id) on delete cascade,
  events      jsonb,
  lineups     jsonb,
  statistics  jsonb,
  players     jsonb,
  fetched_at  timestamptz not null default now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. standings: one row per team per group from /standings?league=&season=
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.standings (
  league_id     integer not null,
  season        integer not null,
  group_name    text not null default '',
  team_id       integer not null,
  team_name     text,
  team_logo     text,
  rank          integer,
  points        integer,
  goals_diff    integer,
  form          text,
  status        text,
  description   text,
  played        integer,
  win           integer,
  draw          integer,
  lose          integer,
  goals_for     integer,
  goals_against integer,
  home          jsonb,
  away          jsonb,
  api_updated   timestamptz,
  fetched_at    timestamptz not null default now(),
  primary key (league_id, season, group_name, team_id)
);
create index if not exists standings_team_idx on public.standings (team_id, season);

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. injuries: absences from /injuries?league=&season= (includes suspensions)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.injuries (
  league_id     integer not null,
  season        integer not null,
  fixture_id    bigint not null,
  team_id       integer not null,
  player_id     integer not null,
  player_name   text,
  player_photo  text,
  team_name     text,
  type          text,                           -- "Missing Fixture" | "Questionable"
  reason        text,
  fixture_at    timestamptz,
  fetched_at    timestamptz not null default now(),
  primary key (league_id, season, fixture_id, team_id, player_id)
);
create index if not exists injuries_team_idx on public.injuries (team_id, season);
create index if not exists injuries_fixture_idx on public.injuries (fixture_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. sync_log: one row per API-Football request (never stores the API key)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.sync_log (
  id                  bigserial primary key,
  run_id              uuid not null,
  job                 text not null,            -- fixtures_daily | details_nightly | standings | injuries
  endpoint            text not null,            -- e.g. /fixtures?date=2024-12-30&timezone=UTC
  requested_at        timestamptz not null default now(),
  quota_day           date not null,            -- UTC date, used for the daily budget count
  http_status         integer,
  api_errors          jsonb,
  results             integer,
  rows_written        integer,
  duration_ms         integer,
  attempt             integer not null default 1,
  ok                  boolean not null default false,
  counted             boolean not null default true,  -- false when the request never reached the API
  ratelimit_day_remaining    integer,
  ratelimit_minute_remaining integer,
  note                text
);
create index if not exists sync_log_quota_day_idx on public.sync_log (quota_day) where counted;
create index if not exists sync_log_job_time_idx on public.sync_log (job, requested_at desc);

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. sync_state: internal bookkeeping for the scheduled function (not public)
--    Holds the cross-invocation lock, the last request time (minute pacing),
--    a pause flag (plan/auth errors), and small per-job cursors.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.sync_state (
  key         text primary key,
  value       jsonb not null,
  updated_at  timestamptz not null default now()
);
insert into public.sync_state (key, value) values
  ('lock',      '{"until": null, "run_id": null}'::jsonb),
  ('last_call', '{"at": null}'::jsonb),
  ('paused',    '{"paused": false}'::jsonb)
on conflict (key) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Lock helpers (service role only). Atomic, so two overlapping runs can't
--    both take the lock.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.af_try_lock(p_run uuid, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  update public.sync_state
     set value = jsonb_build_object('until', now() + make_interval(secs => p_seconds), 'run_id', p_run),
         updated_at = now()
   where key = 'lock'
     and ((value->>'until') is null or (value->>'until')::timestamptz < now());
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

create or replace function public.af_unlock(p_run uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.sync_state
     set value = jsonb_build_object('until', null, 'run_id', null),
         updated_at = now()
   where key = 'lock' and value->>'run_id' = p_run::text;
$$;

revoke all on function public.af_try_lock(uuid, integer) from public, anon, authenticated;
revoke all on function public.af_unlock(uuid) from public, anon, authenticated;
grant execute on function public.af_try_lock(uuid, integer) to service_role;
grant execute on function public.af_unlock(uuid) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Row Level Security
--    Public (anon) can read the cache tables and team_map.
--    No insert/update/delete policies exist, so anon and authenticated cannot write.
--    service_role bypasses RLS, so the scheduled function can write.
--    sync_log and sync_state: RLS on, no policies → only service_role can read.
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.team_map        enable row level security;
alter table public.fixtures        enable row level security;
alter table public.fixture_details enable row level security;
alter table public.standings       enable row level security;
alter table public.injuries        enable row level security;
alter table public.sync_log        enable row level security;
alter table public.sync_state      enable row level security;

drop policy if exists "public read team_map" on public.team_map;
create policy "public read team_map" on public.team_map for select to anon, authenticated using (true);

drop policy if exists "public read fixtures" on public.fixtures;
create policy "public read fixtures" on public.fixtures for select to anon, authenticated using (true);

drop policy if exists "public read fixture_details" on public.fixture_details;
create policy "public read fixture_details" on public.fixture_details for select to anon, authenticated using (true);

drop policy if exists "public read standings" on public.standings;
create policy "public read standings" on public.standings for select to anon, authenticated using (true);

drop policy if exists "public read injuries" on public.injuries;
create policy "public read injuries" on public.injuries for select to anon, authenticated using (true);

grant select on public.team_map, public.fixtures, public.fixture_details, public.standings, public.injuries
  to anon, authenticated;
revoke all on public.sync_log, public.sync_state from anon, authenticated;

-- ─────────────────────────────────────────────────────────────────────────────
-- 10. Club-centric views (security_invoker so the RLS above still applies)
-- ─────────────────────────────────────────────────────────────────────────────
create or replace view public.fixtures_with_clubs
with (security_invoker = true) as
select f.*,
       hc.club_id   as home_club_id,
       c1.name      as home_club_name,
       ac.club_id   as away_club_id,
       c2.name      as away_club_name
  from public.fixtures f
  left join public.team_map hc on hc.api_team_id = f.home_team_id
  left join public.clubs c1    on c1.id = hc.club_id
  left join public.team_map ac on ac.api_team_id = f.away_team_id
  left join public.clubs c2    on c2.id = ac.club_id;

create or replace view public.standings_with_clubs
with (security_invoker = true) as
select s.*, tm.club_id, c.name as club_name
  from public.standings s
  left join public.team_map tm on tm.api_team_id = s.team_id
  left join public.clubs c     on c.id = tm.club_id;

create or replace view public.injuries_with_clubs
with (security_invoker = true) as
select i.*, tm.club_id, c.name as club_name
  from public.injuries i
  left join public.team_map tm on tm.api_team_id = i.team_id
  left join public.clubs c     on c.id = tm.club_id;

grant select on public.fixtures_with_clubs, public.standings_with_clubs, public.injuries_with_clubs
  to anon, authenticated;

commit;

-- ─────────────────────────────────────────────────────────────────────────────
-- OPTIONAL, review before running: link API teams to clubs by EXACT name.
-- Only exact matches are linked; everything else stays unmatched for manual review.
-- Run after the first sync has filled team_map.
-- ─────────────────────────────────────────────────────────────────────────────
-- update public.team_map tm
--    set club_id = c.id, match_method = 'exact_name', updated_at = now()
--   from public.clubs c
--  where tm.club_id is null
--    and c.name = tm.api_team_name;
--
-- Check what is still unmatched:
-- select api_team_id, api_team_name from public.team_map where club_id is null order by api_team_name;
--
-- Link one manually (example only):
-- update public.team_map set club_id = 5, match_method = 'manual', notes = 'site name: Tottenham'
--  where api_team_id = <API_TEAM_ID>;
