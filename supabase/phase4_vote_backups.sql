-- Phase 4: Cloud Vote Backup Snapshots ("Time Machine") for accidental clear/overwrite recovery
create table if not exists public.vote_backups (
  id uuid primary key default gen_random_uuid(),
  label text not null,
  reason text not null default 'manual',
  created_by text not null default 'System',
  vote_count integer not null default 0,
  official_count integer not null default 0,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vote_backups_created_at
  on public.vote_backups (created_at desc);

alter table public.vote_backups enable row level security;

drop policy if exists "Public read vote_backups" on public.vote_backups;
create policy "Public read vote_backups"
  on public.vote_backups for select
  using (true);

drop policy if exists "Public insert vote_backups" on public.vote_backups;
create policy "Public insert vote_backups"
  on public.vote_backups for insert
  with check (true);

drop policy if exists "Public delete vote_backups" on public.vote_backups;
create policy "Public delete vote_backups"
  on public.vote_backups for delete
  using (true);
