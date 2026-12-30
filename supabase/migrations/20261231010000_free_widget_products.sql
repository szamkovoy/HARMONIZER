-- Public forms use the same catalog, but never create a payment or grant access.
alter table public.payment_catalog
  drop constraint payment_catalog_amount_check,
  drop constraint payment_catalog_product_kind_check,
  drop constraint payment_catalog_tier_check,
  drop constraint payment_catalog_after_pay_mode_check,
  add constraint payment_catalog_delivery_check check (
    (product_kind='free' and tier='free' and provider='free' and amount=0
      and lava_offer_id is null and webinar_credits is null and webinar_window_days is null
      and after_pay_mode in ('none','letter','automation'))
    or (product_kind in ('subscription','one_time') and amount>0 and provider<>'free'
      and tier in ('oracle','master','webinar','webinar_pack','book','book_print','spb_practicum',
        'surcharge','yoga_course','diagnostics','consultation','healing_session','talk_30','course')
      and after_pay_mode in ('letter','automation'))
  );

alter table public.email_contacts add column mail_restart_at timestamptz;
-- IDs of deleted widgets are retained for attribution. Account deletion erases its history.
create table public.free_widget_requests (
  id uuid primary key,
  widget_id uuid not null,
  catalog_id uuid not null references public.payment_catalog(id),
  email_key text not null,
  ip_key text,
  user_id uuid references public.users(id) on delete cascade,
  contact_id uuid references public.email_contacts(id) on delete cascade,
  enrollment_id uuid references public.email_automation_enrollments(id) on delete set null,
  status text not null default 'reserved' check(status in ('reserved','sending','done','failed')),
  created_at timestamptz not null default now()
);
alter table public.free_widget_requests enable row level security;
create index free_widget_email on public.free_widget_requests(email_key,created_at desc);
create index free_widget_ip on public.free_widget_requests(ip_key,created_at desc);
create index free_widget_user on public.free_widget_requests(user_id);

-- Reserve before Auth. One click has one UUID across all transport retries.
create function public.reserve_free_widget(p_id uuid,p_widget uuid,p_catalog uuid,p_email text,p_ip_key text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  k text := encode(sha256(convert_to(p_email,'UTF8')),'hex');
  prev free_widget_requests%rowtype;
  uid uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(k,0));
  if p_ip_key is not null then perform pg_advisory_xact_lock(hashtextextended(p_ip_key,1)); end if;
  if not exists(select 1 from payment_widgets w join payment_catalog c on c.id=w.catalog_id
      where w.id=p_widget and w.active and c.active and c.id=p_catalog and c.product_kind='free'
      and w.config->>'consultation' is distinct from 'true') then
    return jsonb_build_object('result','unavailable');
  end if;
  select * into prev from free_widget_requests
    where email_key=k and catalog_id=p_catalog and widget_id=p_widget
      and (id=p_id or created_at>now()-interval '5 seconds')
    order by (id=p_id) desc,created_at desc limit 1;
  if found then
    return jsonb_build_object('result',case prev.status when 'done' then 'done'
      when 'failed' then 'failed' else
        case when prev.id=p_id then 'pending' else 'duplicate' end end);
  end if;
  if exists(select 1 from free_widget_requests where id=p_id)
    or (select count(*) from free_widget_requests where email_key=k and created_at>now()-interval '10 minutes')>=5
    or (select count(*) from free_widget_requests where ip_key=p_ip_key and created_at>now()-interval '10 minutes')>=50
    then return jsonb_build_object('result','too_many'); end if;
  if exists(select 1 from email_contacts where email_normalized=p_email and marketing_status in ('complained','suppressed'))
    then return jsonb_build_object('result','unavailable'); end if;
  select id into uid from auth.users where lower(email)=p_email and deleted_at is null limit 1;
  insert into free_widget_requests(id,widget_id,catalog_id,email_key,ip_key,user_id)
    values(p_id,p_widget,p_catalog,k,p_ip_key,uid);
  return jsonb_build_object('result','reserved','userId',uid);
end;
$$;

-- Contact, reset and restart commit together. Never touch course enrollments or other chains.
create function public.apply_free_widget(p_id uuid,p_email text,p_locale text,p_token text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
  r free_widget_requests%rowtype;
  c payment_catalog%rowtype;
  uid uuid;
  cid uuid;
  eid uuid;
  delay_h int;
begin
  select * into strict r from free_widget_requests where id=p_id and status='reserved'
    and email_key=encode(sha256(convert_to(p_email,'UTF8')),'hex') for update;
  select p.* into strict c from payment_catalog p join payment_widgets w on w.catalog_id=p.id
    where p.id=r.catalog_id and w.id=r.widget_id and w.active and p.active and p.product_kind='free'
      and w.config->>'consultation' is distinct from 'true' for share of p,w;
  select u.id into strict uid from auth.users au join public.users u on u.id=au.id
    where lower(au.email)=p_email and au.deleted_at is null and (r.user_id is null or r.user_id=u.id);
  -- If Auth was slow, an older reservation must not restart a more recent chain.
  perform pg_advisory_xact_lock(hashtextextended(r.email_key,0));
  if exists(select 1 from free_widget_requests newer where newer.email_key=r.email_key
      and newer.catalog_id=r.catalog_id and newer.created_at>r.created_at and newer.status in ('sending','done'))
    then raise exception 'Superseded free request'; end if;
  if c.after_pay_mode='automation' then
    select s.delay_hours into strict delay_h from email_automations a
      join email_automation_steps s on s.automation_id=a.id
      where a.id=c.automation_id and a.trigger_type='manual' and a.is_active
        and not exists(select 1 from users where id=uid and skip_email_automations)
      order by s.position limit 1 for share of a;
  end if;
  insert into email_contacts(email,email_normalized,user_id,source,locale,unsubscribe_token,mail_restart_at)
    values(p_email,p_email,uid,'widget',p_locale,p_token,now())
    on conflict(email_normalized) do update set
      user_id=excluded.user_id, unsubscribe_token=coalesce(email_contacts.unsubscribe_token,excluded.unsubscribe_token),
      marketing_status='active', mailing_phase='active', mailing_exit=null, mail_restart_at=now(),
      mail_skip_left=0, mail_probe_left=0, mail_probe_fails=0, mail_probe_armed=false,
      mail_include=false, mail_awaiting_verdict=false, mail_probe_since=null,
      mail_probe_campaign_id=null, mail_skip_campaign_id=null, updated_at=now()
    where email_contacts.marketing_status in ('active','unsubscribed','exhausted')
      and (email_contacts.user_id is null or email_contacts.user_id=uid)
    returning id into strict cid;
  if c.after_pay_mode='automation' then
    update email_automation_enrollments set status='cancelled',next_step_at=null,updated_at=now()
      where automation_id=c.automation_id and contact_id=cid and status='active' and course_enrollment_id is null;
    insert into email_automation_enrollments(automation_id,contact_id,current_position,next_step_at,cycle_key)
      values(c.automation_id,cid,0,now()+make_interval(hours=>greatest(delay_h,0)),'free:'||p_id)
      returning id into eid;
  end if;
  update free_widget_requests set user_id=uid,contact_id=cid,enrollment_id=eid,
    status=case when c.after_pay_mode='letter' then 'sending' else 'done' end where id=p_id;
  return jsonb_build_object('mode',c.after_pay_mode,'subjects',c.letter_subject_i18n,'bodies',c.letter_body_i18n);
end;
$$;
revoke all on function public.reserve_free_widget(uuid,uuid,uuid,text,text),public.apply_free_widget(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.reserve_free_widget(uuid,uuid,uuid,text,text),public.apply_free_widget(uuid,text,text,text) to service_role;

-- A new subscription resets the unread streak without inventing opens or losing history.
create or replace function public.prepare_general_mailing_round(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.email_contacts
  set mail_include = false
  where mail_include
    and mail_probe_campaign_id is distinct from p_campaign_id;

  with judged as (
    select
      c.id,
      exists (
        select 1
        from public.email_events e
        where e.contact_id = c.id
          and e.campaign_id is not null
          and e.event_type in ('email.opened', 'email.clicked')
          and c.mail_probe_since is not null
          and e.created_at >= c.mail_probe_since
      ) as opened
    from public.email_contacts c
    where c.mail_awaiting_verdict
      and c.mailing_phase = 'resting'
      and c.mail_probe_campaign_id is distinct from p_campaign_id
  )
  update public.email_contacts c
  set
    marketing_status = case
      when j.opened then 'active'
      when c.mail_probe_fails + 1 >= 3 then 'exhausted'
      else c.marketing_status
    end,
    mailing_phase = case
      when j.opened then 'active'
      when c.mail_probe_fails + 1 >= 3 then 'retired'
      else 'resting'
    end,
    mailing_exit = case
      when j.opened then null
      when c.mail_probe_fails + 1 >= 3 then 'probes_failed'
      else null
    end,
    mail_probe_fails = case when j.opened then 0 else c.mail_probe_fails + 1 end,
    mail_skip_left = case
      when j.opened then 0
      when c.mail_probe_fails + 1 >= 3 then 0
      else 6
    end,
    mail_probe_left = 0,
    mail_probe_armed = false,
    mail_include = false,
    mail_awaiting_verdict = false,
    mail_probe_since = null,
    mail_probe_campaign_id = null,
    mail_skip_campaign_id = null,
    updated_at = now()
  from judged j
  where c.id = j.id;

  -- People still on the regular list: six unopened regular letters move them out.
  -- This campaign has not been delivered yet, so it is not part of the streak.
  with opens as (
    select distinct send_id
    from public.email_events
    where send_id is not null
      and campaign_id is not null
      and event_type in ('email.opened', 'email.clicked')
  ),
  letters as (
    select
      s.contact_id, s.created_at,
      (s.status in ('opened', 'clicked') or o.send_id is not null) as opened,
      row_number() over (partition by s.contact_id order by s.created_at, s.id) as n
    from public.email_campaign_sends s
    join public.email_campaigns camp on camp.id = s.campaign_id
    left join opens o on o.send_id = s.id
    where camp.status in ('sent', 'sending', 'paused')
      and camp.id is distinct from p_campaign_id
      and (
        s.status in ('sent', 'delivered', 'opened', 'clicked')
        or o.send_id is not null
      )
  ),
  last_open as (
    select contact_id, max(n) as n
    from letters
    where opened
    group by contact_id
  ),
  streak as (
    select l.contact_id, count(*)::int as tail
    from letters l
    join public.email_contacts c on c.id = l.contact_id
    left join last_open o on o.contact_id = l.contact_id
    where not l.opened
      and (c.mail_restart_at is null or l.created_at >= c.mail_restart_at)
      and l.n > coalesce(o.n, 0)
    group by l.contact_id
  ),
  people as (
    select
      c.id,
      coalesce(st.tail, 0) as tail,
      (lo.contact_id is not null) as ever_read
    from public.email_contacts c
    left join streak st on st.contact_id = c.id
    left join last_open lo on lo.contact_id = c.id
    where c.marketing_status = 'active'
      and c.mailing_phase = 'active'
  )
  update public.email_contacts c
  set
    marketing_status = case when p.ever_read then 'active' else 'exhausted' end,
    mailing_phase = case when p.ever_read then 'resting' else 'retired' end,
    mailing_exit = case when p.ever_read then null else 'never_opened' end,
    mail_skip_left = case when p.ever_read then 6 else 0 end,
    mail_probe_left = 0,
    mail_probe_fails = 0,
    mail_probe_armed = false,
    mail_include = false,
    mail_awaiting_verdict = false,
    mail_probe_since = null,
    mail_probe_campaign_id = null,
    mail_skip_campaign_id = null,
    updated_at = now()
  from people p
  where c.id = p.id
    and p.tail >= 6;

  update public.email_contacts
  set
    mail_probe_left = 2,
    mail_probe_since = now(),
    mail_probe_armed = false,
    mail_include = false,
    mail_probe_campaign_id = null,
    updated_at = now()
  where mailing_phase = 'resting'
    and mail_probe_armed
    and marketing_status = 'active';

  update public.email_contacts
  set
    mail_probe_left = mail_probe_left - 1,
    mail_include = true,
    mail_probe_campaign_id = p_campaign_id,
    mail_awaiting_verdict = (mail_probe_left - 1 = 0),
    updated_at = now()
  where mailing_phase = 'resting'
    and marketing_status = 'active'
    and mail_probe_left > 0
    and mail_probe_campaign_id is distinct from p_campaign_id;

  update public.email_contacts
  set
    mail_skip_left = mail_skip_left - 1,
    mail_skip_campaign_id = p_campaign_id,
    mail_probe_armed = (mail_skip_left - 1 = 0),
    updated_at = now()
  where mailing_phase = 'resting'
    and marketing_status = 'active'
    and mail_probe_left = 0
    and not mail_probe_armed
    and not mail_awaiting_verdict
    and not mail_include
    and mail_skip_left > 0
    and mail_skip_campaign_id is distinct from p_campaign_id;
end;
$$;

-- Free requests create no session. Preserve their unconfirmed accounts until OTP sign-in.
create or replace function public.cleanup_unconfirmed_auth_users(
  p_older_than interval default interval '1 hour'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_ids uuid[];
  v_deleted int := 0;
begin
  -- Strict candidate set (all must hold):
  --   • email_confirmed_at IS NULL  → never completed OTP
  --   • last_sign_in_at IS NULL     → never obtained a session
  --   • created_at older than window
  --   • not admin / payments / contracts
  --   • no onboarded_at / last_seen_at / crm_imported_at on public.users
  select coalesce(array_agg(x.id), '{}'::uuid[])
  into v_ids
  from (
    select au.id
    from auth.users au
    where au.email_confirmed_at is null
      and au.last_sign_in_at is null
      and au.created_at < now() - p_older_than
      and not exists (
        select 1 from public.free_widget_requests r
        where r.user_id = au.id and r.status in ('sending','done')
      )
      and not exists (
        select 1 from public.user_roles ur
        where ur.user_id = au.id and ur.role = 'admin'
      )
      and not exists (
        select 1 from public.payments p where p.user_id = au.id
      )
      and not exists (
        select 1 from public.payment_contracts pc where pc.user_id = au.id
      )
      and not exists (
        select 1 from public.users u
        where u.id = au.id
          and (
            u.onboarded_at is not null
            or u.last_seen_at is not null
            or u.crm_imported_at is not null
          )
      )
    limit 200
  ) x;

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object(
      'deleted', 0,
      'ids', '[]'::jsonb,
      'older_than', p_older_than::text,
      'ran_at', now()
    );
  end if;

  delete from auth.users
  where id = any (v_ids)
    and email_confirmed_at is null
    and last_sign_in_at is null;

  get diagnostics v_deleted = row_count;

  return jsonb_build_object(
    'deleted', v_deleted,
    'candidate_ids', to_jsonb(v_ids),
    'older_than', p_older_than::text,
    'ran_at', now()
  );
end;
$$;
