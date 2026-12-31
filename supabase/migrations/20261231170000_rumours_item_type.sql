-- NEWS / RUMOR label for rumour rows.
-- DO NOT RUN until the owner confirms database access.
-- This file was not executed by the pull request that added it.
--
-- NEWS  = completed deals, official renewals or signings, and injuries.
-- RUMOR = anything not completed.
--
-- Public pages fall back to RUMOR when item_type is missing, so the site
-- keeps working before this migration is applied.

alter table public.rumours
  add column if not exists item_type text not null default 'rumor';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'rumours_item_type_check'
      and conrelid = 'public.rumours'::regclass
  ) then
    alter table public.rumours
      add constraint rumours_item_type_check
      check (item_type in ('news', 'rumor'));
  end if;
end $$;

comment on column public.rumours.item_type is
  'NEWS for completed deals, official renewals or signings, and injuries. RUMOR for anything not completed.';

-- Existing confirmed rows are completed deals, so label them NEWS.
update public.rumours
set item_type = 'news'
where status = 'confirmed'
  and item_type is distinct from 'news';

-- ---------------------------------------------------------------------------
-- OWNER STEP: expose item_type on rumours_with_heat
-- The view definition is not in this repository. Do not guess it.
--
-- 1. Run:
--      select pg_get_viewdef('rumours_with_heat'::regclass, true);
-- 2. Recreate the view from that definition and add item_type to the select list
--    (for example r.item_type, if the view aliases the rumours table as r).
-- 3. NEWS rows such as renewals and injuries must not be hidden by the
--    confirmed filter. If the current view omits confirmed rows, keep those
--    NEWS items visible after the view is updated.
--
-- Commented template only. Replace the select list with the live definition:
--
-- create or replace view public.rumours_with_heat as
--   select
--     /* paste the columns from pg_get_viewdef here */,
--     r.item_type
--   from public.rumours r
--   /* paste the rest of the live view definition here */;
-- ---------------------------------------------------------------------------
