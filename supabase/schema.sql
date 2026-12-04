begin;
create table if not exists public.oz_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  mode text not null default 'cycle' check (mode in ('cycle','manual')),
  anchor date check (anchor between '2000-01-01' and '2099-12-31'),
  on_days smallint not null default 2 check (on_days between 1 and 31),
  off_days smallint not null default 2 check (off_days between 1 and 31)
);
create table if not exists public.oz_shifts (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null check (day between '2000-01-01' and '2099-12-31'),
  status text not null check (status in ('plan','off','done')),
  primary key(user_id,day)
);
create table if not exists public.oz_links (
  tg_user_id bigint primary key check(tg_user_id > 0),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
create table if not exists public.oz_pairings (
  code_hash text primary key check(code_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now()+interval '10 minutes')
);
create index if not exists oz_pairings_user on public.oz_pairings(user_id);
alter table public.oz_settings enable row level security;
alter table public.oz_shifts enable row level security;
alter table public.oz_links enable row level security;
alter table public.oz_pairings enable row level security;
revoke all on public.oz_settings, public.oz_shifts, public.oz_links, public.oz_pairings from public, anon, authenticated;
grant select,insert,update on public.oz_settings to authenticated;
grant select,insert,update,delete on public.oz_shifts to authenticated;
grant insert (code_hash,user_id) on public.oz_pairings to authenticated;
grant all on public.oz_settings, public.oz_shifts, public.oz_links, public.oz_pairings to service_role;
drop policy if exists own on public.oz_settings;
drop policy if exists own on public.oz_shifts;
drop policy if exists pair_insert on public.oz_pairings;
create policy own on public.oz_settings for all to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy own on public.oz_shifts for all to authenticated
  using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create policy pair_insert on public.oz_pairings for insert to authenticated
  with check ((select auth.uid())=user_id);
create or replace function public.oz_consume_pairing(p_hash text,p_tg bigint)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare uid uuid;
begin
  if p_tg<=0 then return false; end if;
  delete from public.oz_pairings where code_hash=p_hash and expires_at>now() returning user_id into uid;
  if uid is null then return false; end if;
  insert into public.oz_links(tg_user_id,user_id) values(p_tg,uid) on conflict do nothing;
  return exists(select 1 from public.oz_links where tg_user_id=p_tg and user_id=uid);
end;
$$;
revoke execute on function public.oz_consume_pairing(text,bigint) from public,anon,authenticated;
grant execute on function public.oz_consume_pairing(text,bigint) to service_role;
commit;
