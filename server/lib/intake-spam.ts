import { spamConfig } from './spam-config';

export function isLikelySpam(input: { phone?: string; company?: string; email: string; message: string }): string | null {
  const digits = (input.phone || '').replace(/\D/g, '');
  const phone = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  if (spamConfig.blockedPhones.some(blocked => blocked === phone)) return 'blocked_phone';
  const company = (input.company || '').toLowerCase();
  if (spamConfig.blockedCompanyFragments.some(fragment => company.includes(fragment))) return 'blocked_company';
  const domain = input.email.trim().split('@').at(-1) || '';
  if (spamConfig.blockedEmailDomains.some(pattern => pattern.test(domain))) return 'blocked_email_domain';
  // Count web links, including bare www links, but do not count the www in https://www twice.
  if ((input.message.match(/(?:https?:\/\/|www\.)[^\s<>"']+/gi) || []).length > spamConfig.maxMessageUrls) return 'multiple_message_urls';
  return null;
}

export function isIntakeBot(input: Record<string, unknown>, now = Date.now()): boolean {
  // Retain the legacy trap name so old bot payloads cannot bypass the renamed field.
  if ([input.company_website, input.website].some(value => value != null && (typeof value !== 'string' || value.trim() !== ''))) return true;
  const rendered = typeof input.rendered_at === 'number' || typeof input.rendered_at === 'string' ? Number(input.rendered_at) : NaN;
  // A client timestamp is a speed bump, not proof of humanity; Turnstile supplies that check.
  return !Number.isSafeInteger(rendered) || rendered <= 0 || now - rendered < 3000;
}
