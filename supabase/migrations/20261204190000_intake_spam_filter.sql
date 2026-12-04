-- REVIEW ONLY: apply to an isolated preview database first. Matt approves production use.
-- Additive columns preserve existing data, table grants, and RLS policies.
begin;
alter table public.inquiries
  add column if not exists is_spam boolean not null default false,
  add column if not exists spam_reason text;
alter table public.consulting_requests
  add column if not exists is_spam boolean not null default false,
  add column if not exists spam_reason text;

-- Reuse the original intake transaction for attachment ownership, quotas, and
-- idempotency. The flag and queued notice commit together: there is no window
-- in which a worker can claim a newly saved spam request as a normal lead.
-- Keep the old RPC intact so the current deployment remains compatible.
create or replace function public.submit_filtered_consulting_request(
  p_id uuid, p_owner text, p_name text, p_email text, p_phone text,
  p_location text, p_need text, p_description text, p_attachments uuid[],
  p_spam_reason text
) returns uuid language plpgsql security definer set search_path='' as $$
declare existed boolean; saved_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_owner,2));
  select exists(select 1 from public.consulting_requests where id=p_id) into existed;
  saved_id := public.submit_consulting_request(p_id,p_owner,p_name,p_email,p_phone,p_location,p_need,p_description,p_attachments);
  -- Retries must not undo an administrator's Not spam decision.
  if not existed then
    update public.consulting_requests
      set is_spam=(p_spam_reason is not null), spam_reason=p_spam_reason
      where id=saved_id;
  end if;
  return saved_id;
end;
$$;
revoke all on function public.submit_filtered_consulting_request(uuid,text,text,text,text,text,text,text,uuid[],text) from public,anon,authenticated;
grant execute on function public.submit_filtered_consulting_request(uuid,text,text,text,text,text,text,text,uuid[],text) to service_role;

-- Quarantined notices remain pending, without alerts or retries consuming work.
-- Clearing is_spam makes an undelivered notice eligible for the existing worker.
create or replace function public.claim_consulting_notifications(p_limit integer default 5)
returns setof public.consulting_notifications language sql security definer set search_path='' as $$
  update public.consulting_notifications n
  set attempts=n.attempts+1, locked_until=now()+interval '5 minutes'
  where n.id in (
    select pending.id from public.consulting_notifications pending
    join public.consulting_requests r on r.id=pending.request_id
    where not r.is_spam and pending.sent_at is null
      and pending.retry_after<=now() and pending.locked_until<=now()
    order by pending.created_at
    limit greatest(1,least(p_limit,20)) for update of pending skip locked
  ) returning n.*;
$$;
-- CREATE OR REPLACE retains existing permissions; explicitly preserve service-only execution.
revoke all on function public.claim_consulting_notifications(integer) from public,anon,authenticated;
grant execute on function public.claim_consulting_notifications(integer) to service_role;
commit;
