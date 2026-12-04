-- Outbox and retention. Consultations themselves are created in 20261204010000.
alter table public.payment_contracts
  add column consultation_id uuid references public.consultations(id),
  add column widget_receipt jsonb;
create index payment_contracts_consultation on public.payment_contracts(consultation_id)
  where consultation_id is not null;

create table public.widget_mail_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('owner','reminder','answer')),
  event_key text not null unique,
  consultation_id uuid references public.consultations(id),
  details jsonb not null default '{}',
  due_at timestamptz not null default now(),
  lease uuid,
  attempts integer not null default 0,
  sending_since timestamptz,
  transport text,
  state text not null default 'queued' check (state in ('queued','sent','cancelled','review')),
  provider_id text
);
create index widget_mail_due on public.widget_mail_jobs(due_at) where state='queued';
create index widget_mail_consultation on public.widget_mail_jobs(consultation_id)
  where consultation_id is not null;
create table public.consultation_file_deletions (
  path text primary key,
  due_at timestamptz not null default now()
);
create index consultation_file_deletions_due on public.consultation_file_deletions(due_at);
alter table public.widget_mail_jobs enable row level security;
alter table public.consultation_file_deletions enable row level security;
revoke all on public.widget_mail_jobs, public.consultation_file_deletions from public, anon, authenticated;
grant select,insert,update,delete on public.widget_mail_jobs, public.consultation_file_deletions to service_role;

create table public.consultation_checkouts (
  id uuid primary key default gen_random_uuid(),
  consultation_id uuid not null references public.consultations(id),
  method text not null,
  created_at timestamptz not null default now(),
  contract_id text,
  payment_url text,
  failed boolean not null default false
);
create index consultation_checkouts_recent on public.consultation_checkouts(consultation_id,method,created_at desc);
alter table public.consultation_checkouts enable row level security;
revoke all on public.consultation_checkouts from public, anon, authenticated;
grant select,insert,update,delete on public.consultation_checkouts to service_role;

-- Serialize admission and cross-origin network retries before calling either provider.
create function public.submit_consultation_checkout(
  p_id uuid,p_widget uuid,p_hash text,p_email text,p_name text,p_locale text,p_landing text,
  p_attempt uuid,p_method text
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare c consultations%rowtype; a consultation_checkouts%rowtype;
begin
  select * into c from consultations where id=p_id for update;
  if not found or c.widget_id is distinct from p_widget or c.resume_hash <> p_hash
     or not c.question_ready or c.status not in ('draft','pending')
     or c.expires_at is null or c.expires_at <= clock_timestamp() then return null; end if;
  if c.status='pending' and c.buyer_email is distinct from p_email then return null; end if;
  select * into a from consultation_checkouts where id=p_attempt;
  if a.id is not null then
    -- Exact replays never create a second invoice, even if they arrive late.
    if a.consultation_id<>p_id or a.method<>p_method or a.failed
       or (a.payment_url is null and a.created_at <= now()-interval '2 minutes')
       or (a.contract_id is not null and not exists(select 1 from payment_contracts pc
         where pc.contract_id=a.contract_id and pc.status='pending')) then return null; end if;
    return jsonb_build_object('state',case when a.payment_url is null then 'busy' else 'ready' end,
      'url',a.payment_url);
  end if;
  -- New browser submissions, tabs and API origins may all supply different keys.
  -- Reuse a recent invoice for the selected method. Serialize creation even if
  -- a second tab selects a different method while the first call is in flight.
  select * into a from consultation_checkouts existing
    where existing.consultation_id=p_id and not existing.failed
      and ((existing.payment_url is null and existing.created_at > now()-interval '2 minutes')
        or (existing.method=p_method and existing.payment_url is not null
          and existing.created_at > now()-interval '10 minutes' and exists(
            select 1 from payment_contracts pc
              where pc.contract_id=existing.contract_id and pc.status='pending')))
    order by (existing.payment_url is null) desc, existing.created_at desc limit 1;
  if a.id is not null then
    return jsonb_build_object('state',case when a.payment_url is null then 'busy' else 'ready' end,
      'url',a.payment_url);
  end if;
  update consultations set status='pending', buyer_email=p_email, buyer_name=p_name, buyer_locale=p_locale,
    checkout_at=coalesce(c.checkout_at,now()), expires_at=coalesce(c.checkout_at,now())+interval '7 days'
    where id=p_id;
  insert into widget_mail_jobs(kind,event_key,consultation_id,due_at,details)
    values ('reminder','reminder/'||p_id,p_id,coalesce(c.checkout_at,now())+interval '1 hour',
      jsonb_build_object('landing',p_landing)) on conflict (event_key) do nothing;
  insert into consultation_checkouts(id,consultation_id,method)
    values(coalesce(p_attempt,gen_random_uuid()),p_id,p_method) returning * into a;
  return jsonb_build_object('state','create','id',a.id);
end $$;

-- Recheck under lock after asynchronous offer/invoice creation, before exposing a payment URL.
create function public.guard_consultation_payment_contract() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  perform 1 from consultations where id=new.consultation_id and widget_id=new.widget_id
    and buyer_email=new.buyer_email and question_ready and status='pending'
    and expires_at > clock_timestamp() for update;
  if not found then raise exception 'Consultation closed' using errcode='23514'; end if;
  return new;
end $$;
create trigger guard_consultation_contract before insert on public.payment_contracts
  for each row when (new.consultation_id is not null) execute function public.guard_consultation_payment_contract();

-- A new confirmation, including the first confirmation of an older pending invoice.
-- Replays of already-active contracts never enqueue historical purchases.
create function public.queue_widget_payment() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare product text; first_contract text; private_content_missing boolean;
begin
  select title into product from payment_catalog where id=new.catalog_id;
  if new.consultation_id is not null then
    -- A late payment still belongs in the ledger after the content has been erased.
    update consultations set
      status=case when status='expired' then 'expired' else 'paid' end,
      paid_contract_id=new.contract_id, paid_at=(new.widget_receipt->>'at')::timestamptz,
      buyer_email=new.buyer_email, buyer_name=new.buyer_name, buyer_locale=new.buyer_locale,
      expires_at=null
      where id=new.consultation_id and status in ('pending','expired') and paid_contract_id is null;
    select paid_contract_id, status='expired' into first_contract, private_content_missing
      from consultations where id=new.consultation_id;
    update widget_mail_jobs set state='cancelled',lease=null,details='{}'
      where event_key='reminder/'||new.consultation_id and state='queued';
  end if;
  insert into widget_mail_jobs(kind,event_key,consultation_id,details)
    values ('owner','owner/'||new.contract_id,new.consultation_id,new.widget_receipt ||
      jsonb_build_object('email',new.buyer_email,'name',new.buyer_name,'product',coalesce(product,new.tier),
        'duplicateOf',case when first_contract<>new.contract_id then first_contract end,
        'contentMissing',private_content_missing))
    on conflict (event_key) do nothing;
  return new;
end $$;
create trigger confirmed_widget_payment after update on public.payment_contracts
  for each row when (new.source='widget' and new.status='active' and old.status in ('pending','failed')
    and new.widget_receipt is not null) execute function public.queue_widget_payment();

create function public.consultation_content_changed() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if old.question_path is not null and old.question_path is distinct from new.question_path then
    insert into consultation_file_deletions(path) values(old.question_path) on conflict do nothing;
  end if;
  if old.answer_path is not null and old.answer_path is distinct from new.answer_path then
    insert into consultation_file_deletions(path) values(old.answer_path) on conflict do nothing;
  end if;
  if new.status='answered' and new.answer_path is not null and new.revision is distinct from old.revision then
    update widget_mail_jobs set state='cancelled',lease=null,details='{}'
      where kind='answer' and consultation_id=new.id and state='queued';
    insert into widget_mail_jobs(kind,event_key,consultation_id,details)
      values('answer','answer/'||new.id||'/'||new.revision,new.id,jsonb_build_object('revision',new.revision)) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger consultation_content_changed after update on public.consultations
  for each row execute function public.consultation_content_changed();

create function public.expire_consultation_content(p_limit integer default 50) returns integer
language plpgsql set search_path = public, pg_temp as $$
declare c record; expired integer := 0;
begin
  for c in select id from consultations where status in ('draft','pending','answered') and expires_at <= now()
      order by expires_at limit least(p_limit,200) for update skip locked
  loop
    update consultations set status='expired', question_text=null, question_path=null, answer_path=null,
      question_ready=false, question_bytes=null, question_mime=null, source_hash=null, resume_hash='',
      buyer_name=case when paid_contract_id is not null then buyer_name end,
      buyer_email=case when paid_contract_id is not null then buyer_email end,
      buyer_locale=case when paid_contract_id is not null then buyer_locale end,
      expires_at=null where id=c.id;
    update widget_mail_jobs set details='{}', state='cancelled', lease=null
      where consultation_id=c.id and kind in ('reminder','answer') and state in ('queued','review');
    delete from consultation_checkouts where consultation_id=c.id;
    expired := expired + 1;
  end loop;
  return expired;
end $$;

create function public.claim_widget_mail() returns setof public.widget_mail_jobs
language sql set search_path = public, pg_temp as $$
  update widget_mail_jobs j set lease=gen_random_uuid(),due_at=now()+interval '3 minutes',attempts=attempts+1
  from (select id from widget_mail_jobs where state='queued' and due_at<=now()
    order by due_at,id limit 1 for update skip locked) candidate
  where candidate.id=j.id returning j.*
$$;

revoke all on function public.submit_consultation_checkout(uuid,uuid,text,text,text,text,text,uuid,text),
  public.guard_consultation_payment_contract(), public.queue_widget_payment(), public.consultation_content_changed(),
  public.expire_consultation_content(integer), public.claim_widget_mail() from public, anon, authenticated;
grant execute on function public.submit_consultation_checkout(uuid,uuid,text,text,text,text,text,uuid,text),
  public.expire_consultation_content(integer), public.claim_widget_mail() to service_role;
