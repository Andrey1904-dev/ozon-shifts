-- Run after the pairing migration on a disposable database.
begin;
insert into auth.users(id) values ('53566ccf-88e5-4885-876b-ba2a36482033');
select set_config('request.jwt.claims','{"sub":"53566ccf-88e5-4885-876b-ba2a36482033"}',true);
select set_config('request.jwt.claim.sub','53566ccf-88e5-4885-876b-ba2a36482033',true);
set local role authenticated;
select public.oz_issue_pairing(repeat('a',64));
select public.oz_issue_pairing(repeat('b',64));
do $$ begin
  if has_column_privilege(current_user,'public.oz_pairings','code_hash','INSERT') then
    raise exception 'Direct inserts still allowed';
  end if;
end $$;
reset role;
set local role service_role;
do $$ begin
  if public.oz_consume_pairing(repeat('a',64),701) then raise exception 'Old link still valid'; end if;
  if not public.oz_consume_pairing(repeat('b',64),701) then raise exception 'Newest link did not work'; end if;
  if public.oz_consume_pairing(repeat('b',64),701) then raise exception 'Link can be reused'; end if;
end $$;
reset role;
set local role authenticated;
select public.oz_issue_pairing(repeat('c',64));
reset role;
set local role service_role;
select public.oz_unlink_telegram(701);
do $$ begin
  if public.oz_consume_pairing(repeat('c',64),702) then raise exception 'Unlink did not revoke unused link'; end if;
  if exists(select from public.oz_links where tg_user_id=701) then raise exception 'Link still exists'; end if;
end $$;
rollback;
