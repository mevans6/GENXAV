import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyIntakeTurnstile } from '../server/lib/intake-turnstile';
import { GET } from '../server/routes/intake/config/route';
const fetcher = vi.fn();
beforeEach(() => {
  vi.stubEnv('TURNSTILE_SITE_KEY', 'public-test-site-key');
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'private-test-secret');
  vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://genxav.com');
  fetcher.mockReset().mockResolvedValue(Response.json({ success: true, hostname: 'genxav.com', action: 'project-intake' }));
  vi.stubGlobal('fetch', fetcher);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('server-side Turnstile enforcement', () => {
  it('verifies the token with Cloudflare and exposes only the public site key', async () => {
    await verifyIntakeTurnstile('test-token', 'project-intake');
    expect(fetcher).toHaveBeenCalledWith('https://challenges.cloudflare.com/turnstile/v0/siteverify', expect.objectContaining({ method: 'POST', body: JSON.stringify({ secret: 'private-test-secret', response: 'test-token' }) }));
    expect(await GET().json()).toEqual({ turnstileSiteKey: 'public-test-site-key' });
  });
  it.each(['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY'])('warns and skips when %s is missing', async key => {
    vi.stubEnv(key, '');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await verifyIntakeTurnstile(undefined, 'consulting-intake');
    expect(fetcher).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    expect(await GET().json()).toEqual({ turnstileSiteKey: '' });
  });
  it.each([undefined, '', 'x'.repeat(2049)])('rejects a missing or oversized token', async token => {
    await expect(verifyIntakeTurnstile(token, 'project-intake')).rejects.toMatchObject({ status: 400 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it.each([
    { success: false, hostname: 'genxav.com', action: 'project-intake' },
    { success: true, hostname: 'attacker.example', action: 'project-intake' },
    { success: true, hostname: 'genxav.com', action: 'consulting-intake' },
  ])('rejects unsuccessful, wrong-host or wrong-form tokens', async result => {
    fetcher.mockResolvedValue(Response.json(result));
    await expect(verifyIntakeTurnstile('test-token', 'project-intake')).rejects.toMatchObject({ status: 400 });
  });
  it('keeps configured verification closed on provider outage', async () => {
    fetcher.mockRejectedValue(Error('timeout'));
    await expect(verifyIntakeTurnstile('test-token', 'consulting-intake')).rejects.toMatchObject({ status: 503 });
  });
});
