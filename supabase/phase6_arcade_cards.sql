-- Phase 6: AFL Player Cards & Pack Opening System (Season-Versioned Collection Schema)
-- Run once in the Supabase SQL Editor before enabling Stage 2+ endpoints.
--
-- Keyed by (player_id, season) so future seasons (e.g. '2028') launch as fresh albums
-- while preserving '2027' as a read-only legacy binder without further migrations.

create table if not exists public.arcade_card_collections (
  player_id text not null,
  season text not null default '2027',
  draft_tokens integer not null default 0 check (draft_tokens >= 0),
  auto_scrap_duplicates boolean not null default false,
  loyalty_grant_version text default null,
  pinned_showcase jsonb not null default '[]'::jsonb,
  pity jsonb not null default '{"cardsSinceEpic":0,"cardsSinceLegendary":0}'::jsonb,
  unopened_packs jsonb not null default '[]'::jsonb,
  collection jsonb not null default '{}'::jsonb,
  progression_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (player_id, season)
);

-- Safe upgrade if table was already created during Stage 1
alter table public.arcade_card_collections
  add column if not exists progression_meta jsonb not null default '{}'::jsonb;

create index if not exists idx_arcade_card_collections_player
  on public.arcade_card_collections (player_id);

create index if not exists idx_arcade_card_collections_season_updated
  on public.arcade_card_collections (season, updated_at desc);

alter table public.arcade_card_collections enable row level security;

-- Public read allows viewing other players' Top-3 Card Showcases on leaderboards.
-- Writes are intentionally NOT granted to anon clients: all pack opens, scraps,
-- crafts, and progression grants must execute server-side via service_role.
drop policy if exists "Public read arcade_card_collections" on public.arcade_card_collections;
create policy "Public read arcade_card_collections"
  on public.arcade_card_collections for select
  using (true);
