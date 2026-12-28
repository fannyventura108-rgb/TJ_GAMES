-- Execute no SQL Editor do Supabase.
create table if not exists public.app_state (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{"machines":[],"clients":[],"sessions":[],"rate":5}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.app_state enable row level security;
drop policy if exists "owner can read own state" on public.app_state;
drop policy if exists "owner can insert own state" on public.app_state;
drop policy if exists "owner can update own state" on public.app_state;
create policy "owner can read own state" on public.app_state for select to authenticated using (auth.uid() = owner_id);
create policy "owner can insert own state" on public.app_state for insert to authenticated with check (auth.uid() = owner_id);
create policy "owner can update own state" on public.app_state for update to authenticated using (auth.uid() = owner_id) with check (auth.uid() = owner_id);
