# Intake spam protection — review and activation

This change is for review on `fix/intake-spam-filter`. No production database migrations, production deployment, DNS changes, or hosting settings are performed by this work.

## Existing paths and delivery

| Form | Browser | Handler | Storage | Owner notification |
| --- | --- | --- | --- | --- |
| Homepage Project Intake | `index.html`, `script.js`, shared `client/intake-guard.ts` | `api/intake.js` → `server/integrator.ts` | `public.inquiries`, category `integrator` | `server/integrator-notifications.ts` → `server/lib/server.ts` email helper → Resend → `matt@genxav.com` |
| Consulting request | `client/intake-form.tsx`, shared `client/intake-guard.ts` | `api/consulting.js` → `server/routes/intake/route.ts` | `public.consulting_requests` plus the existing private attachments/outbox | `server/lib/consulting.ts` → the same email helper → Resend → `SUPPORT_NOTIFY_EMAIL` (normally `consulting@genxav.com`) |

The sender remains `EMAIL_FROM=Gen X AV <intake@genxav.com>`. The scheduled maintenance handler also drains both notification queues; its queries now exclude spam, so skipping the immediate email alone cannot allow a later alert through.

## Behavior

- Both forms carry an off-screen `company_website` honeypot with `aria-hidden`, `tabindex=-1`, and `autocomplete=off`. The old `website` payload name is also recognized. A filled trap or missing/invalid/future timestamp, or an elapsed render time below three seconds, gets the same 201 success shape as a normal submission, without saving a lead or notifying anyone. Existing rate limits still run first.
- Turnstile loads the public site key from `/api/consulting/intake/config`. The secret never leaves the server. Configure a **Managed** widget; its interactive challenge is shown only when needed, remains in keyboard navigation, and does not disable normal submit controls. Failed/expired checks return a retryable form error. The client refreshes consumed tokens after failed submissions.
- Verification checks Cloudflare's result, the expected hostname from `NEXT_PUBLIC_SITE_URL`, and the correct form action. Missing either key intentionally skips verification and logs a warning, as requested. A configured check fails closed on invalid tokens or provider outages.
- `server/lib/spam-config.ts` is the single place for blocked national phone digits, company fragments, domain patterns, and the web-link threshold. `isLikelySpam()` returns the first matching reason. It recognizes HTTP/HTTPS and bare `www` links. Country-code `+1` and punctuation do not bypass the phone block.
- Rule-matched requests are saved with `is_spam=true` and `spam_reason`; normal records explicitly use false/null. Consulting intake uses a service-only wrapper around the existing RPC so attachment ownership, quotas, idempotency, the spam flag, and the owner outbox entry remain transactional. The old RPC remains available for compatibility.
- The consulting worker excludes flagged requests when claiming notifications. It also checks the flag again before preparing an email or downloading attachments. The project worker filters spam before selecting pending notices.
- `/consulting/admin` hides spam on both lists by default. **Show spam** includes flagged rows and their reasons; **Not spam** clears both fields. Only existing administrators can perform this action. Restoring a record makes its existing, undelivered owner notification eligible for the next maintenance run; it does not resend an already-delivered email. Consulting review/invitation/response actions are unavailable while flagged.
- Existing file uploads remain private and retain their origin, size, ownership, expiry, and upload-rate controls. Classification happens at the final intake submission; abandoned/unlinked uploads remain subject to the existing expiry process. This PR does not introduce an upload-validation receipt or change payment/booking flows.

The timestamp and honeypot are bypassable speed bumps. The domain and multiple-link rules can flag real customers, which is why those submissions are quarantined and restorable. These controls reduce intake spam; they do not prevent scraping or scam phone calls.

## Matt's configuration steps

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/), go to **Turnstile → Add site / Add widget**, name the widget Gen X AV, add `genxav.com`, and select **Managed** mode. The free plan works without moving DNS or hosting to Cloudflare. See [widget setup](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/) and [plans](https://developers.cloudflare.com/turnstile/plans/).
2. Add `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` to the appropriate Vercel environment **yourself**. Use the site key and secret key from that widget. Never put the secret key in a public variable, source file, or PR comment. `.env.example` contains empty placeholders for local testing.
3. For an isolated preview, allow its exact hostname in a separate test widget and use a disposable Supabase database and a safe test mail recipient. Set the existing `NEXT_PUBLIC_SITE_URL` to that preview's origin so origin and hostname validation agree. Do not connect test migrations or synthetic submissions to the live `home-av-rescue` database.
4. Review the SQL files below, apply to the isolated database first, and verify the preview. Only Matt should approve production application, merge, and release.

## Migration order (review before any production use)

1. `supabase/migrations/20261204190000_intake_spam_filter.sql`: adds the two columns on both tables, the transactional filtered-intake RPC, and the spam-aware consulting notification claim function. Preserves table grants/RLS and keeps privileged RPC execution limited to `service_role`.
2. Optional: `supabase/migrations/20261204190100_backfill_known_intake_spam.sql`: flags only `deeea76d-a556-4a4a-a063-c31714a0e390` and `ffbd168a-e075-421d-8fb9-6c20bb9f5f29`. Preserves records and `notified_at`.

The application requires the first migration before its new code is enabled. Missing Turnstile keys are supported; missing database columns/RPC are not silently bypassed. Do not use a preview pointing at production to test this branch. No existing reference migrations should be reapplied.

## Verification and remaining checks

- Local HTTP tests exercise the actual adapter, handlers, validation, real PostgreSQL-compatible PGlite database, notification workers, and email helper. External Supabase auth/rate-limit transport and Resend/Cloudflare responses are routed to local fixtures; no production calls or real customer emails occur.
- Normal submissions from both forms persist and produce one captured email from `intake@genxav.com`. Both missing-key mode and configured-success verification are tested. Trap/fast submissions save no lead and send no notification. Quarantined records stay silent across worker runs; restoring them allows delivery.
- Tests cover both sample submissions, phone formatting, all requested rules, wrong/expired/failed verification, hostname/action binding, administrator-only visibility/restoration, preserved RLS/RPC grants, idempotent retries, the optional backfill, and accessible honeypot markup.
- `TODO(Matt)`: browser access was unavailable in this chat. Check desktop/mobile layout and tab/keyboard/screen-reader behavior on both forms and the dashboard, including a Managed interactive challenge, expiry, error recovery, and **Show spam → Not spam**.
- `TODO(Matt)`: create the real widget and test with real Cloudflare keys on an isolated preview. Tests use captured provider responses; real Cloudflare acceptance was not exercised.
- `TODO(Matt)`: verify a real Resend delivery to a controlled recipient in that isolated environment. Local email capture proves the code reaches the sending path, not inbox deliverability.
- `TODO(Matt)`: review the current live schema against the migration assumptions before approving anything on project `gddxneqxyonwcfnoutrv`. Production was not queried or modified by this task.
- `TODO(Matt)`: review the site's privacy disclosure for the added Cloudflare security check before enabling it. Existing legal copy has not been changed.
