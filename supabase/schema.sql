-- ============================================================================
-- 2027 AFL Brownlow Predictor — Supabase Schema, RLS Policies & Realtime Setup
-- Paste this entire file into your Supabase project's SQL Editor and click Run.
-- ============================================================================

-- 1. Seat Profiles (locked to Gunners, Rags, Niko, Jarrod)
create table if not exists public.profiles (
  seat text primary key check (seat in ('Gunners', 'Rags', 'Niko', 'Jarrod')),
  user_id uuid unique not null references auth.users(id) on delete cascade,
  email text not null,
  is_admin boolean not null default false,
  dark_mode boolean not null default false,
  created_at timestamptz not null default now()
);

-- 2. Match Predictions (3-2-1 votes for each predictor + AFL.com.au control)
create table if not exists public.predictions (
  predictor text not null check (predictor in ('Gunners', 'Rags', 'Niko', 'Jarrod', 'AFL')),
  match_id text not null,
  v3 text not null default '',
  v2 text not null default '',
  v1 text not null default '',
  ok boolean not null default false,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (predictor, match_id)
);

-- 3. Global App Settings (shared admin theme customisation)
create table if not exists public.app_settings (
  id text primary key default 'global' check (id = 'global'),
  theme jsonb not null default '{"id":"heritage","name":"AFL Heritage Navy","brand":"#0f2544","acc":"#c89b3c","bgL":"#f3f5f8","bgD":"#0b1120","rad":12}'::jsonb,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values ('global')
on conflict (id) do nothing;

-- ============================================================================
-- Helper functions
-- ============================================================================

create or replace function public.current_user_seat()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select seat from public.profiles where user_id = auth.uid() limit 1;
$$;

create or replace function public.current_user_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where user_id = auth.uid()
      and (is_admin = true or seat = 'Gunners')
  );
$$;

-- Safe public RPC so the Sign Up screen knows which seats are already taken
-- without exposing user emails to unauthenticated visitors.
create or replace function public.get_claimed_seats()
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(seat), '{}') from public.profiles;
$$;

grant execute on function public.get_claimed_seats() to anon, authenticated;

-- Trigger: Automatically bind new auth.users sign-ups to their chosen seat.
-- Rejects sign-up if seat is invalid or already claimed.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  chosen_seat text;
begin
  chosen_seat := coalesce(new.raw_user_meta_data ->> 'seat', '');
  if chosen_seat not in ('Gunners', 'Rags', 'Niko', 'Jarrod') then
    raise exception 'Invalid predictor seat: %', chosen_seat;
  end if;

  if exists (select 1 from public.profiles where seat = chosen_seat) then
    raise exception 'Seat % is already claimed', chosen_seat;
  end if;

  insert into public.profiles (seat, user_id, email, is_admin, dark_mode)
  values (
    chosen_seat,
    new.id,
    lower(coalesce(new.email, '')),
    chosen_seat = 'Gunners',
    false
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.predictions enable row level security;
alter table public.app_settings enable row level security;

-- Profiles policies
drop policy if exists "Authenticated users can view all profiles" on public.profiles;
create policy "Authenticated users can view all profiles"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "Users can update their own dark mode" on public.profiles;
create policy "Users can update their own dark mode"
  on public.profiles for update
  to authenticated
  using (auth.uid() = user_id or public.current_user_is_admin())
  with check (
    (auth.uid() = user_id and (is_admin = (select p.is_admin from public.profiles p where p.seat = profiles.seat) or public.current_user_is_admin()))
    or public.current_user_is_admin()
  );

-- Predictions policies
drop policy if exists "Authenticated users can read all predictions" on public.predictions;
create policy "Authenticated users can read all predictions"
  on public.predictions for select
  to authenticated
  using (true);

drop policy if exists "Users can write own predictions or AFL control" on public.predictions;
create policy "Users can write own predictions or AFL control"
  on public.predictions for insert
  to authenticated
  with check (
    predictor = public.current_user_seat()
    or predictor = 'AFL'
    or public.current_user_is_admin()
  );

drop policy if exists "Users can update own predictions or AFL control" on public.predictions;
create policy "Users can update own predictions or AFL control"
  on public.predictions for update
  to authenticated
  using (
    predictor = public.current_user_seat()
    or predictor = 'AFL'
    or public.current_user_is_admin()
  )
  with check (
    predictor = public.current_user_seat()
    or predictor = 'AFL'
    or public.current_user_is_admin()
  );

drop policy if exists "Users can delete own predictions or AFL control" on public.predictions;
create policy "Users can delete own predictions or AFL control"
  on public.predictions for delete
  to authenticated
  using (
    predictor = public.current_user_seat()
    or predictor = 'AFL'
    or public.current_user_is_admin()
  );

-- Global app_settings policies
drop policy if exists "Anyone can read global theme" on public.app_settings;
create policy "Anyone can read global theme"
  on public.app_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "Admins can update global theme" on public.app_settings;
create policy "Admins can update global theme"
  on public.app_settings for update
  to authenticated
  using (public.current_user_is_admin())
  with check (public.current_user_is_admin());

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
end $$;
