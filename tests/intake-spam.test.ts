import { describe, expect, it } from 'vitest';
import { isIntakeBot, isLikelySpam } from '../server/lib/intake-spam';

const normal = { email: 'homeowner@example.com', phone: '(704) 555-0123', company: '', message: 'Our living room system in Charlotte stopped responding. Can you help troubleshoot?' };
describe('intake spam rules', () => {
  it.each([
    ['Christopher Kelly', 'christopher.s.kelly@team.quailmews.co'],
    ['Jason Kelly', 'jason.kelly41@team.rivertoncouncil.co'],
  ])('quarantines the reviewed %s sample', (_name, email) => {
    expect(isLikelySpam({ ...normal, email, phone: '(716) 214-0133', company: 'New York Savings', message: 'Hi, quick one: do you guys still do smart home setup? My partners want to back home automation companies.' })).toBe('blocked_phone');
  });
  it.each(['7162140133', '716.214.0133', '+1 (716) 214-0133'])('normalizes phone formatting: %s', phone => {
    expect(isLikelySpam({ ...normal, phone })).toBe('blocked_phone');
  });
  it('passes a normal Charlotte homeowner inquiry', () => { expect(isLikelySpam(normal)).toBeNull(); });
  it('matches company fragments case-insensitively, independently of phone', () => {
    expect(isLikelySpam({ ...normal, company: 'The NEW YORK SAVINGS team' })).toBe('blocked_company');
  });
  it.each(['person@team.quailmews.co', 'PERSON@TEAM.riverton-council2.CO'])('matches the rotating email domain: %s', email => {
    expect(isLikelySpam({ ...normal, email })).toBe('blocked_email_domain');
  });
  it.each(['person@team.example.com', 'person@myteam.example.co', 'person@team.example.co.uk'])('does not overmatch similar domain: %s', email => {
    expect(isLikelySpam({ ...normal, email })).toBeNull();
  });
  it('quarantines two web links and allows one https://www link', () => {
    expect(isLikelySpam({ ...normal, message: 'See https://example.com/first and www.example.org/second' })).toBe('multiple_message_urls');
    expect(isLikelySpam({ ...normal, message: 'System details: https://www.example.com/proposal' })).toBeNull();
  });
});
describe('silent bot detection', () => {
  const now = 1800000000000;
  it('silently rejects new and legacy honeypots, including malformed values', () => {
    for (const trap of [{ company_website: 'bot' }, { website: 'bot' }, { company_website: ['bot'] }])
      expect(isIntakeBot({ rendered_at: now - 5000, ...trap }, now)).toBe(true);
  });
  it('accepts exactly three seconds and a numeric form timestamp', () => {
    expect(isIntakeBot({ rendered_at: String(now - 3000), company_website: '' }, now)).toBe(false);
    expect(isIntakeBot({ rendered_at: now - 2999 }, now)).toBe(true);
  });
  it('does not let missing, invalid or future timestamps bypass the minimum', () => {
    for (const rendered_at of [undefined, null, '', 'invalid', now + 1, 0, []])
      expect(isIntakeBot({ rendered_at }, now)).toBe(true);
  });
});
