-- Run as an administrator on a disposable database after schema.sql and reminders.sql.
-- All fixture data is rolled back.
begin;
do $$
declare
  uid uuid := gen_random_uuid();
  tg_id bigint := -1;
  anchor_day date := '2026-12-01';
  target_day date := '2026-12-05';
begin
  insert into auth.users(id) values(uid);
  select coalesce(max(tg_user_id),0)+1 into tg_id from public.oz_links;
  insert into public.oz_links(tg_user_id,user_id) values(tg_id,uid);
  insert into public.oz_settings(user_id,anchor) values(uid,anchor_day);

  if public.oz_claim_reminder(uid,anchor_day-1) is not null then
    raise exception 'Day before the cycle was claimed';
  end if;
  if public.oz_claim_reminder(uid,anchor_day+2) is not null then
    raise exception 'Automatic day off was claimed';
  end if;
  insert into public.oz_shifts(user_id,day,status) values(uid,target_day,'off');
  if public.oz_claim_reminder(uid,target_day) is not null then
    raise exception 'A manual day off failed to override the cycle';
  end if;
  update public.oz_shifts set status='done' where user_id=uid and day=target_day;
  if public.oz_claim_reminder(uid,target_day) is not null then
    raise exception 'A worked day was claimed';
  end if;
  update public.oz_settings set mode='manual' where user_id=uid;
  if public.oz_claim_reminder(uid,anchor_day) is not null then
    raise exception 'An unplanned manual day was claimed';
  end if;
  update public.oz_shifts set status='plan' where user_id=uid and day=target_day;
  update public.oz_links set reminders_enabled=false where user_id=uid;
  if public.oz_claim_reminder(uid,target_day) is not null then
    raise exception 'The opt-out flag was ignored';
  end if;
  update public.oz_links set reminders_enabled=true where user_id=uid;
  if public.oz_claim_reminder(uid,target_day) is distinct from 0::bigint then
    raise exception 'Manual shift was not claimed as the first reminder';
  end if;
  if public.oz_claim_reminder(uid,target_day) is not null then
    raise exception 'Same day was claimed twice';
  end if;
  update public.oz_settings set mode='cycle' where user_id=uid;
  if public.oz_claim_reminder(uid,anchor_day) is distinct from 1::bigint then
    raise exception 'Automatic shift did not advance to the next reminder';
  end if;
end;
$$;
rollback;
