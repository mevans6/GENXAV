import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { generateLink, sendEmail, limit } = vi.hoisted(() => ({ generateLink: vi.fn(), sendEmail: vi.fn(), limit: vi.fn() }));
vi.mock('../server/lib/server', async importOriginal => ({
  ...await importOriginal<any>(),
  db: () => ({ auth: { admin: { generateLink } } }),
  email: sendEmail,
  rateLimit: limit,
}));
vi.mock('../client/consulting-admin', () => ({ ConsultingAdmin: () => null }));
import { POST } from '../server/routes/admin/password-reset/route';
import { Admin } from '../client/admin';
import { passwordError, takeRecoveryToken } from '../client/admin-auth';

const message = 'If this email belongs to an administrator, a password reset link will arrive shortly. Check your spam folder. If it does not arrive, try again later.';
function request(email = 'admin@example.com', origin = 'https://genxav.com') {
  return new Request('https://genxav.com/api/consulting/admin/password-reset', {
    method: 'POST', headers: { origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ email }),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  process.env.NEXT_PUBLIC_SITE_URL = 'https://genxav.com';
  process.env.RESEND_API_KEY = 'test-placeholder';
  process.env.EMAIL_FROM = 'test@example.com';
  generateLink.mockResolvedValue({ data: { user: { app_metadata: { role: 'admin' } }, properties: { hashed_token: 'private-recovery-token' } }, error: null });
  sendEmail.mockResolvedValue(undefined);
  limit.mockResolvedValue(undefined);
});
describe('administrator recovery boundaries', () => {
  it('emails only admin recovery links using the configured origin and fragment token', async () => {
    const response = await POST(request('ADMIN@example.com'));
    expect(response.status).toBe(200);
    expect(generateLink).toHaveBeenCalledWith({ type: 'recovery', email: 'admin@example.com' });
    expect(sendEmail).toHaveBeenCalledWith('admin@example.com', expect.any(String), expect.stringContaining('https://genxav.com/consulting/admin#recovery=private-recovery-token'), expect.any(String));
    expect(await response.json()).toEqual({ message });
    expect(limit).toHaveBeenCalledTimes(2);
    expect(limit.mock.calls[1][0].headers.get('x-vercel-forwarded-for')).toBeNull();
  });
  it('never sends email for ordinary users or trusts user-editable admin metadata', async () => {
    generateLink.mockResolvedValue({ data: { user: { app_metadata: {}, user_metadata: { role: 'admin' } } }, error: null });
    expect(await (await POST(request())).json()).toEqual({ message });
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it('does not reveal unknown users or delivery failures', async () => {
    generateLink.mockResolvedValueOnce({ data: null, error: { status: 404 } });
    expect(await (await POST(request())).json()).toEqual({ message });
    sendEmail.mockRejectedValueOnce(new Error('private provider error'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await (await POST(request())).json()).toEqual({ message });
    expect(warn).toHaveBeenCalledWith('Admin recovery email could not be delivered');
    warn.mockRestore();
  });
  it('rejects foreign origins and invalid email before touching auth', async () => {
    expect((await POST(request('admin@example.com', 'https://attacker.example'))).status).toBe(403);
    expect((await POST(request('bad-email'))).status).toBe(400);
    expect(generateLink).not.toHaveBeenCalled();
  });
  it('stops when the rate limiter fails', async () => {
    const { HttpError } = await import('../server/lib/server');
    limit.mockRejectedValueOnce(new HttpError(429, 'Try again later.'));
    expect((await POST(request())).status).toBe(429);
    expect(generateLink).not.toHaveBeenCalled();
  });
  it('reports missing email configuration without creating a token', async () => {
    delete process.env.RESEND_API_KEY;
    expect((await POST(request())).status).toBe(503);
    expect(generateLink).not.toHaveBeenCalled();
  });
});
describe('password recovery interface', () => {
  it('clears recovery secrets from the address bar without consuming them', () => {
    const replaceState = vi.fn();
    expect(takeRecoveryToken({ hash: '#recovery=private-token', pathname: '/consulting/admin', search: '' }, { replaceState })).toEqual({ token: 'private-token', invalid: false });
    expect(replaceState).toHaveBeenCalledWith(null, '', '/consulting/admin');
  });
  it('handles expired links and enforces password length and confirmation', () => {
    expect(takeRecoveryToken({ hash: '#error=access_denied&error_description=expired', pathname: '/consulting/admin', search: '' }, { replaceState: vi.fn() }).invalid).toBe(true);
    expect(passwordError('short', 'short')).toMatch('12 characters');
    expect(passwordError('a long passphrase', 'different')).toMatch('do not match');
    expect(passwordError('a long passphrase', 'a long passphrase')).toBe('');
  });
  it('offers recovery before sign-in, and requires an explicit click on recovery links', () => {
    expect(renderToStaticMarkup(React.createElement(Admin))).toContain('Forgot / set password');
    const recovery = renderToStaticMarkup(React.createElement(Admin, { recovery: { token: 'private-token', invalid: false } }));
    expect(recovery).toContain('Continue');
    expect(recovery).not.toContain('private-token');
    expect(recovery).not.toContain('name="password"');
  });
});
