-- Idle ticks stay in Postgres. Due work uses the existing Vault / Vercel cron secret.
create function public.invoke_consultations_cron() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  cron_secret text;
  request_id bigint;
begin
  if not exists (select 1 from public.widget_mail_jobs where state = 'queued' and due_at <= now())
     and not exists (select 1 from public.consultation_file_deletions where due_at <= now())
     and not exists (select 1 from public.consultations
                     where status in ('draft','pending','answered') and expires_at <= now())
  then
    return null;
  end if;
  cron_secret := public._cron_secret('precompute_global_cron_secret');
  if cron_secret is null then
    raise warning 'Vault cron secret missing; skipping consultations';
    return null;
  end if;
  select net.http_post(
    url := 'https://harmonizer-ten.vercel.app/api/cron/consultations',
    headers := jsonb_build_object('content-type','application/json','x-cron-secret',cron_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  ) into request_id;
  return request_id;
end $$;

revoke all on function public.invoke_consultations_cron() from public, anon, authenticated;
grant execute on function public.invoke_consultations_cron() to postgres, service_role;
select cron.schedule('consultations_due_every_five_minutes','*/5 * * * *','select public.invoke_consultations_cron();');
