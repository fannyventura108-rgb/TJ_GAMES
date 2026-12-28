-- Execute no SQL Editor do Supabase.
-- A tabela mantém o estado do painel em um único registro por administrador.
create table if not exists public.app_state (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null default '{"machines":[],"clients":[],"sessions":[],"rate":5}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

-- Remove todas as políticas anteriores da tabela para não deixar permissões antigas abertas.
do $$
declare policy_row record;
begin
  for policy_row in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'app_state'
  loop
    execute format('drop policy if exists %I on public.app_state', policy_row.policyname);
  end loop;
end $$;

-- Além de exigir o próprio UID, restringe o painel ao e-mail administrativo fixo.
create policy "authorized admin can read own state"
on public.app_state for select to authenticated
using (auth.uid() = owner_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'tj.gamer2812@gmail.com');

create policy "authorized admin can insert own state"
on public.app_state for insert to authenticated
with check (auth.uid() = owner_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'tj.gamer2812@gmail.com');

create policy "authorized admin can update own state"
on public.app_state for update to authenticated
using (auth.uid() = owner_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'tj.gamer2812@gmail.com')
with check (auth.uid() = owner_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'tj.gamer2812@gmail.com');

-- Habilita eventos Realtime para sincronização entre dispositivos.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'app_state'
  ) then
    alter publication supabase_realtime add table public.app_state;
  end if;
exception when undefined_object then
  raise notice 'A publicação supabase_realtime não existe neste projeto. Habilite Realtime para public.app_state no painel Supabase.';
end $$;
