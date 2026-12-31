-- Wage module schema for club pages.
-- DO NOT RUN until the owner confirms database access.
-- This file was not executed by the pull request that added it.
-- Clubs are keyed by club_name, matching the rest of the public site.
-- Player wages are third-party estimates. Amortisation and book value are
-- calculated on the club page as Pitch & Purse straight-line estimates and
-- are not stored as official figures.

create table if not exists public.player_wage_sources (
  id                bigint generated always as identity primary key,
  club_name         text        not null,
  player_name       text        not null,
  position          text,
  age               integer,
  source_key        text        not null check (source_key in ('salary_sport', 'spotrac', 'capology')),
  weekly_wage_gbp   integer     not null,
  source_label      text        not null,
  source_url        text        not null,
  source_as_of      date,
  notes             text,
  created_at        timestamptz not null default now(),
  unique (club_name, player_name, source_key)
);

create index if not exists player_wage_sources_club_idx
  on public.player_wage_sources (club_name);

create table if not exists public.player_contracts (
  id                         bigint generated always as identity primary key,
  club_name                  text        not null,
  player_name                text        not null,
  position                   text,
  age                        integer,
  contract_end_year          integer,
  contract_end_source_label  text,
  contract_end_source_url    text,
  fee_gbp                    bigint,
  fee_start                  date,
  original_contract_end      date,
  fee_kind                   text,
  fee_detail                 text,
  fee_source_label           text,
  fee_source_url             text,
  contract_source_label      text,
  contract_source_url        text,
  extensions                 jsonb       not null default '[]'::jsonb,
  extra_sources              jsonb       not null default '[]'::jsonb,
  note                       text,
  valuation_date             date,
  created_at                 timestamptz not null default now(),
  unique (club_name, player_name)
);

create index if not exists player_contracts_club_idx
  on public.player_contracts (club_name);

create table if not exists public.club_wage_bill (
  id                     bigint generated always as identity primary key,
  club_name              text        not null,
  season                 text        not null,
  season_label           text,
  staff_costs_gbp        bigint      not null,
  revenue_gbp            bigint,
  amortisation_gbp       bigint,
  squad_book_value_gbp   bigint,
  source_label           text        not null,
  source_url             text        not null,
  notes                  text,
  created_at             timestamptz not null default now(),
  unique (club_name, season)
);

create index if not exists club_wage_bill_club_idx
  on public.club_wage_bill (club_name, season);

create table if not exists public.club_squad_cost (
  club_name           text primary key,
  scr_pct             numeric,
  scr_season          text,
  scr_as_of           date,
  scr_source_label    text,
  scr_source_url      text,
  domestic_cap_pct    numeric not null default 85,
  uefa_cap_pct        numeric not null default 70,
  notes               text,
  updated_at          timestamptz not null default now()
);

alter table public.player_wage_sources enable row level security;
alter table public.player_contracts enable row level security;
alter table public.club_wage_bill enable row level security;
alter table public.club_squad_cost enable row level security;

create policy "player_wage_sources_public_read"
  on public.player_wage_sources
  for select
  to anon, authenticated
  using (true);

create policy "player_contracts_public_read"
  on public.player_contracts
  for select
  to anon, authenticated
  using (true);

create policy "club_wage_bill_public_read"
  on public.club_wage_bill
  for select
  to anon, authenticated
  using (true);

create policy "club_squad_cost_public_read"
  on public.club_squad_cost
  for select
  to anon, authenticated
  using (true);
