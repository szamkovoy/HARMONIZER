-- Private content and payment history have independent lifetimes.
create table public.consultations (
  id uuid primary key,
  widget_id uuid references public.payment_widgets(id) on delete set null,
  status text not null default 'draft' check (status in ('draft','pending','paid','answered','expired')),
  resume_hash text not null,
  source_hash text,
  buyer_email text, buyer_name text, buyer_locale text,
  question_text text check (length(question_text) <= 12000),
  question_path text,
  question_bytes integer check (question_bytes between 1 and 16777216),
  question_mime text,
  question_ready boolean not null default false,
  answer_path text,
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  checkout_at timestamptz, paid_at timestamptz, answered_at timestamptz,
  expires_at timestamptz default (now() + interval '24 hours'),
  paid_contract_id text unique
);
alter table public.consultations enable row level security;
revoke all on public.consultations from public, anon, authenticated;
grant select,insert,update,delete on public.consultations to service_role;
create index consultations_recent on public.consultations(created_at desc,id desc);
create index consultations_status_recent on public.consultations(status,created_at desc,id desc);
create index consultations_expiry on public.consultations(expires_at) where expires_at is not null;
create index consultations_source_time on public.consultations(source_hash,created_at);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('consultation-audio','consultation-audio',false,33554432,
        array['audio/webm','audio/mp4','audio/ogg']);

-- Admission and retry share one short transaction; limits also cover anonymous
-- uploads which never reach checkout. Store a keyed digest of the source.
create function public.reserve_consultation_draft(
  p_id uuid,p_widget uuid,p_resume text,p_source text,p_text text,p_path text,p_bytes integer,p_mime text
) returns text language plpgsql set search_path = public, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtext('reserve_consultation_draft'));
  if exists (select 1 from consultations where id=p_id and widget_id=p_widget and status='draft'
    -- A reissued storage upload token expires after two hours. Keep it
    -- inside the draft lifetime so it cannot recreate an erased object.
    and expires_at > now() + case when p_path is null or question_ready then interval '0'
                                  else interval '2 hours 5 minutes' end
    and question_text is not distinct from p_text
    and question_path is not distinct from p_path and question_bytes is not distinct from p_bytes
    and question_mime is not distinct from p_mime) then return 'existing'; end if;
  if exists (select 1 from consultations where id=p_id) then return 'conflict'; end if;
  if (select count(*) from consultations where source_hash=p_source and created_at > now()-interval '1 hour') >= 12
     or (select count(*) from consultations where created_at > now()-interval '1 hour') >= 100
  then return 'limited'; end if;
  insert into consultations(id,widget_id,resume_hash,source_hash,question_text,question_path,question_bytes,question_mime,question_ready)
  values(p_id,p_widget,p_resume,p_source,p_text,p_path,p_bytes,p_mime,p_text is not null);
  return 'created';
end $$;
revoke all on function public.reserve_consultation_draft(uuid,uuid,text,text,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.reserve_consultation_draft(uuid,uuid,text,text,text,text,integer,text) to service_role;
