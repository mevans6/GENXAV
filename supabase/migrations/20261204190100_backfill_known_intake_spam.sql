-- OPTIONAL, REVIEW ONLY. Run after 20261204190000_intake_spam_filter.sql.
-- Only quarantine the two reviewed inquiries. Do not delete rows or alter notified_at.
begin;
update public.inquiries
set is_spam=true, spam_reason='blocked_phone'
where id in ('deeea76d-a556-4a4a-a063-c31714a0e390'::uuid,
             'ffbd168a-e075-421d-8fb9-6c20bb9f5f29'::uuid);
commit;
