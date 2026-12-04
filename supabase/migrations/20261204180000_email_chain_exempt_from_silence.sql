-- Silence rules count regular campaigns only.
-- An automation or course letter does not add to the unopened streak
-- and does not return a resting or exhausted contact to the general list.
-- Each new general campaign also rechecks people still on the regular list.

comment on column public.email_contacts.marketing_status is
  'active receives general campaigns. exhausted does not: six regular letters and no campaign open, or three failed probe rounds. A campaign open or click returns exhausted to active. Automation and course chains still send.';

comment on column public.email_contacts.mailing_phase is
  'active: every general campaign. resting: skip mail_skip_left general campaigns, then two probe campaigns. retired: paired with marketing_status exhausted. Chains ignore this phase.';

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
  -- last_open_at is also stamped by automation and course pixels.
  -- Only a regular campaign open or click in this same moment counts.
  if not exists (
    select 1
    from public.email_events e
    where e.contact_id = new.id
      and e.campaign_id is not null
      and e.event_type in ('email.opened', 'email.clicked')
      and e.created_at > now() - interval '2 minutes'
  ) then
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
      s.contact_id,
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
    left join last_open o on o.contact_id = l.contact_id
    where not l.opened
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

-- Reclassify from regular campaign letters only.
-- An automation open (last_open_at without a campaign letter) does not count.
with opens as (
  select distinct send_id
  from public.email_events
  where send_id is not null
    and campaign_id is not null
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
    (lo.contact_id is not null) as ever_read
  from public.email_contacts c
  left join streak st on st.contact_id = c.id
  left join last_open lo on lo.contact_id = c.id
  where c.marketing_status in ('active', 'exhausted')
    and c.mailing_phase in ('active', 'resting', 'retired')
)
update public.email_contacts c
set
  marketing_status = case
    when p.tail >= 6 and not p.ever_read then 'exhausted'
    else 'active'
  end,
  mailing_phase = case
    when p.tail >= 6 and not p.ever_read then 'retired'
    when p.tail >= 6 and p.ever_read then 'resting'
    else 'active'
  end,
  mailing_exit = case
    when p.tail >= 6 and not p.ever_read then 'never_opened'
    else null
  end,
  mail_skip_left = case when p.tail >= 6 and p.ever_read then 6 else 0 end,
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
  and (
    (
      p.tail >= 6
      and not p.ever_read
      and (
        c.marketing_status is distinct from 'exhausted'
        or c.mailing_phase is distinct from 'retired'
        or c.mailing_exit is distinct from 'never_opened'
      )
    )
    or (
      p.tail >= 6
      and p.ever_read
      and (
        c.marketing_status is distinct from 'active'
        or c.mailing_phase is distinct from 'resting'
        or c.mail_skip_left is distinct from 6
      )
    )
    or (
      p.tail < 6
      and (
        c.marketing_status is distinct from 'active'
        or c.mailing_phase is distinct from 'active'
      )
    )
  );
