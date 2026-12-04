import http from 'node:http';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { pgSupabase } from './support/pg-supabase';

const fakes = vi.hoisted(() => ({ db: null as any }));
vi.mock('../server/lib/server', async original => ({ ...await original<any>(), db: () => fakes.db }));
import { adapt } from '../server/adapter';
import { submit as projectIntake } from '../server/integrator';
import { POST as consultingIntake } from '../server/routes/intake/route';
import { GET as projectLeads, POST as restoreProject } from '../server/routes/integrator-leads/route';
import { GET as consultingLeads, POST as restoreConsulting } from '../server/routes/admin/consulting/route';
import { flushIntegratorNotifications } from '../server/integrator-notifications';
import { flushConsultingNotifications } from '../server/lib/consulting';

let pg: PGlite, server: http.Server, base: string;
const nativeFetch = globalThis.fetch;
const emails: any[] = [];
let turnstileResult: object = { success: false };
const post = (path: string, data: object, token?: string) => nativeFetch(base + path, {
  method: 'POST', headers: { origin: 'https://genxav.com', 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data),
});
const get = (path: string, token = 'admin') => nativeFetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
function payload(extra: object = {}) {
  return { id: crypto.randomUUID(), name: 'Local fixture homeowner', email: 'homeowner@example.com', phone: '(704) 555-0123', company: '', location: 'Charlotte, NC', need: 'Reviewing an AV proposal', description: 'Our existing home theater in Charlotte stops responding. Please help us plan the next step.', attachments: [], consent: true, company_website: '', rendered_at: Date.now() - 10000, ...extra };
}
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec('create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);');
  for (const file of ['supabase/reference-migrations/001_initial.sql', 'supabase/reference-migrations/20261107012503_support_photos_and_notifications.sql', 'supabase/reference-migrations/20261107201451_consulting_intake.sql', 'supabase/genx-integrator-lead-category.sql', 'supabase/migrations/20261204190000_intake_spam_filter.sql'])
    await pg.exec(readFileSync(file, 'utf8'));
  fakes.db = {
    ...pgSupabase(pg),
    auth: { getUser: async (token: string) => ({ data: { user: { app_metadata: { role: token === 'admin' ? 'admin' : 'customer' } } }, error: null }) },
  };
  const routes: Record<string, Record<string, (request: Request) => Promise<Response>>> = {
    '/api/intake': { POST: projectIntake }, '/api/consulting/intake': { POST: consultingIntake },
    '/api/consulting/integrator-leads': { GET: projectLeads, POST: restoreProject },
    '/api/consulting/admin/consulting': { GET: consultingLeads, POST: restoreConsulting },
  };
  server = http.createServer(adapt(async request => routes[new URL(request.url).pathname]?.[request.method]?.(request) || Response.json({}, { status: 404 })));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
}, 30000);
afterAll(async () => { await new Promise<void>(resolve => server?.close(() => resolve())); await pg?.close(); });
beforeEach(async () => {
  await pg.exec('truncate public.inquiries,public.consulting_requests,public.rate_limits cascade');
  emails.length = 0;
  turnstileResult = { success: false };
  for (const [key, value] of Object.entries({ NEXT_PUBLIC_SITE_URL: 'https://genxav.com', NEXT_PUBLIC_SUPABASE_URL: 'https://isolated-fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'local-fixture-only', RESEND_API_KEY: 'local-mail-capture', EMAIL_FROM: 'Gen X AV <intake@genxav.com>', SUPPORT_NOTIFY_EMAIL: 'consulting@genxav.com', TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '' })) vi.stubEnv(key, value);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, options?: RequestInit) => {
    const request = new Request(input, options);
    if (request.url === 'https://isolated-fixture.invalid/rest/v1/rpc/consume_rate_limit') {
      const result = await fakes.db.rpc('consume_rate_limit', await request.json());
      return Response.json(result.error ? { message: result.error.message } : result.data, { status: result.error ? 400 : 200 });
    }
    if (request.url === 'https://isolated-fixture.invalid/auth/v1/user')
      return Response.json({ id: '11111111-1111-4111-8111-111111111111', app_metadata: { role: request.headers.get('Authorization') === 'Bearer admin' ? 'admin' : 'customer' } });
    if (request.url === 'https://challenges.cloudflare.com/turnstile/v0/siteverify') return Response.json(turnstileResult);
    if (request.url !== 'https://api.resend.com/emails') throw Error('Unexpected outbound request in local fixture');
    emails.push(await request.json());
    return Response.json({ id: crypto.randomUUID() });
  }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('local HTTP → real PostgreSQL → captured notification delivery', () => {
  it.each(['/api/intake', '/api/consulting/intake'])('saves a normal %s lead and sends its owner email from intake@genxav.com', async path => {
    const input = payload();
    const response = await post(path, input);
    expect(response.status).toBe(201);
    const table = path === '/api/intake' ? 'inquiries' : 'consulting_requests';
    const result = await pg.query<any>(`select * from public.${table} where id=$1`, [input.id]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ is_spam: false, spam_reason: null });
    expect(emails).toHaveLength(1);
    expect(emails[0].from).toBe('Gen X AV <intake@genxav.com>');
    expect(emails[0].to).toEqual([path === '/api/intake' ? 'matt@genxav.com' : 'consulting@genxav.com']);
    expect(emails[0].text).toContain(input.id);
  });
  it.each(['/api/intake', '/api/consulting/intake'])('silently drops filled traps and too-fast submissions to %s', async path => {
    for (const extra of [{ company_website: 'bot.example' }, { rendered_at: Date.now() }, { rendered_at: undefined }]) {
      expect((await post(path, payload(extra))).status).toBe(201);
    }
    expect((await pg.query('select * from public.inquiries')).rows).toHaveLength(0);
    expect((await pg.query('select * from public.consulting_requests')).rows).toHaveLength(0);
    expect((await pg.query('select * from public.consulting_notifications')).rows).toHaveLength(0);
    expect(emails).toHaveLength(0);
  });
  it.each(['/api/intake', '/api/consulting/intake'])('quarantines %s spam, excludes it from worker mail and normal admin lists, and restores it', async path => {
    const input = payload({ phone: '+1 (716) 214-0133' });
    expect((await post(path, input)).status).toBe(201);
    await flushIntegratorNotifications(); await flushConsultingNotifications();
    expect(emails).toHaveLength(0);
    const project = path === '/api/intake';
    const table = project ? 'inquiries' : 'consulting_requests';
    expect((await pg.query<any>(`select is_spam,spam_reason from public.${table} where id=$1`, [input.id])).rows[0]).toEqual({ is_spam: true, spam_reason: 'blocked_phone' });
    const listPath = project ? '/api/consulting/integrator-leads' : '/api/consulting/admin/consulting';
    const key = project ? 'leads' : 'requests';
    expect((await (await get(listPath)).json())[key]).toHaveLength(0);
    expect((await (await get(listPath + '?show_spam=true')).json())[key]).toHaveLength(1);
    const restored = await post(listPath, { id: input.id, action: 'not_spam' }, 'admin');
    expect(restored.status).toBe(200);
    expect((await pg.query<any>(`select is_spam,spam_reason from public.${table} where id=$1`, [input.id])).rows[0]).toEqual({ is_spam: false, spam_reason: null });
    expect((await (await get(listPath)).json())[key]).toHaveLength(1);
    await flushIntegratorNotifications(); await flushConsultingNotifications();
    expect(emails).toHaveLength(1);
  });
  it('queues the consulting spam flag and owner notice atomically and preserves a manual override on retry', async () => {
    const input = payload({ phone: '7162140133' });
    expect((await post('/api/consulting/intake', input)).status).toBe(201);
    expect((await pg.query('select * from public.claim_consulting_notifications(20)')).rows).toHaveLength(0);
    expect((await pg.query<any>('select attempts from public.consulting_notifications')).rows[0].attempts).toBe(0);
    await post('/api/consulting/admin/consulting', { id: input.id, action: 'not_spam' }, 'admin');
    // Reuse the visitor cookie so the original RPC can recognize the idempotent retry.
    const row = (await pg.query<any>('select * from public.consulting_requests where id=$1', [input.id])).rows[0];
    const result = await fakes.db.rpc('submit_filtered_consulting_request', { p_id: input.id, p_owner: row.visitor_hash, p_name: input.name, p_email: input.email, p_phone: input.phone, p_location: input.location, p_need: input.need, p_description: input.description, p_attachments: [], p_spam_reason: 'blocked_phone' });
    expect(result.error).toBeNull();
    expect((await pg.query<any>('select is_spam from public.consulting_requests where id=$1', [input.id])).rows[0].is_spam).toBe(false);
    expect((await pg.query('select * from public.consulting_notifications')).rows).toHaveLength(1);
  });
  it('does not let spam enter the consultation invitation or response flow', async () => {
    const input = payload({ email: 'pitch@team.example.co' });
    await post('/api/consulting/intake', input);
    for (const action of ['invite', 'respond', 'review']) {
      const response = await post('/api/consulting/admin/consulting', { id: input.id, action, status: 'approved', message: 'Hello' }, 'admin');
      expect(response.status).toBe(409);
    }
    expect(emails).toHaveLength(0);
  });
  it('rejects failed Turnstile verification before database persistence or mail', async () => {
    vi.stubEnv('TURNSTILE_SITE_KEY', 'public-key'); vi.stubEnv('TURNSTILE_SECRET_KEY', 'private-key');
    for (const path of ['/api/intake', '/api/consulting/intake'])
      expect((await post(path, payload({ turnstile_token: 'rejected-token' }))).status).toBe(400);
    expect((await pg.query('select * from public.inquiries')).rows).toHaveLength(0);
    expect((await pg.query('select * from public.consulting_requests')).rows).toHaveLength(0);
    expect(emails).toHaveLength(0);
  });
  it.each(['/api/intake', '/api/consulting/intake'])('saves and emails %s after a successful configured Turnstile check', async path => {
    vi.stubEnv('TURNSTILE_SITE_KEY', 'public-key'); vi.stubEnv('TURNSTILE_SECRET_KEY', 'private-key');
    turnstileResult = { success: true, hostname: 'genxav.com', action: path === '/api/intake' ? 'project-intake' : 'consulting-intake' };
    expect((await post(path, payload({ turnstile_token: 'accepted-fixture-token' }))).status).toBe(201);
    expect(emails).toHaveLength(1);
  });
  it('does not let quarantined notices starve the next legitimate consulting request', async () => {
    await post('/api/consulting/intake', payload({ phone: '7162140133' }));
    const legitimate = payload();
    expect((await post('/api/consulting/intake', legitimate)).status).toBe(201);
    expect(emails).toHaveLength(1);
    expect(emails[0].text).toContain(legitimate.id);
    expect((await pg.query<any>("select n.attempts from public.consulting_notifications n join public.consulting_requests r on r.id=n.request_id where r.is_spam")).rows[0].attempts).toBe(0);
  });
  it('keeps the existing limiter active even for silently discarded bots', async () => {
    for (let i = 0; i < 5; i++) expect((await post('/api/intake', payload({ company_website: 'bot' }))).status).toBe(201);
    expect((await post('/api/intake', payload({ company_website: 'bot' }))).status).toBe(429);
    expect(emails).toHaveLength(0);
  });
  it.each(['/api/consulting/integrator-leads', '/api/consulting/admin/consulting'])('requires administrator access to view or restore %s spam', async path => {
    expect((await get(path + '?show_spam=true', '')).status).toBe(401);
    expect((await get(path + '?show_spam=true', 'ordinary-user')).status).toBe(403);
    expect((await post(path, { id: crypto.randomUUID(), action: 'not_spam' })).status).toBe(401);
    expect((await post(path, { id: crypto.randomUUID(), action: 'not_spam' }, 'ordinary-user')).status).toBe(403);
  });
  it('adds schema without changing RLS or allowing browser roles to invoke the new RPC', async () => {
    expect((await pg.query<any>("select relrowsecurity from pg_class where oid in ('public.inquiries'::regclass,'public.consulting_requests'::regclass)")).rows.every(row => row.relrowsecurity)).toBe(true);
    for (const role of ['anon', 'authenticated']) {
      await pg.exec(`set role ${role}`);
      try {
        await expect(pg.query('select * from public.inquiries')).rejects.toThrow();
        await expect(pg.query("select public.submit_filtered_consulting_request(gen_random_uuid(),'x','x','x','','xx','x','xxx','{}',null)")).rejects.toThrow();
      } finally { await pg.exec('reset role'); }
    }
  });
  it('the optional backfill flags only the reviewed UUIDs and preserves notification history', async () => {
    const ids = ['deeea76d-a556-4a4a-a063-c31714a0e390', 'ffbd168a-e075-421d-8fb9-6c20bb9f5f29', crypto.randomUUID()];
    for (const id of ids) await pg.query("insert into public.inquiries(id,name,email,message,notified_at) values($1,'Fixture','fixture@example.com','Fixture','2026-12-03T18:00:00Z')", [id]);
    await pg.exec(readFileSync('supabase/migrations/20261204190100_backfill_known_intake_spam.sql', 'utf8'));
    for (const [index, id] of ids.entries()) {
      const row = (await pg.query<any>('select is_spam,notified_at from public.inquiries where id=$1', [id])).rows[0];
      expect(row.is_spam).toBe(index < 2);
      expect(new Date(row.notified_at).toISOString()).toBe('2026-12-03T18:00:00.000Z');
    }
  });
});
