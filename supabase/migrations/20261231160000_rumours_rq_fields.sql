-- Rumor Quality fields for reliability badges.
-- DO NOT RUN until the owner confirms database access.
-- This file was not executed by the pull request that added it.
-- Existing rumour rows stay unchanged. The public pages fall back to heat
-- when rq_tier, rq_score and stage are null.

alter table public.rumours
  add column if not exists rq_tier text,
  add column if not exists rq_score numeric,
  add column if not exists stage text;

comment on column public.rumours.rq_tier is 'Rumor Quality tier, expected T1 to T4. Null until the rumour pipeline writes it.';
comment on column public.rumours.rq_score is 'Rumor Quality score. Null until the rumour pipeline writes it.';
comment on column public.rumours.stage is 'Deal stage, for example interest, talks, bid, agreed. Null until stored.';

-- rumours_with_heat is a view. Its definition is not in this repository.
-- If the view selects rumours.*, the new columns appear automatically.
-- If it lists columns explicitly, recreate it after this migration so the
-- public pages can read rq_tier, rq_score and stage. Do not drop historical rows.
--
-- Example, only after inspecting the live view definition:
-- create or replace view public.rumours_with_heat as
--   select r.*, /* existing heat expression */ as heat
--   from public.rumours r;
