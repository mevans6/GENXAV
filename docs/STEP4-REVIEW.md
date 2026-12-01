# Step 4 handoff audit — December 1, 2026

## Live baseline

The live website returned 404 for `/about` and `/llms.txt`. `/`, `/consulting`, robots, and sitemap returned 200. The homepage contained one ProfessionalService JSON-LD block; consulting had none. The existing topic pages were already live.

## Implemented for review

- `/about` uses `about/index.html`, the existing design, and filesystem directory-index routing. No Vercel configuration change is needed. It states Matt's ownership and 29 years of experience, the supplied services and service areas, hours, both labeled phone numbers, independent-integrator perspective, and links to existing contact/intake routes. Its graph connects AboutPage → Person → Gen X AV Organization using stable IDs.
- `/llms.txt` follows the llmstxt.org Markdown structure: business heading, blockquote summary, key facts, and sections of absolute links with descriptions. It is plain text and includes no private admin/ticket/invitation links.
- Homepage structured data uses HomeAndConstructionBusiness and ProfessionalService with `https://genxav.com/#business`, supplied coverage and hours, the two contacts, logo/image, founder, a service catalog, and the qualified $99 initial-consultation price. Visible hours, coverage, and pricing match the markup. The established headline remains unchanged.
- Consulting adds Service, the conditional $99 USD initial 30-minute Zoom Offer, and FAQPage. Every FAQ answer is copied from the existing visible FAQ; no new claims were added. Provider points to the same business ID. Detailed reviews and further work remain separately quoted.
- `/about` is in the sitemap. Public menus/footer links are static. The existing shared nav script adds the same link to untouched legal templates, with duplicate guards. Robots is unchanged.

## Validation evidence

- Production build and TypeScript checking pass; 113 tests pass. The first suite run exposed an existing flaky signature test whose replacement could leave a UUID beginning with `0` unchanged. The test now guarantees a different character. No payment or reservation runtime code was changed.
- All five JSON-LD blocks parse as JSON. Combined code-snippet validation in the official Schema.org Markup Validator detected 5 top-level items, **0 errors and 0 warnings**. The supplied markup included the homepage, consulting, About, and both existing topic pages. Screenshot evidence was retained outside the repo.
- Local HTTP confirms `/about` = 200 HTML and `/llms.txt` = 200 text/plain. Sitemap, canonicals, robots directives, links, and assets are checked. Preview verification and its exact URL are recorded in the PR.
- Browser review: About at desktop, 375px and 320px; no horizontal overflow. Expanded consulting navigation fits at 1081px. Shared About links appear on the unchanged consulting terms template. Existing consulting intake fields and submit button render; no submission was made.
- `vercel.json`, `robots.txt`, legal/privacy files, dependencies, framework, intake, backend/provider, booking and payment implementation files are unchanged. The existing build only copies the two new static resources; no build step was introduced. The local preview gained directory-index serving to mirror static hosting.

## Needs Matt

The five `TODO(Matt)` comments are in `about/index.html`:

1. Founding year: confirm before publishing history or foundingDate.
2. Certifications: supply verified credentials before making claims.
3. Headshot: supply an approved portrait.
4. Social profiles: confirm identity URLs for sameAs. None were verified in the repo; unrelated booking/provider URLs were not substituted.
5. Client names/reviews: supply approved material and permission before adding testimonials or review markup.

No street address, invented rating/review, award, certification, founding date, profile URL, or portrait was added. ProfessionalService is deprecated in the Schema.org vocabulary but is retained alongside HomeAndConstructionBusiness as the handoff explicitly requests; validator output reports no errors or warnings. See https://schema.org/ProfessionalService and https://schema.org/docs/validator.html.

These changes improve clarity for search and AI tools; they don't guarantee rankings or citations.

The changes are review-only. No merge, production deployment, DNS change, or Vercel settings/configuration change is authorized by this handoff. The live website will retain its baseline until Matt approves and merges the PR.
