import { describe, expect, it } from 'vitest';
import { getMessages } from './index';
import type { Locale } from './types';

const LOCALES: Locale[] = ['en', 'es'];

function switchExceptionsSection(locale: Locale) {
  const heading =
    locale === 'en' ? 'What the switch does not change' : 'Lo que el interruptor no cambia';
  return getMessages(locale).wargame.sections.find((section) => section.heading === heading);
}

describe('wargame switch-exceptions copy', () => {
  it.each(LOCALES)('%s keeps mutiny and offboard on the switch-exceptions section', (locale) => {
    const section = switchExceptionsSection(locale);
    expect(section?.items).toHaveLength(2);
    const joined = section?.items?.join(' ') ?? '';
    expect(joined).toMatch(/51/);
    expect(joined).toContain('Quartermaster');
  });
});

describe('two-party diagram edge emphasis', () => {
  it.each(LOCALES)('%s edges and mutiny line mark actor and target', (locale) => {
    const d = getMessages(locale).howItWorks.diagrams.twoParty;
    for (const edge of d.edges) {
      expect(edge).toContain('class="edge-from"');
      expect(edge).toContain('class="edge-to"');
    }
    expect(d.mutinyLineHtml).toContain('class="edge-from"');
    expect(d.mutinyLineHtml).toContain('class="edge-to"');
    expect(d.mutinyLineHtml).toContain('class="edge-mutiny"');
  });
});
