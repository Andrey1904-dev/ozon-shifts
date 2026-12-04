-- Apply after schema.sql (also safe for upgrading the initial app).
begin;
alter table public.oz_links
  add column if not exists reminders_enabled boolean not null default true;
create table if not exists public.oz_reminder_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  shift_day date not null check(shift_day between '2000-01-01' and '2099-12-31'),
  primary key(user_id,shift_day)
);
alter table public.oz_reminder_log enable row level security;
revoke all on public.oz_reminder_log from public, anon, authenticated;
grant select,insert on public.oz_reminder_log to service_role;
create or replace function public.oz_claim_reminder(p_uid uuid,p_day date)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare previous_total bigint;
begin
  -- Serialize reminder claims per account and respect the current opt-out flag.
  perform 1 from public.oz_links where user_id=p_uid and reminders_enabled for update;
  if not found then return null; end if;
  -- Read the override and cycle together after acquiring the account lock.
  if not (
    select coalesce(
      (select status='plan' from public.oz_shifts where user_id=p_uid and day=p_day),
      (select mode='cycle' and p_day>=anchor
          and (p_day-anchor) % (on_days+off_days) < on_days
        from public.oz_settings where user_id=p_uid),
      false
    )
  ) then return null; end if;
  if exists(select 1 from public.oz_reminder_log where user_id=p_uid and shift_day=p_day) then return null; end if;
  select count(*) into previous_total from public.oz_reminder_log where user_id=p_uid;
  insert into public.oz_reminder_log(user_id,shift_day) values(p_uid,p_day);
  return previous_total;
end;
$$;
revoke execute on function public.oz_claim_reminder(uuid,date) from public,anon,authenticated;
grant execute on function public.oz_claim_reminder(uuid,date) to service_role;
commit;
