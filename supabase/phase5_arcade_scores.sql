-- Phase 5: Dedicated Public & Crew Daily AFL Arcade Scores
-- Run this once in the Supabase SQL Editor to enable live public + crew Arcade leaderboards.

create table if not exists public.arcade_scores (
  player_id text not null,
  nickname text not null,
  club text not null default '',
  is_crew boolean not null default false,
  game_id text not null,
  date_key text not null,
  won boolean not null default false,
  score integer not null default 0,
  summary text not null default '',
  detail jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (player_id, game_id, date_key)
);

create index if not exists idx_arcade_scores_date
  on public.arcade_scores (date_key desc, game_id);

create index if not exists idx_arcade_scores_player
  on public.arcade_scores (player_id);

alter table public.arcade_scores enable row level security;

drop policy if exists "Public read arcade_scores" on public.arcade_scores;
create policy "Public read arcade_scores"
  on public.arcade_scores for select
  using (true);

drop policy if exists "Public insert arcade_scores" on public.arcade_scores;
create policy "Public insert arcade_scores"
  on public.arcade_scores for insert
  with check (true);

drop policy if exists "Public update arcade_scores" on public.arcade_scores;
create policy "Public update arcade_scores"
  on public.arcade_scores for update
  using (true)
  with check (true);

-- Enable live realtime updates for the Arcade Leaderboard (safe if already added)
do $$
begin
  alter publication supabase_realtime add table public.arcade_scores;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
