-- Phase 3: Cached AFL Match Box Scores for Fixtures Match Stats Cards & Toss-Up Decider
create table if not exists public.match_stats (
  match_id text primary key,
  season integer not null default 2027,
  round integer not null,
  home_club text not null,
  away_club text not null,
  home_score text default '',
  away_score text default '',
  home_pts integer default 0,
  away_pts integer default 0,
  venue text default '',
  source text default 'afltables',
  is_preview boolean default false,
  players jsonb not null default '[]'::jsonb,
  synced_at timestamptz not null default now()
);

alter table public.match_stats enable row level security;

drop policy if exists "Public read match_stats" on public.match_stats;
create policy "Public read match_stats"
  on public.match_stats for select
  using (true);

drop policy if exists "Public write match_stats" on public.match_stats;
create policy "Public write match_stats"
  on public.match_stats for insert
  with check (true);

drop policy if exists "Public update match_stats" on public.match_stats;
create policy "Public update match_stats"
  on public.match_stats for update
  using (true)
  with check (true);

do $$
begin
  alter publication supabase_realtime add table public.match_stats;
exception
  when duplicate_object then null;
end $$;
