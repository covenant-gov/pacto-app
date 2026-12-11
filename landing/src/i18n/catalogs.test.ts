import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

describe('v5 layout copy', () => {
  it('uses the locked English nav labels', () => {
    const { layout, home } = getMessages('en');
    expect(layout.navProblem).toBe('Problem');
    expect(layout.navWhat).toBe('What is Pacto');
    expect(layout.navFeatures).toBe('Features');
    expect(layout.navValues).toBe('Values');
    expect(layout.navHowItWorks).toBe('How it works');
    expect(layout.navDownload).toBe('Download');
    expect(layout.skipToContent).toBe('Skip to content');
    expect(layout.footerColElsewhere).toBe('Elsewhere');
    expect(layout.footerOwners).toBe('No owners, just us.');
    expect(layout.footerFoss).toBe('Free and open source · desktop');
    expect(home.problemEyebrow).toBe('Problem');
    expect(home.valuesEyebrow).toBe('Values');
    expect(home.featuresEyebrow).toBe('Features');
    expect(layout).not.toHaveProperty('navAbout');
    expect(layout).not.toHaveProperty('navBlog');
  });

  it('uses the locked Spanish nav labels', () => {
    const { layout, home } = getMessages('es');
    expect(layout.navProblem).toBe('Problema');
    expect(layout.navWhat).toBe('Qué es Pacto');
    expect(layout.navFeatures).toBe('Funciones');
    expect(layout.navValues).toBe('Valores');
    expect(layout.navHowItWorks).toBe('Cómo funciona');
    expect(layout.navDownload).toBe('Descargar');
    expect(layout.skipToContent).toBe('Saltar al contenido');
    expect(layout.footerColElsewhere).toBe('Más');
    expect(layout.footerOwners).toBe('Ningún dueño, solo nosotros.');
    expect(layout.footerFoss).toBe('Software libre · escritorio');
    expect(layout.footerTagline).toBe('Tu comunidad. Tus reglas. Tus datos.');
    expect(home.problemEyebrow).toBe('Problema');
    expect(home.valuesEyebrow).toBe('Valores');
    expect(home.featuresEyebrow).toBe('Funciones');
  });
});

describe('v5 font loading', () => {
  it('requests only Bricolage Grotesque, Manrope and DM Mono', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const layout = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');
    const css = readFileSync(join(here, '../../public/styles.css'), 'utf8');
    const joined = `${layout}\n${css}`;
    expect(layout).toContain('family=Bricolage+Grotesque');
    expect(layout).toContain('family=DM+Mono');
    expect(layout).toContain('family=Manrope');
    expect(joined).not.toMatch(/Host Grotesk|Geist|League Gothic|Fraunces|Instrument Serif|data-font|data-type-switch|type-switch/);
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

function catalogKeys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    catalogKeys(nested, prefix ? `${prefix}.${key}` : key),
  );
}

describe('v5 app mocks', () => {
  it('keeps English and Spanish mocks keys in parity', () => {
    expect(catalogKeys(getMessages('es').mocks)).toEqual(catalogKeys(getMessages('en').mocks));
  });

  it('locks English mock chrome and scene copy', () => {
    const { shared, hero, dm } = getMessages('en').mocks;
    expect(hero.proposalTitle).toBe('Hold the neighborhood assembly every first Thursday');
    expect(hero.voteFor).toBe('Vote for');
    expect(shared.e2e).toBe('End-to-end encrypted');
    expect(dm.friends).toBe('Friends');
  });

  it('locks Spanish mock chrome', () => {
    const { shared, hero, dm } = getMessages('es').mocks;
    expect(hero.crumbChannel).toBe('Gobernanza');
    expect(shared.live).toBe('En vivo');
    expect(shared.e2e).toBe('Cifrado de extremo a extremo');
    expect(dm.friends).toBe('Amigos');
  });

  it('keeps proper names in Spanish', () => {
    const { hero, governance, dm } = getMessages('es').mocks;
    expect(hero.crumbSquad).toBe('Huerta Común');
    expect(hero.msg1Name).toBe('Lucía');
    expect(hero.msg2Name).toBe('Mateo');
    expect(governance.captainWearer).toBe('Lucía');
    expect(governance.title).toBe('# squad-wargame');
    expect(dm.friendAna).toBe('Ana');
    expect(dm.friendMateo).toBe('Mateo');
    expect(dm.friendSofia).toBe('Sofía');
  });

  it('keeps mock markup non-interactive and monolingual', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const dir = join(here, '../components/mocks');
    const files = ['HeroAppMock.astro', 'GovernanceAppMock.astro', 'DmAppMock.astro'];
    for (const name of files) {
      const source = readFileSync(join(dir, name), 'utf8');
      expect(source, name).not.toMatch(/<a[\s>]|<button[\s>]|<input[\s>]|href=|l-en|l-es|data-type-switch/);
    }
  });
});
