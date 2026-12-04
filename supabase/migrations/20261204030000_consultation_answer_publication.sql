-- Upload reservations outlive the Storage signed PUT (two hours). A path is
-- never reused. GC can therefore retry Storage deletion after a lost response.
create table public.consultation_answer_uploads (
  path text primary key references public.consultation_file_deletions(path) on delete cascade,
  consultation_id uuid not null,
  playback_path text not null unique,
  expected_revision integer not null check (expected_revision >= 0),
  bytes integer not null check (bytes between 1 and 33554432),
  content_type text not null check (content_type in ('audio/mp4','audio/webm','audio/ogg')),
  publish_until timestamptz not null default (now() + interval '1 hour')
);
alter table public.consultation_answer_uploads enable row level security;
revoke all on public.consultation_answer_uploads from public, anon, authenticated;
grant select, insert, delete on public.consultation_answer_uploads to service_role;
-- A crash between issuing a ticket and publishing leaves a durable deletion job.
create function public.queue_consultation_answer_upload() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.consultation_file_deletions(path,due_at)
    values(new.path,clock_timestamp() + interval '3 hours'),
          (new.playback_path,clock_timestamp() + interval '3 hours');
  return new;
end;
$$;
create trigger queue_consultation_answer_upload before insert on public.consultation_answer_uploads
  for each row execute function public.queue_consultation_answer_upload();

create function public.publish_consultation_answer(p_id uuid, p_path text, p_revision integer)
returns integer language plpgsql set search_path = '' as $$
declare
  c public.consultations%rowtype;
  u public.consultation_answer_uploads%rowtype;
  stamp timestamptz;
begin
  select * into c from public.consultations where id = p_id for update;
  if not found then return null; end if;
  select * into u from public.consultation_answer_uploads
    where consultation_id = p_id and path = p_path and expected_revision = p_revision for update;
  stamp := clock_timestamp();
  if not found or u.publish_until <= stamp or c.revision <> p_revision
     or c.status not in ('paid','answered') or c.paid_contract_id is null then return null; end if;
  -- Keep the raw upload queued for deletion after its signed URL expires.
  -- Cancel the deletion of the M4A in the transaction that publishes it.
  delete from public.consultation_file_deletions where path = u.playback_path;
  delete from public.consultation_answer_uploads where path = p_path;
  update public.consultations set status = 'answered', answer_path = u.playback_path,
    revision = revision + 1, answered_at = stamp, expires_at = stamp + interval '30 days'
    where id = p_id returning revision into c.revision;
  -- The lifecycle trigger queues the retired path. Keep Storage occupied
  -- until its original signed upload URL has expired (no upsert allowed).
  if c.answer_path is not null then
    update public.consultation_file_deletions
       set due_at = greatest(due_at, c.answered_at + interval '3 hours')
     where path = c.answer_path;
  end if;
  return c.revision;
end;
$$;

revoke all on function public.publish_consultation_answer(uuid,text,integer),
  public.queue_consultation_answer_upload() from public, anon, authenticated;
grant execute on function public.publish_consultation_answer(uuid,text,integer) to service_role;
