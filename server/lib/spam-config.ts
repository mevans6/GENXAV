// Extend these deliberately narrow rules after reviewing actual spam.
// Matches are quarantined, not deleted, so administrators can restore false positives.
export const spamConfig = {
  blockedPhones: ['7162140133'], // National US digits; an optional +1 is normalized away.
  blockedCompanyFragments: ['new york savings'],
  blockedEmailDomains: [/^team\.[a-z0-9-]+\.co$/i],
  maxMessageUrls: 1,
} as const;
