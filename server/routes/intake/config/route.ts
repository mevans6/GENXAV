import { turnstileSiteKey } from '@lib/intake-turnstile';
export function GET() {
  // Only the public site key leaves the server. Incomplete configuration skips both sides.
  return Response.json({ turnstileSiteKey: turnstileSiteKey() }, { headers: { 'Cache-Control': 'no-store' } });
}
