import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { body, db, email, fail, HttpError, rateLimit } from '@lib/server';
import { digest } from '@lib/security';

const schema = z.object({ email: z.email().max(254).transform(value => value.toLowerCase()) });
const message = 'If this email belongs to an administrator, a password reset link will arrive shortly. Check your spam folder. If it does not arrive, try again later.';

export async function POST(request: Request) {
  try {
    const input = schema.parse(await body(request));
    await rateLimit(request, 'admin-password-reset', 5);
    // Limit each mailbox across IP addresses without storing the email in the limit key.
    const mailboxRequest = new Request(request.url);
    await rateLimit(mailboxRequest, `admin-password-reset:${digest(input.email)}`, 3);
    if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM || !process.env.NEXT_PUBLIC_SITE_URL)
      throw new HttpError(503, 'Password recovery is not configured. Please try again later.');
    const auth = db().auth.admin;
    try {
      const { data, error } = await auth.generateLink({ type: 'recovery', email: input.email });
      if (error) {
        // Never log recovery tokens or provider responses, or reveal account existence.
        if (error.status !== 404 && error.code !== 'user_not_found') console.warn('Admin recovery link generation failed');
      } else if (data.user.app_metadata.role === 'admin') {
        const link = new URL('/consulting/admin', process.env.NEXT_PUBLIC_SITE_URL);
        // Fragments are not sent to the website server, analytics or referrers.
        link.hash = new URLSearchParams({ recovery: data.properties.hashed_token }).toString();
        await email(input.email, 'Set your Gen X AV dashboard password',
          `Use this single-use link to choose a new password for your private Gen X AV dashboard:\n\n${link}\n\nThis link expires according to the secure sign-in service's recovery settings. Request a new link if it has expired. If you did not request this email, ignore it. Your password has not changed.`,
          `admin-password-reset:${randomUUID()}`);
      }
    } catch {
      console.warn('Admin recovery email could not be delivered');
    }
    return Response.json({ message });
  } catch (error) { return fail(error); }
}
