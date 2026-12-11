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
  it('keeps a short nav download CTA in BaseLayout', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');
    expect(source).toMatch(/data-label-style="nav"/);
    expect(source).toMatch(/layout: \{ getPacto: m\.layout\.getPacto \}/);
  });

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

describe('v5 how it works copy', () => {
  it('keeps English and Spanish howItWorks keys in parity', () => {
    expect(catalogKeys(getMessages('es').howItWorks)).toEqual(
      catalogKeys(getMessages('en').howItWorks),
    );
  });

  it('locks the How it Works hero kicker', () => {
    expect(getMessages('en').howItWorks.heroKicker).toBe('Pacto');
    expect(getMessages('es').howItWorks.heroKicker).toBe('Pacto');
  });

  it('locks Hats tree alt role names per locale', () => {
    expect(getMessages('en').howItWorks.hatsAlt).toBe(
      'Hats tree explorer showing Top hat with Treasury Safe, Treasury Authority, Quartermaster with Crew wearers, and Mutiny module above Captain and Squad Admin',
    );
    expect(getMessages('es').howItWorks.hatsAlt).toBe(
      'Explorador del árbol de Hats que muestra el Top hat con el Safe de tesorería, la Autoridad del tesoro, el Contramaestre con los portadores de la tripulación, y el módulo de Motín encima del Capitán y el administrador del escuad (Squad Admin)',
    );
  });

  it('keeps How it Works markup monolingual', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const files = [
      join(here, '../components/pages/HowItWorksPage.astro'),
      join(here, '../components/how-it-works/TwoNetworksDiagram.astro'),
      join(here, '../components/how-it-works/MutualBindDiagram.astro'),
      join(here, '../components/how-it-works/TwoPartySystemDiagram.astro'),
      join(here, '../components/how-it-works/GasSponsorshipDiagram.astro'),
    ];
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/l-en|l-es|data-type-switch/);
    }
  });
});

describe('v5 wargame and blog pages', () => {
  const here = dirname(fileURLToPath(import.meta.url));

  it('keeps Wargame and Blog markup monolingual', () => {
    const files = [
      join(here, '../components/pages/WargamePage.astro'),
      join(here, '../components/pages/BlogIndexPage.astro'),
    ];
    for (const file of files) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/l-en|l-es|data-type-switch/);
    }
  });

  it('points Wargame Read Blog at the locale blog index', () => {
    const source = readFileSync(join(here, '../components/pages/WargamePage.astro'), 'utf8');
    expect(source).toContain("localePath(locale, 'blog/')");
    expect(source).toContain("localePath(locale, 'how-it-works/')");
    expect(source).not.toMatch(/substack/i);
  });

  it('keeps Blog Substack as an external noopener action', () => {
    const source = readFileSync(join(here, '../components/pages/BlogIndexPage.astro'), 'utf8');
    expect(source).toContain('https://dpunk1.substack.com');
    expect(source).not.toContain('building-the-network-state-substrate');
    expect(source).toContain('noopener noreferrer');
    expect(source).not.toMatch(/SiteFooter/);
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

describe('v5 home top copy', () => {
  it('keeps English and Spanish home keys in parity', () => {
    expect(catalogKeys(getMessages('es').home)).toEqual(catalogKeys(getMessages('en').home));
  });

  it('locks English hero, problem board, anatomy and moves copy', () => {
    const { home } = getMessages('en');
    expect(home.heroKicker).toBe('Private messaging + governance');
    expect(home.heroPoster).toBe('Ningún dueño, solo nosotros.');
    expect(home.heroPosterAccent).toBe('solo nosotros.');
    expect(home.heroTranslation).toBe('No owners, just us.');
    expect(home.heroTitle).toBe('Your community. Your rules. Your data.');
    expect(home.heroTitleEm).toBe('Your data.');
    expect(home.problemCloseLead).toBe('Pacto starts from a different assumption:');
    expect(home.problemBoardStamp).toBe('One policy change from gone.');
    expect(home.problemBoardRows).toEqual([
      { left: 'Chats', right: 'Readable' },
      { left: 'Member lists', right: 'Sellable' },
      { left: 'Group decisions', right: 'Revocable' },
    ]);
    expect(home.whatAnatomy).toHaveLength(4);
    expect(home.whatAnatomy[0]?.title).toBe('Talk without a middleman.');
    expect(home.whatAnatomy[3]?.label).toBe('Treasury');
    expect(home.movesTitle).toBe("Three moves. Then you're organizing.");
    expect(home.movesLink).toBe('Read How it Works →');
    expect(home.movesSteps).toHaveLength(3);
    expect(home).not.toHaveProperty('aboutHiddenTitle');
    expect(home).not.toHaveProperty('problemImgAlt');
    expect(home).not.toHaveProperty('whatImgAlt');
  });

  it('locks Spanish hero, problem board, anatomy and moves copy', () => {
    const { home } = getMessages('es');
    expect(home.heroKicker).toBe('Mensajería privada + gobernanza');
    expect(home.heroPoster).toBe('Ningún dueño, solo nosotros.');
    expect(home.heroTranslation).toBe('');
    expect(home.heroTitleEm).toBe('Tus datos.');
    expect(home.problemCloseLead).toBe('Pacto parte de otra idea:');
    expect(home.problemBoardYourGroup).toBe('Tu grupo');
    expect(home.problemBoardStamp).toBe('A un cambio de política de desaparecer.');
    expect(home.problemBoardRows[1]).toEqual({
      left: 'Listas de integrantes',
      right: 'Vendibles',
    });
    expect(home.whatAnatomy[1]?.label).toBe('Propuestas');
    expect(home.whatAnatomy[3]?.title).toBe('Manejen la plata juntos.');
    expect(home.movesTitle).toBe('Tres pasos y ya están organizados.');
    expect(home.movesLink).toBe('Lee Cómo funciona →');
    expect(home.movesSteps[0]?.title).toBe('Crea un escuad.');
  });

  it('keeps home section markup monolingual', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const dir = join(here, '../components');
    const files = [
      'Hero.astro',
      'Problem.astro',
      'WhatIsPacto.astro',
      'ThreeMoves.astro',
      'Features.astro',
      'Values.astro',
      'Trust.astro',
      'Resources.astro',
      'Faq.astro',
      'DownloadCta.astro',
    ];
    for (const name of files) {
      const source = readFileSync(join(dir, name), 'utf8');
      expect(source, name).not.toMatch(/l-en|l-es|data-type-switch/);
    }
  });

  it('keeps DownloadCta on a single os-detect primary cta', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/DownloadCta.astro'), 'utf8');
    expect(source).not.toMatch(/Intel/i);
    expect(source).not.toMatch(/data-platform-card/);
    expect(source).toMatch(/id="downloadPrimaryBtn"/);
    expect(source).toMatch(/js-download-btn/);
    expect(source).toMatch(/data-copy-link/);
  });
});

describe('v5 home mid and lower copy', () => {
  it('keeps platform catalogs in English/Spanish parity', () => {
    expect(catalogKeys(getMessages('es').platform)).toEqual(catalogKeys(getMessages('en').platform));
  });

  it('keeps Trust and FAQ keys in English/Spanish parity', () => {
    const keys = (locale: 'en' | 'es') =>
      catalogKeys(getMessages(locale).home).filter((key) => key.startsWith('trust') || key.startsWith('faq'));
    expect(keys('es')).toEqual(keys('en'));
  });

  it('locks English Trust and FAQ copy', () => {
    const { home } = getMessages('en');
    expect(home.trustTitle).toBe('Trust is a structure, not a slogan.');
    expect(home.trustSub).toBe("You don't have to take our word for it.");
    expect(home.trustCards).toHaveLength(3);
    expect(home.trustCards.map((card) => card.title)).toEqual([
      'Open source',
      'Signed builds',
      'No central server to seize',
    ]);
    expect(home.trustCards[0]?.linkLabel).toBe('covenant-gov/pacto-app');
    expect(home.trustBlogCallout).toBe('Learn more at our blog');
    expect(home.faqTitle).toBe('Questions before you move your group.');
    expect(home.faqItems).toHaveLength(6);
    expect(home.faqItems[0]?.answer).not.toMatch(/license/i);
    expect(home.faqItems[2]?.gasLink).toBe('How free gas works');
    expect(home.faqItems[3]?.answer).toBe(
      'Not yet. Pacto is desktop-only for now, on macOS (Apple Silicon), Windows, and Linux.',
    );
    expect(home.faqItems.map((item) => item.question)).not.toContain('How do I know the build is real?');
  });

  it('locks Spanish Trust and FAQ copy', () => {
    const { home } = getMessages('es');
    expect(home.trustTitle).toBe('La confianza es estructura, no eslogan.');
    expect(home.trustCards.map((card) => card.title)).toEqual([
      'Código abierto',
      'Compilaciones firmadas',
      'Ningún servidor central que confiscar',
    ]);
    expect(home.trustBlogCallout).toBe('Conoce más en nuestro blog');
    expect(home.trustCards[1]?.linkLabel).toBe('Verificar una versión');
    expect(home.faqItems).toHaveLength(6);
    expect(home.faqItems[0]?.answer).not.toMatch(/licencia/i);
    expect(home.faqItems[2]?.gasLink).toBe('Así funciona el gas gratis');
    expect(home.faqItems[3]?.answer).toBe(
      'Todavía no. Por ahora Pacto es solo para escritorio: macOS (Apple Silicon), Windows y Linux.',
    );
  });

  it('locks English download and platform copy', () => {
    const { home, platform } = getMessages('en');
    expect(home.downloadBody).toBe(
      'Live now on macOS (Apple Silicon), Linux, and Windows. You can also grab the source and build it yourself.',
    );
    expect(home.downloadNote).toBe('Desktop only for now. No mobile app yet.');
    expect(home.downloadBuildFromSource).toBe('Build from source');
    expect(home.downloadPhoneEyebrow).toBe('On your phone?');
    expect(home.downloadPhoneTitle).toBe('Send the desktop link to yourself.');
    expect(home.downloadMacArch).toBe('Apple Silicon');
    expect(home.downloadWinArch).toBe('Desktop · x64');
    expect(home.downloadLinuxArch).toBe('AppImage · .deb');
    expect(platform.platformNote).toBe('Available for Windows, macOS (Apple Silicon) & Linux');
    expect(platform.copyDesktopLink).toBe('Copy desktop link');
    expect(platform.copySuccess).toBe('Link copied. Paste it into a message to yourself.');
    expect(platform.copyFailure).toBe(
      'Copy failed. The link is github.com/covenant-gov/pacto-app/releases',
    );
  });

  it('locks Spanish download and platform copy', () => {
    const { home, platform } = getMessages('es');
    expect(home.downloadBody).toBe(
      'Ya disponible en macOS (Apple Silicon), Linux y Windows. También puedes tomar el código fuente y compilarlo tú mismo.',
    );
    expect(home.downloadNote).toBe('Por ahora solo para escritorio. Todavía no hay app móvil.');
    expect(home.downloadBuildFromSource).toBe('Compilar desde el código');
    expect(home.downloadPhoneEyebrow).toBe('¿Estás en el celular?');
    expect(home.downloadPhoneTitle).toBe('Envíate el enlace de escritorio.');
    expect(home.downloadWinArch).toBe('Escritorio · x64');
    expect(platform.platformNote).toBe('Disponible para Windows, macOS (Apple Silicon) y Linux');
    expect(platform.copyDesktopLink).toBe('Copiar enlace');
    expect(platform.copySuccess).toBe('Enlace copiado. Pégalo en un mensaje para ti.');
    expect(platform.copyFailure).toBe(
      'No se pudo copiar. El enlace es github.com/covenant-gov/pacto-app/releases',
    );
  });
});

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
