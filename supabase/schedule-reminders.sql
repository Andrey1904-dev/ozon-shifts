-- Run only when the project and bot are ready. Supabase default Cron timezone UTC.
-- Enable pg_cron and pg_net using the dashboard if not already enabled.
-- Vault must contain ozon_project_url and ozon_cron_secret, set securely in Dashboard.
-- The same separate random value goes into Edge Function Secrets as OZON_REMINDER_CRON_SECRET.
do $$
begin
  if not exists (select 1 from vault.decrypted_secrets where name='ozon_project_url')
     or not exists (select 1 from vault.decrypted_secrets where name='ozon_cron_secret') then
    raise exception 'Set ozon_project_url and ozon_cron_secret in Vault first';
  end if;
end $$;

select cron.schedule('ozon-reminders-20-ekb','0 15 * * *', $cron$
  select net.http_post(
    url := rtrim((select decrypted_secret from vault.decrypted_secrets where name='ozon_project_url'),'/') || '/functions/v1/ozon-shifts',
    headers := jsonb_build_object('Content-Type','application/json','X-Ozon-Reminder-Secret',(select decrypted_secret from vault.decrypted_secrets where name='ozon_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
$cron$);
-- To turn off globally: select cron.unschedule('ozon-reminders-20-ekb');
