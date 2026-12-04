import React from 'react';
import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import IntakeForm from '../client/intake-form';

describe('public intake accessibility markup', () => {
  const sources = [
    ['project', () => readFileSync('index.html', 'utf8')],
    ['consulting', () => renderToStaticMarkup(React.createElement(IntakeForm))],
  ] as const;
  it.each(sources)('%s keeps its honeypot outside screen-reader and keyboard navigation', (_name, render) => {
    const html = render();
    const trap = html.match(/<div class="intake-honeypot" aria-hidden="true">([\s\S]*?)<\/div>/)?.[1] || '';
    const input = trap.match(/<input\b[^>]*name="company_website"[^>]*>/)?.[0] || '';
    expect(input).toContain('aria-hidden="true"');
    expect(input).toContain('tabindex="-1"');
    expect(input.toLowerCase()).toContain('autocomplete="off"');
    expect(input).not.toContain('type="hidden"');
    expect(html).toMatch(/<input\b[^>]*type="hidden"[^>]*name="rendered_at"/);
    expect(html).toMatch(/<div\b[^>]*data-intake-verification[^>]*role="group"[^>]*aria-label="Security verification"/);
  });
});
