-- ============================================================================
-- 2027 AFL Brownlow Predictor — No-Login Multi-Device Supabase Schema
-- Safe to run on a fresh project OR to upgrade from the previous auth schema.
-- Paste this entire file into Supabase SQL Editor and click Run.
-- ============================================================================

-- Remove old auth trigger/functions (CASCADE cleanly drops old RLS policies that depended on them)
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user() cascade;
drop function if exists public.get_claimed_seats() cascade;
drop function if exists public.current_user_seat() cascade;
drop function if exists public.current_user_is_admin() cascade;

-- 1. Predictor Profiles (4 fixed seats, no login required)
create table if not exists public.profiles (
  seat text primary key check (seat in ('Gunners', 'Rags', 'Niko', 'Jarrod')),
  is_admin boolean not null default false,
  dark_mode boolean not null default false,
  created_at timestamptz not null default now()
);

-- If upgrading from the previous schema, make legacy auth columns optional
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'user_id'
  ) then
    alter table public.profiles alter column user_id drop not null;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'email'
  ) then
    alter table public.profiles alter column email drop not null;
  end if;
end $$;

-- Seed all 4 predictor seats
insert into public.profiles (seat, is_admin, dark_mode)
values
  ('Gunners', true, false),
  ('Rags', false, false),
  ('Niko', false, false),
  ('Jarrod', false, false)
on conflict (seat) do nothing;

-- 2. Match Predictions (3-2-1 votes for each predictor + AFL.com.au control)
create table if not exists public.predictions (
  predictor text not null check (predictor in ('Gunners', 'Rags', 'Niko', 'Jarrod', 'AFL')),
  match_id text not null,
  v3 text not null default '',
  v2 text not null default '',
  v1 text not null default '',
  ok boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (predictor, match_id)
);

-- 3. Global App Settings (shared admin theme customisation)
create table if not exists public.app_settings (
  id text primary key default 'global' check (id = 'global'),
  theme jsonb not null default '{"id":"heritage","name":"AFL Heritage Navy","brand":"#0f2544","acc":"#c89b3c","bgL":"#f3f5f8","bgD":"#0b1120","rad":12}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values ('global')
on conflict (id) do nothing;

-- ============================================================================
-- Row Level Security (Open to anon + authenticated for login-free group app)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.predictions enable row level security;
alter table public.app_settings enable row level security;

-- Drop any previous policies cleanly
drop policy if exists "Authenticated users can view all profiles" on public.profiles;
drop policy if exists "Users can update their own dark mode" on public.profiles;
drop policy if exists "Open read profiles" on public.profiles;
drop policy if exists "Open write profiles" on public.profiles;

create policy "Open read profiles"
  on public.profiles for select
  to anon, authenticated
  using (true);

create policy "Open write profiles"
  on public.profiles for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Authenticated users can read all predictions" on public.predictions;
drop policy if exists "Users can write own predictions or AFL control" on public.predictions;
drop policy if exists "Users can update own predictions or AFL control" on public.predictions;
drop policy if exists "Users can delete own predictions or AFL control" on public.predictions;
drop policy if exists "Open read predictions" on public.predictions;
drop policy if exists "Open write predictions" on public.predictions;

create policy "Open read predictions"
  on public.predictions for select
  to anon, authenticated
  using (true);

create policy "Open write predictions"
  on public.predictions for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "Anyone can read global theme" on public.app_settings;
drop policy if exists "Admins can update global theme" on public.app_settings;
drop policy if exists "Open read settings" on public.app_settings;
drop policy if exists "Open write settings" on public.app_settings;

create policy "Open read settings"
  on public.app_settings for select
  to anon, authenticated
  using (true);

create policy "Open write settings"
  on public.app_settings for all
  to anon, authenticated
  using (true)
  with check (true);

-- 4. Push Notification Subscriptions (per device, linked to a seat)
create table if not exists public.push_subscriptions (
  endpoint text primary key,
  seat text not null check (seat in ('Gunners', 'Rags', 'Niko', 'Jarrod')),
  p256dh text not null,
  auth text not null,
  user_agent text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

drop policy if exists "Open read push_subscriptions" on public.push_subscriptions;
drop policy if exists "Open write push_subscriptions" on public.push_subscriptions;

create policy "Open read push_subscriptions"
  on public.push_subscriptions for select
  to anon, authenticated
  using (true);

create policy "Open write push_subscriptions"
  on public.push_subscriptions for all
  to anon, authenticated
  using (true)
  with check (true);

-- 5. Saved Bet Builder Multis (Sportsbet multi legs synced across devices)
create table if not exists public.saved_multis (
  id text primary key,
  name text not null,
  created_by text not null check (created_by in ('Gunners', 'Rags', 'Niko', 'Jarrod')),
  bookmaker text not null default 'Sportsbet',
  stake numeric not null default 10,
  legs jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.saved_multis enable row level security;

drop policy if exists "Open read saved_multis" on public.saved_multis;
drop policy if exists "Open write saved_multis" on public.saved_multis;

create policy "Open read saved_multis"
  on public.saved_multis for select
  to anon, authenticated
  using (true);

create policy "Open write saved_multis"
  on public.saved_multis for all
  to anon, authenticated
  using (true)
  with check (true);

-- 6. Suspended / Ineligible Players (Brownlow medal eligibility flags)
create table if not exists public.ineligible_players (
  player text primary key,
  reason text not null default 'Suspended',
  flagged_by text not null default 'Gunners',
  updated_at timestamptz not null default now()
);

alter table public.ineligible_players enable row level security;

drop policy if exists "Open read ineligible_players" on public.ineligible_players;
drop policy if exists "Open write ineligible_players" on public.ineligible_players;

create policy "Open read ineligible_players"
  on public.ineligible_players for select
  to anon, authenticated
  using (true);

create policy "Open write ineligible_players"
  on public.ineligible_players for all
  to anon, authenticated
  using (true)
  with check (true);

-- 7. Official Brownlow Night Votes (entered live on Brownlow Night for accuracy & multi settlement)
create table if not exists public.official_votes (
  match_id text primary key,
  v3 text not null default '',
  v2 text not null default '',
  v1 text not null default '',
  ok boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.official_votes enable row level security;

drop policy if exists "Open read official_votes" on public.official_votes;
drop policy if exists "Open write official_votes" on public.official_votes;

create policy "Open read official_votes"
  on public.official_votes for select
  to anon, authenticated
  using (true);

create policy "Open write official_votes"
  on public.official_votes for all
  to anon, authenticated
  using (true)
  with check (true);

-- 8. Safe incremental column upgrades (Match Banter Notes & Bet Builder Placed/Watchlist status)
alter table public.predictions add column if not exists note text not null default '';
alter table public.saved_multis add column if not exists status text not null default 'watchlist';

-- 9. Shared Sportsbet Market Odds (persisted across all devices for Value Finder)
create table if not exists public.market_odds (
  price_key text primary key,
  odds numeric not null,
  updated_by text not null default 'Gunners',
  updated_at timestamptz not null default now()
);

alter table public.market_odds enable row level security;

drop policy if exists "Open read market_odds" on public.market_odds;
drop policy if exists "Open write market_odds" on public.market_odds;

create policy "Open read market_odds"
  on public.market_odds for select
  to anon, authenticated
  using (true);

create policy "Open write market_odds"
  on public.market_odds for all
  to anon, authenticated
  using (true)
  with check (true);

-- Explicit SQL grants so anon/authenticated roles can read & write tables
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.profiles to anon, authenticated;
grant select, insert, update, delete on table public.predictions to anon, authenticated;
grant select, insert, update, delete on table public.app_settings to anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to anon, authenticated;
grant select, insert, update, delete on table public.saved_multis to anon, authenticated;
grant select, insert, update, delete on table public.ineligible_players to anon, authenticated;
grant select, insert, update, delete on table public.official_votes to anon, authenticated;
grant select, insert, update, delete on table public.market_odds to anon, authenticated;

-- ============================================================================
-- Enable Live Realtime Sync across all devices
-- ============================================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'predictions'
  ) then
    alter publication supabase_realtime add table public.predictions;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'profiles'
  ) then
    alter publication supabase_realtime add table public.profiles;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_settings'
  ) then
    alter publication supabase_realtime add table public.app_settings;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'saved_multis'
  ) then
    alter publication supabase_realtime add table public.saved_multis;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ineligible_players'
  ) then
    alter publication supabase_realtime add table public.ineligible_players;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'official_votes'
  ) then
    alter publication supabase_realtime add table public.official_votes;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'market_odds'
  ) then
    alter publication supabase_realtime add table public.market_odds;
  end if;
end $$;
