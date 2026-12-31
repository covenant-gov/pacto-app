import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getMessages } from './index';
import type { Locale } from './types';

const LOCALES: Locale[] = ['en', 'es'];

function catalogKeys(value: unknown, prefix = ''): string[] {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return prefix ? [prefix] : [];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, nested]) =>
    catalogKeys(nested, prefix ? `${prefix}.${key}` : key),
  );
}

describe('v2 layout copy', () => {
  it('keeps platform labels on download buttons', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');
    expect(source).toMatch(/layout: \{ getPacto: m\.layout\.getPacto \}/);
  });

  it('uses the locked English nav labels', () => {
    const { layout, home, theme } = getMessages('en');
    expect(layout.navProblem).toBe('Problem');
    expect(layout.navFeatures).toBe('Features');
    expect(layout.navGovernance).toBe('Governance');
    expect(layout.navLayers).toBe('Layers');
    expect(layout.navCompare).toBe('Compare');
    expect(layout.navUseCases).toBe('Use cases');
    expect(layout.navVerify).toBe('Verify');
    expect(layout.navGithub).toBe('GitHub ↗');
    expect(layout.skipToContent).toBe('Skip to content');
    expect(layout.footerLine).toBe('Pacto · Covenant Gov · No analytics, no cookies.');
    expect(layout.footerSource).toBe('Source');
    expect(theme.toLight).toBe('Light');
    expect(theme.toDark).toBe('Dark');
    expect(home.title).toBe('Pacto — Sovereign rooms for unstoppable organizations.');
    expect(layout).not.toHaveProperty('navWhat');
    expect(layout).not.toHaveProperty('navHowItWorks');
    expect(layout).not.toHaveProperty('navBlog');
  });

  it('uses the locked Spanish nav labels', () => {
    const { layout, home, theme } = getMessages('es');
    expect(layout.navProblem).toBe('Problema');
    expect(layout.navFeatures).toBe('Funciones');
    expect(layout.navGovernance).toBe('Gobernanza');
    expect(layout.navLayers).toBe('Capas');
    expect(layout.navCompare).toBe('Comparación');
    expect(layout.navUseCases).toBe('Casos de uso');
    expect(layout.navVerify).toBe('Verificación');
    expect(layout.skipToContent).toBe('Saltar al contenido');
    expect(layout.footerLine).toBe('Pacto · Covenant Gov · Sin analíticas, sin cookies.');
    expect(layout.footerSource).toBe('Código fuente');
    expect(theme.toLight).toBe('Claro');
    expect(theme.toDark).toBe('Oscuro');
    expect(home.title).toBe('Pacto — Salas soberanas para organizaciones imparables.');
  });
});

describe('v2 font loading', () => {
  it('self-hosts Space Mono, Inter, and IBM Plex Mono', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const layout = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');
    const css = readFileSync(join(here, '../../public/styles.css'), 'utf8');
    expect(layout).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(css).toContain('fonts/space-mono-400.woff2');
    expect(css).toContain('fonts/inter-400.woff2');
    expect(css).toContain('fonts/ibm-plex-mono-400.woff2');
    expect(css).not.toMatch(/Bricolage Grotesque|Manrope|DM Mono/);
  });
});

describe('v2 home copy', () => {
  it('keeps English and Spanish home keys in parity', () => {
    expect(catalogKeys(getMessages('es').home)).toEqual(catalogKeys(getMessages('en').home));
  });

  it('locks English problem placeholder copy', () => {
    const { home } = getMessages('en');
    expect(home.problemKicker).toBe('The problem');
    expect(home.problemH2).toBe("Your organization lives on someone else's land.");
    expect(home.heroCtaSecondary).toBe('See how it works');
    expect(home.downloadH2).toBe('Start with one squad.');
  });

  it('locks English hero copy', () => {
    const { home, mocks } = getMessages('en');
    expect(home.heroH1Line1).toBe('Sovereign rooms for');
    expect(home.heroH1Line2).toBe('unstoppable organizations.');
    expect(home.heroSub).toBe(
      'Encrypted rooms and member-run governance for organizers facing censorship and authoritarian pressure.',
    );
    expect(home.heroSub2).toBe('No server to seize. No owner to pressure.');
    expect(home.heroCtaPrimary).toBe('Download Pacto');
    expect(home.heroCtaSecondary).toBe('See how it works');
    expect(home.heroMeta).toBe('macOS · Windows · Linux');
    expect(home.heroMockAria).toBe(
      'Illustrated Pacto desktop client showing encrypted squad chat, governance, and treasury channels',
    );
    expect(mocks.hero.aria).toBe(home.heroMockAria);
    expect(home).not.toHaveProperty('heroKicker');
    expect(home).not.toHaveProperty('howItWorks');
  });

  it('locks Spanish problem placeholder copy', () => {
    const { home } = getMessages('es');
    expect(home.problemKicker).toBe('El problema');
    expect(home.problemH2).toBe('Tu organización vive en terreno ajeno.');
    expect(home.heroCtaSecondary).toBe('Ver cómo funciona');
    expect(home.downloadH2).toBe('Empieza con una escuadra.');
  });

  it('locks Spanish hero copy', () => {
    const { home, mocks } = getMessages('es');
    expect(home.heroH1Line1).toBe('Salas soberanas para');
    expect(home.heroH1Line2).toBe('organizaciones imparables.');
    expect(home.heroSub).toBe(
      'Salas cifradas y gobernanza en manos de sus miembros para quienes organizan frente a la censura y la presión autoritaria.',
    );
    expect(home.heroSub2).toBe('Sin servidor que incautar. Sin dueño al que presionar.');
    expect(home.heroCtaPrimary).toBe('Descargar Pacto');
    expect(home.heroCtaSecondary).toBe('Ver cómo funciona');
    expect(home.heroMeta).toBe('macOS · Windows · Linux');
    expect(home.heroMockAria).toBe(
      'Ilustración de la aplicación de escritorio de Pacto con chat cifrado de escuadra, gobernanza y tesorería',
    );
    expect(mocks.hero.aria).toBe(home.heroMockAria);
  });

  it('keeps homepage markup monolingual and wrap-safe', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const files = [
      join(here, '../components/pages/HomePage.astro'),
      join(here, '../components/Hero.astro'),
      join(here, '../components/ProblemPlaceholder.astro'),
    ];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/l-en|l-es|data-type-switch/);
      expect(source, file).toMatch(/class="wrap/);
    }
  });

  it('keeps platform download buttons on hero and final CTA stubs', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const hero = readFileSync(join(here, '../components/Hero.astro'), 'utf8');
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    expect(hero).toMatch(/id="heroGetPacto"/);
    expect(hero).toMatch(/js-download-btn/);
    expect(hero).toMatch(/href="#features"/);
    expect(hero).toMatch(/class="wrap hero-grid"/);
    expect(home).toMatch(/id="downloadPrimaryBtn"/);
    expect(home).toMatch(/js-download-btn/);
    expect(home).toMatch(/<Hero /);
  });
});

describe('v2 platform and mocks', () => {
  it.each(LOCALES)('%s keeps platform and mocks catalogs', (locale) => {
    expect(getMessages(locale).platform.getPactoFor).toBeTruthy();
    expect(getMessages(locale).mocks.hero.windowTitle).toBeTruthy();
    expect(getMessages(locale).mocks.hero.encryptedPill).toBeTruthy();
  });

  it('keeps protocol jargon out of the hero mock', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/mocks/HeroAppMock.astro'), 'utf8');
    expect(source).not.toMatch(/\bMLS\b|\bE2E\b/);
    expect(getMessages('en').mocks.hero.encryptedPill).toBe('ENCRYPTED · 3 RELAYS');
    expect(getMessages('en').mocks.hero.windowTitle).toBe('PACTO · METRO TENANTS SQUAD');
  });

  it('keeps platform catalogs in English/Spanish parity', () => {
    expect(catalogKeys(getMessages('es').platform)).toEqual(catalogKeys(getMessages('en').platform));
  });

  it('keeps English and Spanish mocks keys in parity', () => {
    expect(catalogKeys(getMessages('es').mocks)).toEqual(catalogKeys(getMessages('en').mocks));
  });
});
