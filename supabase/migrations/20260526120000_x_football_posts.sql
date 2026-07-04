create table if not exists public.x_football_posts (
  id                  text        primary key,
  text                text        not null,
  username            text        not null,
  user_id             text        not null,
  avatar_url          text,
  created_at          timestamptz not null,
  media_urls          jsonb       not null default '[]'::jsonb,
  engagement          jsonb       not null default '{"likes":0,"retweets":0,"replies":0}'::jsonb,
  topics              text[]      not null default '{}',
  clubs_mentioned     text[]      not null default '{}',
  is_transfer_rumour  boolean     not null default false,
  ai_summary          text,
  fetched_at          timestamptz not null default now()
);

create index if not exists x_football_posts_created_at_idx
  on public.x_football_posts (created_at desc);

create index if not exists x_football_posts_topics_idx
  on public.x_football_posts using gin (topics);

create index if not exists x_football_posts_clubs_idx
  on public.x_football_posts using gin (clubs_mentioned);

create index if not exists x_football_posts_transfer_recent_idx
  on public.x_football_posts (created_at desc)
  where is_transfer_rumour = true;

create index if not exists x_football_posts_username_idx
  on public.x_football_posts (username);

alter table public.x_football_posts enable row level security;

create policy "x_football_posts_public_read"
  on public.x_football_posts
  for select
  to anon, authenticated
  using (true);
