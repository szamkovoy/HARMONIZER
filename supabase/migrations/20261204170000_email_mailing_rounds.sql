-- Mailing engagement rounds.
-- Six delivered letters in a row with no open:
--   never opened any letter → marketing_status exhausted (no more campaigns);
--   opened at least once → resting, skip the next 6 general campaigns,
--   then receive 2 ordinary general campaigns. Three failed rounds → exhausted.
-- A later open or click returns the contact to the regular list.
-- A general campaign is one whose segment is all_contacts. The round advances
-- once, when that campaign first moves to sending.

alter table public.email_contacts
  drop constraint if exists email_contacts_marketing_status_check;

alter table public.email_contacts
  add constraint email_contacts_marketing_status_check
  check (marketing_status in ('active', 'unsubscribed', 'suppressed', 'complained', 'exhausted'));

alter table public.email_contacts
  add column if not exists mailing_phase text not null default 'active'
    check (mailing_phase in ('active', 'resting', 'retired')),
  add column if not exists mailing_exit text
    check (mailing_exit is null or mailing_exit in ('never_opened', 'probes_failed')),
  add column if not exists mail_skip_left int not null default 0,
  add column if not exists mail_probe_left int not null default 0,
  add column if not exists mail_probe_fails int not null default 0,
  add column if not exists mail_probe_armed boolean not null default false,
  add column if not exists mail_include boolean not null default false,
  add column if not exists mail_awaiting_verdict boolean not null default false,
  add column if not exists mail_probe_since timestamptz,
  add column if not exists mail_probe_campaign_id uuid,
  add column if not exists mail_skip_campaign_id uuid;

comment on column public.email_contacts.marketing_status is
  'active receives campaigns. exhausted will not: never opened six letters, or failed three probe rounds. An open or click returns exhausted to active.';

comment on column public.email_contacts.mailing_phase is
  'active: every general campaign. resting: skip mail_skip_left general campaigns, then two probe campaigns. retired: paired with marketing_status exhausted.';

alter table public.email_campaigns
  add column if not exists mailing_round_applied boolean not null default false;

-- ---------------------------------------------------------------------------
-- Open or click brings a resting or exhausted contact back.
-- ---------------------------------------------------------------------------
create or replace function public.email_contacts_revive_on_read()
returns trigger
language plpgsql
as $$
begin
  if new.marketing_status in ('unsubscribed', 'complained', 'suppressed') then
    return new;
  end if;
  if new.mailing_phase = 'active' and new.marketing_status is distinct from 'exhausted' then
    return new;
  end if;
  new.marketing_status := 'active';
  new.mailing_phase := 'active';
  new.mailing_exit := null;
  new.mail_skip_left := 0;
  new.mail_probe_left := 0;
  new.mail_probe_fails := 0;
  new.mail_probe_armed := false;
  new.mail_include := false;
  new.mail_awaiting_verdict := false;
  new.mail_probe_since := null;
  new.mail_probe_campaign_id := null;
  new.mail_skip_campaign_id := null;
  return new;
end;
$$;

drop trigger if exists email_contacts_revive_on_read on public.email_contacts;
create trigger email_contacts_revive_on_read
  before update of last_open_at, last_click_at on public.email_contacts
  for each row
  when (
    new.last_open_at is distinct from old.last_open_at
    or new.last_click_at is distinct from old.last_click_at
  )
  execute function public.email_contacts_revive_on_read();

-- ---------------------------------------------------------------------------
-- One general campaign: judge a finished probe, then skip or include.
-- Idempotent per campaign id.
-- ---------------------------------------------------------------------------
create or replace function public.prepare_general_mailing_round(p_campaign_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Previous campaign's probe flag must not leak into this one.
  update public.email_contacts
  set mail_include = false
  where mail_include
    and mail_probe_campaign_id is distinct from p_campaign_id;

  -- Probe of two letters already finished. This campaign is the verdict.
  with judged as (
    select
      c.id,
      (
        (c.last_open_at is not null and c.mail_probe_since is not null and c.last_open_at >= c.mail_probe_since)
        or (c.last_click_at is not null and c.mail_probe_since is not null and c.last_click_at >= c.mail_probe_since)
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

  -- The sixth skipped campaign armed the next one. This campaign is probe 1.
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

  -- Count this general campaign as one probe letter. Same campaign does not count twice.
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

  -- Everyone else who is resting skips this campaign.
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

revoke all on function public.prepare_general_mailing_round(uuid) from public, anon, authenticated;
grant execute on function public.prepare_general_mailing_round(uuid) to postgres, service_role;

create or replace function public.email_campaigns_apply_mailing_round()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'sending'
     and old.status is distinct from 'sending'
     and coalesce((new.segment_query->>'all_contacts')::boolean, false)
     and not new.mailing_round_applied
  then
    perform public.prepare_general_mailing_round(new.id);
    new.mailing_round_applied := true;
  end if;
  return new;
end;
$$;

drop trigger if exists email_campaigns_apply_mailing_round on public.email_campaigns;
create trigger email_campaigns_apply_mailing_round
  before update on public.email_campaigns
  for each row
  execute function public.email_campaigns_apply_mailing_round();

-- ---------------------------------------------------------------------------
-- First classification from the letters already sent.
-- A letter counts when it was accepted or read. Bounces do not.
-- ---------------------------------------------------------------------------
with opens as (
  select distinct send_id
  from public.email_events
  where send_id is not null
    and event_type in ('email.opened', 'email.clicked')
),
letters as (
  select
    s.contact_id,
    (s.status in ('opened', 'clicked') or o.send_id is not null) as opened,
    row_number() over (partition by s.contact_id order by s.created_at, s.id) as n
  from public.email_campaign_sends s
  join public.email_campaigns camp on camp.id = s.campaign_id
  left join opens o on o.send_id = s.id
  where camp.status in ('sent', 'sending', 'paused')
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
  left join last_open o on o.contact_id = l.contact_id
  where not l.opened
    and l.n > coalesce(o.n, 0)
  group by l.contact_id
),
people as (
  select
    c.id,
    coalesce(st.tail, 0) as tail,
    (
      lo.contact_id is not null
      or c.last_open_at is not null
      or c.last_click_at is not null
    ) as ever_read
  from public.email_contacts c
  left join streak st on st.contact_id = c.id
  left join last_open lo on lo.contact_id = c.id
  where c.marketing_status = 'active'
)
update public.email_contacts c
set
  marketing_status = case when p.ever_read then c.marketing_status else 'exhausted' end,
  mailing_phase = case when p.ever_read then 'resting' else 'retired' end,
  mailing_exit = case when p.ever_read then null else 'never_opened' end,
  mail_skip_left = case when p.ever_read then 6 else 0 end,
  mail_probe_left = 0,
  mail_probe_fails = 0,
  mail_probe_armed = false,
  mail_include = false,
  mail_awaiting_verdict = false,
  updated_at = now()
from people p
where c.id = p.id
  and p.tail >= 6;

-- Resting contacts stay out of a segment unless this round included them.
create or replace function public.email_segment_resolve(
  p_query jsonb,
  p_mode text default 'list'
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set timezone = 'UTC'
as $$
declare
  v_all_contacts boolean := coalesce((p_query->>'all_contacts')::boolean, false);
  v_all_installed boolean := coalesce((p_query->>'all_installed')::boolean, false);
  v_include_demo boolean := coalesce((p_query->>'include_demo')::boolean, false);
  v_include_new_24h boolean := coalesce((p_query->>'include_new_24h')::boolean, false);
  v_not_in_harmonizer boolean := coalesce((p_query->>'not_in_harmonizer')::boolean, false);
  v_email_only boolean := coalesce((p_query->>'email_only')::boolean, false);
  v_tiers text[] := coalesce(
    (select array_agg(x) from jsonb_array_elements_text(coalesce(p_query->'membership_tiers', '[]'::jsonb)) as t(x)),
    '{}'::text[]
  );
  v_statuses text[] := coalesce(
    (select array_agg(x) from jsonb_array_elements_text(coalesce(p_query->'marketing_statuses', '["active"]'::jsonb)) as t(x)),
    array['active']::text[]
  );
  v_locales text[] := coalesce(
    (select array_agg(lower(x)) from jsonb_array_elements_text(coalesce(p_query->'locales', '[]'::jsonb)) as t(x)),
    '{}'::text[]
  );
  v_countries text[] := coalesce(
    (select array_agg(upper(x)) from jsonb_array_elements_text(coalesce(p_query->'country_codes', '[]'::jsonb)) as t(x)),
    '{}'::text[]
  );
  v_email_contains text := nullif(lower(trim(coalesce(p_query->>'email_contains', ''))), '');
  v_last_seen_within int := nullif(p_query->>'last_seen_within_days', '')::int;
  v_last_seen_older int := nullif(p_query->>'last_seen_older_than_days', '')::int;
  v_acc_after date := nullif(p_query->>'account_created_on_or_after', '')::date;
  v_acc_before date := nullif(p_query->>'account_created_on_or_before', '')::date;
  v_onb_after date := nullif(p_query->>'onboarded_on_or_after', '')::date;
  v_onb_before date := nullif(p_query->>'onboarded_on_or_before', '')::date;
  v_needs_app boolean;
  v_now timestamptz := now();
  v_new24h timestamptz := now() - interval '24 hours';
  v_count int;
  v_countries_out text[];
  v_contacts jsonb;
begin
  if v_all_contacts then
    v_all_installed := false;
    v_include_demo := false;
    v_include_new_24h := false;
    v_not_in_harmonizer := false;
    v_email_only := false;
    v_tiers := '{}'::text[];
  elsif v_all_installed then
    v_include_demo := false;
    v_include_new_24h := false;
    v_not_in_harmonizer := false;
    v_email_only := false;
    v_tiers := '{}'::text[];
  end if;

  -- email_contains alone → whole base (same as normalizeEmailSegmentAudience)
  if not (
    v_all_contacts or v_all_installed or v_include_demo or v_include_new_24h
    or v_not_in_harmonizer or v_email_only or cardinality(v_tiers) > 0
  ) then
    if v_email_contains is not null then
      v_all_contacts := true;
    else
      return jsonb_build_object(
        'count', 0,
        'countries', '[]'::jsonb,
        'contacts', '[]'::jsonb,
        'no_audience', true
      );
    end if;
  end if;

  v_needs_app :=
    v_all_installed or v_include_demo or v_include_new_24h
    or v_not_in_harmonizer or v_email_only or cardinality(v_tiers) > 0;

  with base as (
    select
      c.id,
      c.email,
      c.user_id,
      c.source,
      c.marketing_status,
      c.unsubscribe_token,
      coalesce(nullif(trim(u.locale), ''), c.locale) as locale,
      coalesce(c.country_code, u.country_code) as country_code,
      u.membership_tier,
      u.last_seen_at,
      u.created_at as user_created_at,
      u.onboarded_at,
      u.trial_expires_at,
      u.crm_imported_at,
      (
        u.crm_imported_at is not null
        and u.onboarded_at is null
        and u.last_seen_at is null
      ) as is_email_only,
      (
        u.trial_expires_at is not null
        and u.trial_expires_at > v_now
      ) as on_trial
    from public.email_contacts c
    left join public.users u on u.id = c.user_id
    where c.marketing_status = any (v_statuses)
      and (not v_needs_app or c.user_id is not null)
      and (
        cardinality(v_countries) = 0
        or upper(coalesce(c.country_code, u.country_code, '')) = any (v_countries)
      )
      and (
        v_email_contains is null
        or position(v_email_contains in lower(c.email)) > 0
      )
      and (
        coalesce(c.mailing_phase, 'active') = 'active'
        or (c.mail_include and v_all_contacts)
      )
  ),
  filtered as (
    select b.*
    from base b
    where
      case
        when b.user_id is null then
          v_all_contacts
          and v_last_seen_within is null
          and v_acc_after is null and v_acc_before is null
          and v_onb_after is null and v_onb_before is null
        when b.user_created_at is null
          and (v_acc_after is not null or v_acc_before is not null) then false
        when b.onboarded_at is null
          and (v_onb_after is not null or v_onb_before is not null) then false
        when b.membership_tier is null
             and not (v_all_contacts and not v_needs_app) then false
        else
          (
            v_all_contacts
            or v_all_installed
            or (
              (v_include_demo and b.on_trial)
              or (v_include_new_24h and b.user_created_at is not null and b.user_created_at >= v_new24h)
              or (v_not_in_harmonizer and b.onboarded_at is null and not b.is_email_only)
              or (v_email_only and b.is_email_only)
              or (
                cardinality(v_tiers) > 0
                and b.membership_tier = any (v_tiers)
                and not (b.membership_tier = 'free' and b.on_trial)
                and not b.is_email_only
              )
            )
          )
          and (
            v_last_seen_within is null
            or (
              b.last_seen_at is not null
              and (extract(epoch from (v_now - b.last_seen_at)) / 86400.0) <= v_last_seen_within
            )
          )
          and (
            v_last_seen_older is null
            or b.last_seen_at is null
            or (extract(epoch from (v_now - b.last_seen_at)) / 86400.0) >= v_last_seen_older
          )
          and (
            v_acc_after is null
            or (
              b.user_created_at is not null
              and b.user_created_at >= (v_acc_after::timestamp AT TIME ZONE 'UTC')
            )
          )
          and (
            v_acc_before is null
            or (
              b.user_created_at is not null
              and b.user_created_at
                <= ((v_acc_before::text || ' 23:59:59.999')::timestamp AT TIME ZONE 'UTC')
            )
          )
          and (
            v_onb_after is null
            or (
              b.onboarded_at is not null
              and b.onboarded_at >= (v_onb_after::timestamp AT TIME ZONE 'UTC')
            )
          )
          and (
            v_onb_before is null
            or (
              b.onboarded_at is not null
              and b.onboarded_at
                <= ((v_onb_before::text || ' 23:59:59.999')::timestamp AT TIME ZONE 'UTC')
            )
          )
      end
      and (
        cardinality(v_locales) = 0
        or lower(left(coalesce(b.locale, ''), 2)) = any (v_locales)
      )
  )
  select
    count(*)::int,
    coalesce(
      array_agg(distinct upper(f.country_code) order by upper(f.country_code))
        filter (where f.country_code is not null and length(trim(f.country_code)) = 2),
      '{}'::text[]
    ),
    case
      when p_mode = 'count' then '[]'::jsonb
      else coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', f.id,
            'email', f.email,
            'locale', f.locale,
            'country_code', f.country_code,
            'user_id', f.user_id,
            'source', f.source,
            'marketing_status', f.marketing_status,
            'unsubscribe_token', f.unsubscribe_token
          )
          order by f.id
        ),
        '[]'::jsonb
      )
    end
  into v_count, v_countries_out, v_contacts
  from filtered f;

  return jsonb_build_object(
    'count', coalesce(v_count, 0),
    'countries', to_jsonb(coalesce(v_countries_out, '{}'::text[])),
    'contacts', coalesce(v_contacts, '[]'::jsonb),
    'no_audience', false
  );
end;
$$;

revoke all on function public.email_segment_resolve(jsonb, text) from public, anon, authenticated;
grant execute on function public.email_segment_resolve(jsonb, text) to service_role;

comment on function public.email_segment_resolve(jsonb, text) is
  'Admin email segment. Resting contacts are out unless this general campaign includes them (mail_include). Exhausted contacts are not active.';
