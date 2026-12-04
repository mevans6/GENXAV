import { HttpError } from './server';

export function turnstileSiteKey() {
  return process.env.TURNSTILE_SITE_KEY && process.env.TURNSTILE_SECRET_KEY ? process.env.TURNSTILE_SITE_KEY : '';
}

export async function verifyIntakeTurnstile(token: unknown, action: 'project-intake' | 'consulting-intake') {
  if (!turnstileSiteKey()) {
    console.warn('Intake Turnstile check skipped: configure both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.');
    return;
  }
  if (typeof token !== 'string' || !token || token.length > 2048)
    throw new HttpError(400, 'Please complete the security check and try again.');
  let result: { success?: boolean; hostname?: string; action?: string };
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: process.env.TURNSTILE_SECRET_KEY, response: token }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw Error('Verification unavailable');
    result = await response.json();
  } catch {
    throw new HttpError(503, 'The security check is temporarily unavailable. Please try again.');
  }
  const hostname = new URL(process.env.NEXT_PUBLIC_SITE_URL!).hostname;
  if (result.success !== true || result.hostname !== hostname || result.action !== action)
    throw new HttpError(400, 'The security check expired or was unsuccessful. Please try again.');
}
