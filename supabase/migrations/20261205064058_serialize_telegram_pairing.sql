begin;
lock table public.oz_pairings in access exclusive mode;
-- Old codes cannot be ordered reliably; require a fresh link after upgrading.
delete from public.oz_pairings;
alter table public.oz_pairings add constraint oz_pairings_one_per_user unique (user_id);
revoke insert (code_hash,user_id) on public.oz_pairings from authenticated;
drop policy pair_insert on public.oz_pairings;

create schema if not exists oz_private;
revoke all on schema oz_private from public;
grant usage on schema oz_private to authenticated;

create function oz_private.issue_pairing(p_hash text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise insufficient_privilege; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 701));
  delete from public.oz_pairings where user_id=uid;
  insert into public.oz_pairings(code_hash,user_id) values(p_hash,uid);
end;
$$;
revoke all on function oz_private.issue_pairing(text) from public, anon, authenticated;
grant execute on function oz_private.issue_pairing(text) to authenticated;

create function public.oz_issue_pairing(p_hash text)
returns void language sql security invoker set search_path = '' as $$
  select oz_private.issue_pairing(p_hash);
$$;
revoke all on function public.oz_issue_pairing(text) from public, anon, authenticated;
grant execute on function public.oz_issue_pairing(text) to authenticated;

create or replace function public.oz_consume_pairing(p_hash text,p_tg bigint)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare uid uuid;
begin
  if p_tg<=0 then return false; end if;
  select user_id into uid from public.oz_pairings where code_hash=p_hash;
  if uid is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 701));
  -- Another transaction may have revoked the code while this one waited.
  delete from public.oz_pairings where code_hash=p_hash and user_id=uid
    and expires_at>pg_catalog.clock_timestamp();
  if not found then return false; end if;
  insert into public.oz_links(tg_user_id,user_id) values(p_tg,uid) on conflict do nothing;
  return exists(select 1 from public.oz_links where tg_user_id=p_tg and user_id=uid);
end;
$$;

create function public.oz_unlink_telegram(p_tg bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare uid uuid;
begin
  select user_id into uid from public.oz_links where tg_user_id=p_tg;
  if uid is null then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text, 701));
  delete from public.oz_links where tg_user_id=p_tg and user_id=uid;
  if found then delete from public.oz_pairings where user_id=uid; end if;
end;
$$;
revoke all on function public.oz_unlink_telegram(bigint) from public,anon,authenticated;
grant execute on function public.oz_unlink_telegram(bigint) to service_role;
commit;
