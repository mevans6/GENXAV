import { z } from 'zod';
import { admin, body, checked, db, fail, HttpError } from '@lib/server';

export async function GET(request: Request) {
  try {
    await admin(request);
    const showSpam = new URL(request.url).searchParams.get('show_spam') === 'true';
    let query = db().from('inquiries')
      .select('id,name,email,message,created_at,notified_at,is_spam,spam_reason')
      .eq('lead_category', 'integrator');
    if (!showSpam) query = query.eq('is_spam', false);
    return Response.json({ leads: checked(await query.order('created_at', { ascending: false }).limit(100)) });
  } catch (error) { return fail(error); }
}

export async function POST(request: Request) {
  try {
    await admin(request);
    const input = z.object({ id: z.uuid(), action: z.literal('not_spam') }).parse(await body(request));
    const result = checked(await db().from('inquiries').update({ is_spam: false, spam_reason: null })
      .eq('id', input.id).eq('lead_category', 'integrator').select('id').maybeSingle());
    if (!result) throw new HttpError(404, 'Project lead unavailable.');
    return Response.json({ saved: true });
  } catch (error) { return fail(error); }
}
