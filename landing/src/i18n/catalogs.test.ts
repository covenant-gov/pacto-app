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

function catalogStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value === null || typeof value !== 'object') return [];
  if (Array.isArray(value)) return value.flatMap(catalogStrings);
  return Object.values(value as Record<string, unknown>).flatMap(catalogStrings);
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

  it('locks English SEO title, description, keywords, and og alt', () => {
    const { layout, home } = getMessages('en');
    expect(home.title).toBe('Pacto — Sovereign rooms for unstoppable organizations.');
    expect(home.description).toBe(
      'Encrypted rooms and member-run governance for teams that need private, censorship-resistant, and governable comms channels. No server to seize. No owner to pressure.',
    );
    expect(layout.ogImageAlt).toBe('Pacto — Sovereign rooms for unstoppable organizations.');
    expect(layout.keywords).toBe(
      'Pacto, private messenger, encrypted messaging, end-to-end encryption, decentralized, privacy, secure messaging, open source, no metadata, no KYC, no ads, free messaging, governance, nostr',
    );
  });

  it('locks Spanish SEO title, description, keywords, and og alt', () => {
    const { layout, home } = getMessages('es');
    expect(home.title).toBe('Pacto — Salas soberanas para organizaciones imparables.');
    expect(home.description).toBe(
      'Salas cifradas y gobernanza en manos de sus miembros para equipos que necesitan canales de comunicación privados, resistentes a la censura y gobernables. Sin servidor que incautar. Sin dueño al que presionar.',
    );
    expect(layout.ogImageAlt).toBe('Pacto — Salas soberanas para organizaciones imparables.');
    expect(layout.keywords).toBe(
      'Pacto, mensajería privada, cifrado de extremo a extremo, descentralizado, privacidad, mensajería segura, código abierto, sin metadatos, sin KYC, sin anuncios, gobernanza, nostr',
    );
  });

  it('keeps banned jargon out of SEO title, description, keywords, and og alt', () => {
    const banned = /\bblockchain\b|\bcrypto\b|on-chain|\bAztec\b/i;
    for (const locale of LOCALES) {
      const { layout, home } = getMessages(locale);
      expect(home.title, locale).not.toMatch(banned);
      expect(home.description, locale).not.toMatch(banned);
      expect(layout.keywords, locale).not.toMatch(banned);
      expect(layout.ogImageAlt, locale).not.toMatch(banned);
    }
  });

  it('emits Open Graph and Twitter tags from BaseLayout', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const layout = readFileSync(join(here, '../layouts/BaseLayout.astro'), 'utf8');
    expect(layout).toMatch(/property="og:title"/);
    expect(layout).toMatch(/property="og:description"/);
    expect(layout).toMatch(/property="og:image"/);
    expect(layout).toMatch(/property="og:image:alt"/);
    expect(layout).toMatch(/name="twitter:title"/);
    expect(layout).toMatch(/name="twitter:description"/);
    expect(layout).toMatch(/name="twitter:image"/);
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

  it('drops unused v5 home keys', () => {
    for (const locale of LOCALES) {
      const { home } = getMessages(locale);
      expect(home, locale).not.toHaveProperty('faqTitle');
      expect(home, locale).not.toHaveProperty('whatTitle');
      expect(home, locale).not.toHaveProperty('trustTitle');
      expect(home, locale).toHaveProperty('problemKicker');
      expect(home, locale).toHaveProperty('downloadCtaSecondary');
      expect(home, locale).toHaveProperty('compareSignal');
      expect(home, locale).toHaveProperty('layersL1');
      expect(home, locale).toHaveProperty('heroMockAria');
    }
  });

  it('locks English problem placeholder copy', () => {
    const { home } = getMessages('en');
    expect(home.problemKicker).toBe('The problem');
    expect(home.problemH2).toBe('Your organization is governed by your digital landlord.');
    expect(home.problemH2Highlight).toBe('digital landlord');
    expect(home.problemH2).toContain(home.problemH2Highlight);
    expect(home.problemThesis).toBe(
      'Organizations use online activism to bring people IRL into the streets. Current social and community applications are not built to govern what comes after a successful mobilization.',
    );
    expect(home.problemThesisNeeds).toBe('Community governance needs robust infrastructure:');
    expect(home.problemThesisPoints).toEqual([
      'Decentralization provides censorship resistance.',
      'Privacy allows ideas, tactics, and strategy to develop.',
      'Governance integrates the application with real-world power dynamics.',
    ]);
    expect(home.heroCtaSecondary).toBe('See how it works');
    expect(home.downloadH2).toBe('Start with one squad.');
  });

  it('locks English hero copy', () => {
    const { home, mocks } = getMessages('en');
    expect(home.heroH1Line1).toBe('Sovereign rooms for');
    expect(home.heroH1Line2).toBe('unstoppable organizations.');
    expect(home.heroSub).toBe(
      'Encrypted rooms and member-run governance for teams that need private, censorship-resistant, and governable comms channels',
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
    expect(home.problemH2).toBe('Tu organización está gobernada por tu arrendador digital.');
    expect(home.problemH2Highlight).toBe('arrendador digital');
    expect(home.problemH2).toContain(home.problemH2Highlight);
    expect(home.problemThesis).toBe(
      'Las organizaciones usan el activismo en línea para llevar a la gente IRL a las calles. Las aplicaciones sociales y comunitarias actuales no están hechas para gobernar lo que sigue a una movilización exitosa.',
    );
    expect(home.problemThesisNeeds).toBe(
      'La gobernanza comunitaria necesita una infraestructura robusta:',
    );
    expect(home.problemThesisPoints).toEqual([
      'La descentralización aporta resistencia a la censura.',
      'La privacidad permite que las ideas, las tácticas y la estrategia se desarrollen.',
      'La gobernanza integra la aplicación con las dinámicas de poder del mundo real.',
    ]);
    expect(home.heroCtaSecondary).toBe('Ver cómo funciona');
    expect(home.downloadH2).toBe('Empieza con un escuad.');
  });

  it('locks Spanish hero copy', () => {
    const { home, mocks } = getMessages('es');
    expect(home.heroH1Line1).toBe('Salas soberanas para');
    expect(home.heroH1Line2).toBe('organizaciones imparables.');
    expect(home.heroSub).toBe(
      'Salas cifradas y gobernanza en manos de sus miembros para equipos que necesitan canales de comunicación privados, resistentes a la censura y gobernables',
    );
    expect(home.heroSub2).toBe('Sin servidor que incautar. Sin dueño al que presionar.');
    expect(home.heroCtaPrimary).toBe('Descargar Pacto');
    expect(home.heroCtaSecondary).toBe('Ver cómo funciona');
    expect(home.heroMeta).toBe('macOS · Windows · Linux');
    expect(home.heroMockAria).toBe(
      'Ilustración de la aplicación de escritorio de Pacto con chat cifrado de escuad, gobernanza y tesorería',
    );
    expect(mocks.hero.aria).toBe(home.heroMockAria);
  });

  it('keeps homepage markup monolingual and wrap-safe', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const files = [
      join(here, '../components/pages/HomePage.astro'),
      join(here, '../components/Hero.astro'),
      join(here, '../components/ProblemPlaceholder.astro'),
      join(here, '../components/Features.astro'),
      join(here, '../components/GovernanceAccess.astro'),
      join(here, '../components/FourLayers.astro'),
      join(here, '../components/Comparison.astro'),
      join(here, '../components/UseCases.astro'),
      join(here, '../components/Partners.astro'),
      join(here, '../components/VerifyLimits.astro'),
      join(here, '../components/DownloadCta.astro'),
    ];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/l-en|l-es|data-type-switch/);
      if (!file.endsWith('HomePage.astro')) {
        expect(source, file).toMatch(/class="wrap/);
      }
    }
  });

  it('keeps platform download buttons on hero and final CTA', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const hero = readFileSync(join(here, '../components/Hero.astro'), 'utf8');
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    const download = readFileSync(join(here, '../components/DownloadCta.astro'), 'utf8');
    expect(hero).toMatch(/id="heroGetPacto"/);
    expect(hero).toMatch(/js-download-btn/);
    expect(hero).toMatch(/href="#features"/);
    expect(hero).toMatch(/class="wrap hero-grid"/);
    expect(download).toMatch(/id="downloadPrimaryBtn"/);
    expect(download).toMatch(/js-download-btn/);
    expect(download).toMatch(/data-label-style="get"/);
    expect(home).toMatch(/<Hero /);
    expect(home).toMatch(/<Features /);
    expect(home).toMatch(/<GovernanceAccess /);
    expect(home).toMatch(/<FourLayers /);
    expect(home).toMatch(/<Comparison /);
    expect(home).toMatch(/<VerifyLimits /);
    expect(home).toMatch(/<DownloadCta /);
  });
});

const FEATURE_JARGON =
  /\bMLS\b|NIP-17|AES-256-GCM|\bBlossom\b|\bE2E\b|\bblockchain\b|\bcrypto\b|on-chain|coming soon/i;

const FEATURE_MOCKS = [
  'OrganizeMock.astro',
  'CommunicateMock.astro',
  'FilesMock.astro',
  'GovernMock.astro',
  'FinanceMock.astro',
  'CommonsMock.astro',
] as const;

function featureCatalog(locale: Locale) {
  const { home, mocks } = getMessages(locale);
  return {
    featuresKicker: home.featuresKicker,
    featuresH2: home.featuresH2,
    featuresLede: home.featuresLede,
    organize: {
      kicker: home.featuresOrganizeKicker,
      h3: home.featuresOrganizeH3,
      body: home.featuresOrganizeBody,
      facts: home.featuresOrganizeFacts,
    },
    communicate: {
      kicker: home.featuresCommunicateKicker,
      h3: home.featuresCommunicateH3,
      body: home.featuresCommunicateBody,
      facts: home.featuresCommunicateFacts,
    },
    files: {
      kicker: home.featuresFilesKicker,
      h3: home.featuresFilesH3,
      body: home.featuresFilesBody,
      facts: home.featuresFilesFacts,
    },
    govern: {
      kicker: home.featuresGovernKicker,
      h3: home.featuresGovernH3,
      body: home.featuresGovernBody,
      facts: home.featuresGovernFacts,
    },
    finance: {
      kicker: home.featuresFinanceKicker,
      h3: home.featuresFinanceH3,
      body: home.featuresFinanceBody,
      facts: home.featuresFinanceFacts,
    },
    commons: {
      kicker: home.featuresCommonsKicker,
      h3: home.featuresCommonsH3,
      body: home.featuresCommonsBody,
      facts: home.featuresCommonsFacts,
    },
    mocks: {
      organize: mocks.organize,
      communicate: mocks.communicate,
      files: mocks.files,
      govern: mocks.govern,
      finance: mocks.finance,
      commons: mocks.commons,
    },
  };
}

describe('v2 feature tour copy', () => {
  it('locks English feature copy', () => {
    const { home } = getMessages('en');
    expect(home.featuresKicker).toBe('Features');
    expect(home.featuresH2).toBe('Everything an organization needs in one desktop app.');
    expect(home.featuresLede).toBe(
      'Built for chapters, committees, and partner coalitions — without handing control to a workspace owner.',
    );
    expect(home.featuresOrganizeKicker).toBe('01 · Organize');
    expect(home.featuresOrganizeH3).toBe('Squads, channels, and upgradable roles.');
    expect(home.featuresOrganizeBody).toBe(
      "Structure chapters, committees, and partner organizations with dedicated channels and announcements. Roles come from the group's governance, not from whoever created the room.",
    );
    expect(home.featuresOrganizeFacts).toEqual([
      'Squads & partner pairs',
      'Announcements & channels',
      'Revocable officer roles',
    ]);
    expect(home.featuresCommunicateKicker).toBe('02 · Communicate');
    expect(home.featuresCommunicateH3).toBe('Encrypted group chat and direct messages.');
    expect(home.featuresCommunicateBody).toBe(
      "Squad channels use end-to-end encryption with keys kept on members' devices, and direct messages hide who sent them from relays. Messages route across independent relays your group can swap anytime.",
    );
    expect(home.featuresCommunicateFacts).toEqual([
      'Encrypted group chat',
      'Sender-hidden DMs',
      'Swappable message relays',
    ]);
    expect(home.featuresFilesKicker).toBe('03 · Share files');
    expect(home.featuresFilesH3).toBe('Encrypted files, never readable by the host.');
    expect(home.featuresFilesBody).toBe(
      'Drop briefs, flyers, and photos straight into channels or direct messages. Each file is encrypted with a fresh key on your machine before it ever touches a media host, so the server stores only files it cannot read.',
    );
    expect(home.featuresFilesFacts).toEqual([
      'Separate key for each file',
      'Works in channels & DMs',
      'Independent file hosts',
    ]);
    expect(home.featuresGovernKicker).toBe('04 · Govern');
    expect(home.featuresGovernH3).toBe('Proposals, votes, and recalls on the record.');
    expect(home.featuresGovernBody).toBe(
      'Keep deliberation in encrypted chat and turn decisions into formal proposals with quorums and deadlines. Every vote tally settles on a public distributed ledger so any member — including those who lost — can recount it.',
    );
    expect(home.featuresGovernFacts).toEqual([
      'Quorums & deadlines',
      'Majority or council rules',
      'Recountable tallies',
    ]);
    expect(home.featuresFinanceKicker).toBe('05 · Finance');
    expect(home.featuresFinanceH3).toBe('Shared treasury with multi-member approval.');
    expect(home.featuresFinanceBody).toBe(
      'Hold group funds in a multi-signature account that only moves when the required members approve. No bank can freeze it alone, no single treasurer can drain it, and members can check balances in the app.',
    );
    expect(home.featuresFinanceFacts).toEqual([
      'Multi-approval account',
      'No single custodian',
      'Sponsored member fees',
    ]);
    expect(home.featuresCommonsKicker).toBe('06 · Commons');
    expect(home.featuresCommonsH3).toBe(
      'Coordinate in the open without exposing your private rooms.',
    );
    expect(home.featuresCommonsBody).toBe(
      'Commons is a public, unencrypted square where allied organizations post time-limited broadcasts and find each other by topic. Turning Commons on for a squad publishes a discovery card while keeping your private channels closed and encrypted.',
    );
    expect(home.featuresCommonsFacts).toEqual([
      'Public & unencrypted by design',
      'Opt-in squad broadcasts',
      'Private rooms stay sealed',
    ]);
  });

  it('locks Spanish feature copy', () => {
    const { home } = getMessages('es');
    expect(home.featuresKicker).toBe('Funciones');
    expect(home.featuresH2).toBe(
      'Todo lo que necesita una organización en una sola aplicación de escritorio.',
    );
    expect(home.featuresLede).toBe(
      'Pensada para capítulos, comités y coaliciones aliadas, sin entregar el control al dueño de un espacio de trabajo.',
    );
    expect(home.featuresOrganizeKicker).toBe('01 · Organizar');
    expect(home.featuresOrganizeH3).toBe('Escuads, canales y roles actualizables.');
    expect(home.featuresOrganizeBody).toBe(
      'Organiza capítulos, comités y organizaciones aliadas con canales dedicados y anuncios. Los roles nacen de la gobernanza del grupo, no de quien creó la sala.',
    );
    expect(home.featuresOrganizeFacts).toEqual([
      'Escuads y pares aliados',
      'Anuncios y canales',
      'Roles revocables',
    ]);
    expect(home.featuresCommunicateKicker).toBe('02 · Comunicar');
    expect(home.featuresCommunicateH3).toBe('Chat grupal y mensajes directos cifrados.');
    expect(home.featuresCommunicateBody).toBe(
      'Los canales de escuad usan cifrado de extremo a extremo con llaves guardadas en el dispositivo de cada miembro, y los mensajes directos ocultan al remitente frente a los repetidores. Los mensajes viajan por repetidores independientes que el grupo puede cambiar en cualquier momento.',
    );
    expect(home.featuresCommunicateFacts).toEqual([
      'Chat grupal cifrado',
      'Mensajes directos con remitente oculto',
      'Repetidores intercambiables',
    ]);
    expect(home.featuresFilesKicker).toBe('03 · Compartir archivos');
    expect(home.featuresFilesH3).toBe('Archivos cifrados que el servidor nunca puede leer.');
    expect(home.featuresFilesBody).toBe(
      'Comparte informes, volantes y fotos en canales o mensajes directos. Cada archivo se cifra con una llave nueva en tu computador antes de subirlo, así el servidor solo guarda archivos que no puede leer.',
    );
    expect(home.featuresFilesFacts).toEqual([
      'Una llave distinta por archivo',
      'En canales y mensajes directos',
      'Servidores de archivos independientes',
    ]);
    expect(home.featuresGovernKicker).toBe('04 · Gobernar');
    expect(home.featuresGovernH3).toBe('Propuestas, votaciones y revocatorias verificables.');
    expect(home.featuresGovernBody).toBe(
      'Mantén el debate en el chat cifrado y convierte las decisiones en propuestas formales con cuórum y plazos. Cada conteo queda en un registro distribuido público para que cualquier miembro —incluso quien perdió— pueda volver a contarlo.',
    );
    expect(home.featuresGovernFacts).toEqual([
      'Cuórum y plazos',
      'Reglas de mayoría o consejo',
      'Conteos verificables',
    ]);
    expect(home.featuresFinanceKicker).toBe('05 · Finanzas');
    expect(home.featuresFinanceH3).toBe('Tesorería compartida con aprobación múltiple.');
    expect(home.featuresFinanceBody).toBe(
      'Guarda los fondos del grupo en una cuenta multifirma que solo se mueve cuando aprueban los miembros acordados. Ningún banco puede congelarla por su cuenta, ningún tesorero puede vaciarla solo y todos pueden consultar el saldo en la aplicación.',
    );
    expect(home.featuresFinanceFacts).toEqual([
      'Cuenta de aprobación múltiple',
      'Sin un único custodio',
      'Comisiones patrocinadas para miembros',
    ]);
    expect(home.featuresCommonsKicker).toBe('06 · Plaza pública (Commons)');
    expect(home.featuresCommonsH3).toBe('Coordina en abierto sin exponer tus salas privadas.');
    expect(home.featuresCommonsBody).toBe(
      'Commons es una plaza pública y sin cifrar donde organizaciones aliadas publican avisos temporales y se encuentran por temas. Activar Commons en un escuad publica una tarjeta de descubrimiento mientras tus canales privados siguen cerrados y cifrados.',
    );
    expect(home.featuresCommonsFacts).toEqual([
      'Público y sin cifrar por diseño',
      'Avisos opcionales por escuad',
      'Salas privadas selladas',
    ]);
  });

  it('renders six tour blocks and six feature mocks', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const features = readFileSync(join(here, '../components/Features.astro'), 'utf8');
    expect(features).toMatch(/id="features"/);
    expect(features).toMatch(/id="features-title"/);
    expect(features).toMatch(/id="feature-commons"/);
    expect(features.match(/class="tour-item(?: is-flip)?"/g)?.length).toBe(6);
    expect(features.match(/class="tour-item is-flip"/g)?.length).toBe(3);
    expect(features.match(/class="tour-facts"/g)?.length).toBe(6);
    for (const mock of FEATURE_MOCKS) {
      expect(features).toContain(mock.replace('.astro', ''));
      const source = readFileSync(join(here, '../components/mocks', mock), 'utf8');
      expect(source).toMatch(/class="mock-window"/);
      expect(source).toMatch(/role="img"/);
      expect(source).toMatch(/aria-label=\{m\.aria\}/);
    }
  });

  it('marks Commons as public and unencrypted', () => {
    expect(getMessages('en').mocks.commons.pill).toBe('PUBLIC · UNENCRYPTED');
    expect(getMessages('es').mocks.commons.pill).toBe('PÚBLICO · SIN CIFRAR');
    expect(getMessages('en').home.featuresCommonsBody).toMatch(/public, unencrypted/);
    expect(getMessages('es').home.featuresCommonsBody).toMatch(/pública y sin cifrar/);
    expect(getMessages('en').home.featuresCommonsFacts[0]).toBe('Public & unencrypted by design');
  });

  it('keeps protocol jargon and coming-soon labels out of the feature tour', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const sources = [
      join(here, '../components/Features.astro'),
      ...FEATURE_MOCKS.map((mock) => join(here, '../components/mocks', mock)),
    ];
    for (const file of sources) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(FEATURE_JARGON);
    }
    for (const locale of LOCALES) {
      expect(JSON.stringify(featureCatalog(locale)), locale).not.toMatch(FEATURE_JARGON);
    }
  });
});

function govCatalog(locale: Locale) {
  const { home } = getMessages(locale);
  return {
    govKicker: home.govKicker,
    govH2: home.govH2,
    govLede: home.govLede,
    govStep0: home.govStep0,
    govStep1: home.govStep1,
    govStep2: home.govStep2,
    govPlay: home.govPlay,
    govPause: home.govPause,
    govStepsAria: home.govStepsAria,
    govBylawsHead: home.govBylawsHead,
    govClauseTitle: home.govClauseTitle,
    govClauseBody: home.govClauseBody,
    govMotionTitle: home.govMotionTitle,
    govWireLabel: home.govWireLabel,
    govPermHead: home.govPermHead,
    govPermSub: home.govPermSub,
    govColPerm: home.govColPerm,
    govColBefore: home.govColBefore,
    govColAfter: home.govColAfter,
    govRowRole: home.govRowRole,
    govRowChannel: home.govRowChannel,
    govRowSigner: home.govRowSigner,
    govRowPriv: home.govRowPriv,
    govFoot0: home.govFoot0,
    govFoot1: home.govFoot1,
    govFoot2: home.govFoot2,
    govStamp0: home.govStamp0,
    govStamp1: home.govStamp1,
    govStamp2: home.govStamp2,
    govTally0: home.govTally0,
    govTally1: home.govTally1,
    govTally2: home.govTally2,
    govNameAlex: home.govNameAlex,
    govChannelMembers: home.govChannelMembers,
    govAlexUnchanged: home.govAlexUnchanged,
    govNoChangeYet: home.govNoChangeYet,
    govWaitingOnVote: home.govWaitingOnVote,
    govQueuedMarta: home.govQueuedMarta,
    govGrantedMarta: home.govGrantedMarta,
  };
}

describe('v2 governance copy', () => {
  it('locks English governance copy', () => {
    const { home } = getMessages('en');
    expect(home.govKicker).toBe('Signature architecture');
    expect(home.govH2).toBe('Your bylaws are the permissions.');
    expect(home.govLede).toBe(
      "In Pacto, governance is wired directly into the app's access control. When a vote changes leadership, roles, private channel access, and treasury signers update immediately — with no admin and no manual step.",
    );
    expect(home.govStep0).toBe('1. Proposed');
    expect(home.govStep1).toBe('2. Passed');
    expect(home.govStep2).toBe('3. Enforced');
    expect(home.govPlay).toBe('Play walkthrough');
    expect(home.govPause).toBe('Pause');
    expect(home.govBylawsHead).toBe('Bylaws & Vote Record');
    expect(home.govClauseTitle).toBe('Article IV · Treasury Officers');
    expect(home.govClauseBody).toBe(
      'The Treasurer role is granted and recalled by majority vote with 60% quorum. Holding the role confers private #treasury-ops access and one of three treasury signing keys.',
    );
    expect(home.govMotionTitle).toBe('Motion #14 · Replace Treasurer (Alex → Marta)');
    expect(home.govWireLabel).toBe('Direct');
    expect(home.govPermHead).toBe('Live App Permissions Table');
    expect(home.govPermSub).toBe('Checked before signing');
    expect(home.govColPerm).toBe('Permission');
    expect(home.govColBefore).toBe('Before');
    expect(home.govColAfter).toBe('After vote');
    expect(home.govRowRole).toBe('Officer Role · Treasurer');
    expect(home.govRowChannel).toBe('Private Channel · #treasury-ops');
    expect(home.govRowSigner).toBe('Treasury Signer (2 of 3)');
    expect(home.govRowPriv).toBe('Officer Privileges');
    expect(home.govFoot0).toBe(
      'State: Pre-vote · Current permissions stay enforced until quorum passes.',
    );
    expect(home.govFoot1).toBe(
      'State: Vote passed · Governance rules trigger the role swap directly.',
    );
    expect(home.govFoot2).toBe(
      'State: Live · Alex is removed from #treasury-ops and signing; Marta gains both automatically.',
    );
  });

  it('locks Spanish governance copy', () => {
    const { home } = getMessages('es');
    expect(home.govKicker).toBe('Arquitectura central');
    expect(home.govH2).toBe('Tus estatutos son los permisos.');
    expect(home.govLede).toBe(
      'En Pacto, la gobernanza está conectada directamente al control de acceso de la aplicación. Cuando una votación cambia el liderazgo, los roles, el acceso a canales privados y las firmas de tesorería se actualizan de inmediato, sin administradores y sin pasos manuales.',
    );
    expect(home.govStep0).toBe('1. Propuesta');
    expect(home.govStep1).toBe('2. Aprobada');
    expect(home.govStep2).toBe('3. Aplicada');
    expect(home.govPlay).toBe('Reproducir recorrido');
    expect(home.govPause).toBe('Pausar');
    expect(home.govBylawsHead).toBe('Estatutos y registro de votación');
    expect(home.govClauseTitle).toBe('Artículo IV · Tesorería');
    expect(home.govClauseBody).toBe(
      'El rol de Tesorería se otorga y revoca por mayoría con 60 % de cuórum. Ocupar el cargo concede acceso al canal privado #treasury-ops y una de las tres llaves de firma de la tesorería.',
    );
    expect(home.govMotionTitle).toBe('Moción #14 · Reemplazar Tesorería (Alex → Marta)');
    expect(home.govWireLabel).toBe('Directo');
    expect(home.govPermHead).toBe('Tabla de permisos en vivo');
    expect(home.govPermSub).toBe('Verificada antes de firmar');
    expect(home.govColPerm).toBe('Permiso');
    expect(home.govColBefore).toBe('Antes');
    expect(home.govColAfter).toBe('Después del voto');
    expect(home.govRowRole).toBe('Rol directivo · Tesorería');
    expect(home.govRowChannel).toBe('Canal privado · #treasury-ops');
    expect(home.govRowSigner).toBe('Firmante de tesorería (2 de 3)');
    expect(home.govRowPriv).toBe('Privilegios del cargo');
    expect(home.govFoot0).toBe(
      'Estado: Previo al voto · Los permisos actuales siguen vigentes hasta alcanzar el cuórum.',
    );
    expect(home.govFoot1).toBe(
      'Estado: Votación aprobada · Las reglas de gobernanza activan el cambio de rol directamente.',
    );
    expect(home.govFoot2).toBe(
      'Estado: En vigor · Alex sale de #treasury-ops y de las firmas; Marta recibe ambos de forma automática.',
    );
  });

  it('renders the enforced permissions table by default', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/GovernanceAccess.astro'), 'utf8');
    expect(source).toMatch(/id="governance"/);
    expect(source).toMatch(/id="governance-title"/);
    expect(source).toMatch(/class="band--sig"/);
    expect(source).toMatch(/aria-live="polite"/);
    expect(source).toMatch(/data-step4b="2"/);
    expect(source).toMatch(/class="step-btn is-active" data-step4b="2" aria-pressed="true"/);
    expect(source).toMatch(/id="s4b-play"/);
    expect(source).toMatch(/<thead>/);
    expect(source).toMatch(/<th>\{home\.govColPerm\}<\/th>/);
    expect(source).toMatch(/id="s4b-tbody"/);
    expect(source).toMatch(/home\.govGrantedMarta/);
    expect(source).toMatch(/struck: true/);
    expect(source).toMatch(/governance-diff\.ts/);
  });

  it('keeps protocol jargon and coming-soon labels out of the governance section', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/GovernanceAccess.astro'), 'utf8');
    expect(source).not.toMatch(FEATURE_JARGON);
    for (const locale of LOCALES) {
      expect(JSON.stringify(govCatalog(locale)), locale).not.toMatch(FEATURE_JARGON);
    }
  });
});

const LAYER_DETAIL_JARGON = /\bEthereum\b|\bMLS\b|NIP-17|EIP-712|EIP-7702|ERC-4337/;
const LAYER_TOP_LEVEL_BAN =
  /\bEthereum\b|\bMLS\b|NIP-17|EIP-712|EIP-7702|ERC-4337|\bAztec\b|\bblockchain\b|\bcrypto\b|on-chain|coming soon/i;
const CELL_IDS = [
  'squads',
  'governance',
  'treasury',
  'roles',
  'local-enc',
  'mls-keys',
  'seed-local',
  'relays',
  'transit',
  'tor',
  'commons',
  'chain-gov',
  'safe',
  'identity',
  'sponsored',
] as const;

function layerTopLevel(locale: Locale) {
  const { home } = getMessages(locale);
  return {
    layersKicker: home.layersKicker,
    layersH2: home.layersH2,
    layersSub: home.layersSub,
    layersDtDoes: home.layersDtDoes,
    layersDtProtects: home.layersDtProtects,
    layersDtHidesNot: home.layersDtHidesNot,
    layersL1: home.layersL1,
    layersL2: home.layersL2,
    layersL3: home.layersL3,
    layersL4: home.layersL4,
    layersStackAria: home.layersStackAria,
    slabs: home.layerSlabs.map((slab) => ({
      id: slab.id,
      num: slab.num,
      label: slab.label,
      bevel: slab.bevel,
      cells: slab.cells.map((cell) => ({
        label: cell.label,
        title: cell.title,
      })),
    })),
  };
}

describe('v2 four-layer copy', () => {
  it('locks English layer chrome and fifteen cells', () => {
    const { home } = getMessages('en');
    expect(home.layersKicker).toBe('The foundation');
    expect(home.layersH2).toBe('Privacy and censorship resistance are the baseline, not the pitch.');
    expect(home.layersSub).toBe(
      'Governance only works if no one can pull the plug on the room. Four independent layers keep your organization running — select a cell to inspect what it does and what it does not hide.',
    );
    expect(home.layersDtDoes).toBe('What it does');
    expect(home.layersDtProtects).toBe('Why it protects you');
    expect(home.layersDtHidesNot).toBe('What it does not hide');
    expect(home.layersL1).toBe('01 APP');
    expect(home.layersL2).toBe('02 YOUR DEVICE');
    expect(home.layersL3).toBe('03 NOSTR');
    expect(home.layersL4).toBe('04 DISTRIBUTED LEDGER');
    expect(home.layerSlabs.flatMap((slab) => slab.cells.map((cell) => cell.id))).toEqual([...CELL_IDS]);
    expect(home.layerSlabs[3].cells.find((cell) => cell.id === 'safe')?.label).toBe('FINANCE');
    expect(home.layerSlabs[3].label).toBe('DISTRIBUTED LEDGER');
    expect(home.layersPrevFloor).toBe('Previous floor');
    expect(home.layersNextFloor).toBe('Next floor');
    expect(home.layersFloorPosition).toBe('Floor {n} of 4');
    expect(home.layersElevatorAria).toBe('Choose a floor');
    expect(home.layersFloorHeading).toBe('Layer {num} · {name}');
    expect(home.layersTapHint).toBe('Tap a part to read about it');
    expect(home.layerSlabs.map((slab) => slab.headingName)).toEqual([
      'App',
      'Your device',
      'Nostr',
      'Distributed ledger',
    ]);
  });

  it('locks Spanish layer chrome and fifteen cells', () => {
    const { home } = getMessages('es');
    expect(home.layersKicker).toBe('La base');
    expect(home.layersH2).toBe('La privacidad y la resistencia a la censura son la base, no el discurso.');
    expect(home.layersSub).toBe(
      'La gobernanza solo funciona si nadie puede desconectar la sala. Cuatro capas independientes mantienen en marcha a tu organización: selecciona una celda para ver qué hace y qué no oculta.',
    );
    expect(home.layersDtDoes).toBe('Qué hace');
    expect(home.layersDtProtects).toBe('Por qué te protege');
    expect(home.layersDtHidesNot).toBe('Qué no oculta');
    expect(home.layersL1).toBe('01 APP');
    expect(home.layersL2).toBe('02 TU DISPOSITIVO');
    expect(home.layersL3).toBe('03 NOSTR');
    expect(home.layersL4).toBe('04 REGISTRO DISTRIBUIDO');
    expect(home.layerSlabs.flatMap((slab) => slab.cells.map((cell) => cell.id))).toEqual([...CELL_IDS]);
    expect(home.layerSlabs[0].cells[0].label).toBe('ESCUADS Y CHAT');
    expect(home.layerSlabs[3].cells.find((cell) => cell.id === 'safe')?.label).toBe('FINANZAS');
    expect(home.layerSlabs[3].label).toBe('REGISTRO DISTRIBUIDO');
    expect(home.layersPrevFloor).toBe('Piso anterior');
    expect(home.layersNextFloor).toBe('Piso siguiente');
    expect(home.layersFloorPosition).toBe('Piso {n} de 4');
    expect(home.layersElevatorAria).toBe('Elige un piso');
    expect(home.layersFloorHeading).toBe('Capa {num} · {name}');
    expect(home.layersTapHint).toBe('Toca una parte para leer sobre ella');
    expect(home.layerSlabs[0].label).toBe('APP');
    expect(home.layerSlabs[0].bevel).toBe('01 APP');
    expect(home.layerSlabs.map((slab) => slab.headingName)).toEqual([
      'App',
      'Tu dispositivo',
      'Nostr',
      'Registro distribuido',
    ]);
  });

  it('uses the bank icon for treasury and finance in both locales', () => {
    for (const locale of LOCALES) {
      const cells = getMessages(locale).home.layerSlabs.flatMap((slab) => slab.cells);
      expect(cells.find((cell) => cell.id === 'treasury')?.icon, locale).toBe('bank');
      expect(cells.find((cell) => cell.id === 'safe')?.icon, locale).toBe('bank');
    }
  });

  it('server-renders the Finance panel and both stack shells', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/FourLayers.astro'), 'utf8');
    expect(source).toMatch(/id="layers"/);
    expect(source).toMatch(/id="layers-title"/);
    expect(source).toMatch(/class="wrap layers-grid"/);
    expect(source).toMatch(/id="layer-panel"/);
    expect(source).toMatch(/id="layer-panel-tablet"/);
    expect(source).toMatch(/id="layer-panel-phone"/);
    expect(source).toMatch(/id="iso-stack"/);
    expect(source).toMatch(/id="floors-phone"/);
    expect(source).toMatch(/id="tablet-pull"/);
    expect(source).toMatch(/id="tablet-panel-slot"/);
    expect(source).not.toMatch(/tablet-panel-slot" style=/);
    expect(source).toMatch(/layersFloorHeading: home\.layersFloorHeading/);
    expect(source.match(/class="floor-head-hint"/g)?.length).toBe(2);
    expect(source).not.toMatch(/layersTapHint: home\.layersTapHint/);
    expect(source).toMatch(/DEFAULT_CELL/);
    expect(source).toMatch(/PHONE_DEFAULT_CELL/);
    expect(readFileSync(join(here, '../components/LayerPanel.astro'), 'utf8')).toMatch(
      /aria-live="polite"/,
    );
    expect(source).toMatch(/four-layers\.ts/);
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    expect(home).toMatch(/<FourLayers /);
  });

  it('keeps protocol names in detail panels and Aztec out of the section', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(here, '../components/FourLayers.astro'), 'utf8')).not.toMatch(/Aztec/i);
    for (const locale of LOCALES) {
      const { home } = getMessages(locale);
      expect(JSON.stringify(layerTopLevel(locale)), locale).not.toMatch(LAYER_TOP_LEVEL_BAN);
      expect(JSON.stringify(home.layerSlabs), locale).not.toMatch(/Aztec/i);
      const details = home.layerSlabs.flatMap((slab) =>
        slab.cells.flatMap((cell) => [cell.does, cell.protects, cell.hidesNot]),
      );
      expect(details.some((text) => LAYER_DETAIL_JARGON.test(text)), locale).toBe(true);
    }
    expect(getMessages('en').home.layerSlabs[1].cells[1].does).toMatch(/\bMLS\b/);
    expect(getMessages('en').home.layerSlabs[2].cells[1].does).toMatch(/NIP-17/);
    expect(getMessages('en').home.layerSlabs[3].cells[2].does).toMatch(/EIP-712/);
    expect(getMessages('en').home.layerSlabs[3].cells[3].does).toMatch(/EIP-7702/);
    expect(getMessages('en').home.layerSlabs[3].cells[3].does).toMatch(/ERC-4337/);
    expect(getMessages('en').home.layerSlabs[3].cells[0].does).toMatch(/Ethereum/);
  });
});

const COMPARE_JARGON =
  /\bMLS\b|NIP-17|\bE2E\b|\bAztec\b|\bblockchain\b|\bcrypto\b|on-chain|coming soon/i;

function compareCatalog(locale: Locale) {
  const { home } = getMessages(locale);
  return {
    compareKicker: home.compareKicker,
    compareH2: home.compareH2,
    compareLede: home.compareLede,
    compareTableAria: home.compareTableAria,
    compareCols: home.compareCols,
    compareYes: home.compareYes,
    compareNo: home.compareNo,
    comparePartial: home.comparePartial,
    compareRow1: home.compareRow1,
    compareRow2: home.compareRow2,
    compareRow3: home.compareRow3,
    compareRow4: home.compareRow4,
    compareRow5: home.compareRow5,
    compareRow6: home.compareRow6,
    compareCells: home.compareCells,
    compareSignal: home.compareSignal,
    compareDiscord: home.compareDiscord,
    compareSelfhosted: home.compareSelfhosted,
    compareMastodon: home.compareMastodon,
    comparePacto: home.comparePacto,
    compareNotes: home.compareNotes,
  };
}

describe('v2 comparison copy', () => {
  it('locks English comparison copy', () => {
    const { home } = getMessages('en');
    expect(home.compareKicker).toBe('Comparison');
    expect(home.compareH2).toBe('Others do pieces. Pacto does the whole.');
    expect(home.compareLede).toBe(
      "Most tools handle one piece of organizing — private chat, team channels, or self-hosting — and leave governance, roles, and funds on someone else's terms.",
    );
    expect(home.compareRow1).toBe('Private messaging');
    expect(home.compareRow2).toBe('No owner or admin to pressure');
    expect(home.compareRow3).toBe('Member governance');
    expect(home.compareRow4).toBe('Governance controls access');
    expect(home.compareRow5).toBe('Shared treasury');
    expect(home.compareRow6).toBe('Open source');
    expect(home.compareSignal).toBe(
      'Strong end-to-end encrypted messaging and open source, but run as a central service with no group governance, officer roles, or shared treasury.',
    );
    expect(home.compareDiscord).toBe(
      'Rich everyday workspace features, but a company owns the servers, accounts, and history — and can ban a group, delete rooms, or hand data over.',
    );
    expect(home.compareSelfhosted).toBe(
      'Self-hosted or federated. Better than a corporate cloud, but every server still has an admin who controls accounts and can be pressured, coerced, or raided. Self-hosting is not decentralization.',
    );
    expect(home.compareMastodon).toBe(
      'Federated social publishing with the same instance-admin point of pressure, and not built for private organizing or member governance.',
    );
    expect(home.comparePacto).toBe(
      "Identities and keys live on members' devices, encrypted messages move across many swappable relays, governance on a public distributed ledger drives app access directly, and funds sit in a shared multi-approval treasury.",
    );
    expect(home.compareCells[0][5].sub).toBe('End-to-end encrypted, groups and DMs');
    expect(home.compareCells[1][5].sub).toBe('Keys on your device, swappable relays');
    expect(home.compareCells[1][3].sub).toBe('Server admin');
  });

  it('locks Spanish comparison copy', () => {
    const { home } = getMessages('es');
    expect(home.compareKicker).toBe('Comparación');
    expect(home.compareH2).toBe('Otros resuelven partes. Pacto resuelve el conjunto.');
    expect(home.compareLede).toBe(
      'La mayoría de las herramientas cubren una parte de la organización —chat privado, canales de equipo o autoalojamiento— y dejan la gobernanza, los roles y los fondos bajo las reglas de un tercero.',
    );
    expect(home.compareRow1).toBe('Mensajería privada');
    expect(home.compareRow2).toBe('Sin dueño ni administrador al que presionar');
    expect(home.compareRow3).toBe('Gobernanza de miembros');
    expect(home.compareRow4).toBe('La gobernanza controla el acceso');
    expect(home.compareRow5).toBe('Tesorería compartida');
    expect(home.compareRow6).toBe('Código abierto');
    expect(home.compareSignal).toBe(
      'Mensajería sólida cifrada de extremo a extremo y de código abierto, pero opera como un servicio central sin gobernanza grupal, roles ni tesorería compartida.',
    );
    expect(home.compareDiscord).toBe(
      'Funciones completas para el día a día, pero una empresa controla los servidores, las cuentas y el historial, y puede expulsar a un grupo, borrar salas o entregar datos.',
    );
    expect(home.compareSelfhosted).toBe(
      'Autoalojados o federados. Mejor que una nube corporativa, pero cada servidor sigue teniendo un administrador que controla las cuentas y puede sufrir presiones, coerción o allanamientos. Autoalojar no es descentralizar.',
    );
    expect(home.compareMastodon).toBe(
      'Publicación social federada con el mismo punto de presión sobre quien administra el servidor, y no está diseñada para organización privada ni gobernanza de miembros.',
    );
    expect(home.comparePacto).toBe(
      'Las identidades y llaves viven en el dispositivo de cada miembro, los mensajes cifrados viajan por múltiples repetidores intercambiables, la gobernanza en un registro distribuido público controla el acceso a la aplicación y los fondos descansan en una tesorería compartida de aprobación múltiple.',
    );
  });

  it('renders six capability rows, seven columns, and five summary cards', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, '../components/Comparison.astro'), 'utf8');
    expect(source).toMatch(/id="compare"/);
    expect(source).toMatch(/id="compare-title"/);
    expect(source).toMatch(/class="band--compare"/);
    expect(source).toMatch(/class="wrap"/);
    expect(source).toMatch(/class="cmp-wrap"/);
    expect(source).toMatch(/class="cmp-table"/);
    expect(source).toMatch(/aria-label=\{home\.compareTableAria\}/);
    expect(source).toMatch(/<thead>/);
    expect(source).toMatch(/<th /);
    expect(source).toMatch(/is-pacto/);
    expect(source).toMatch(/cmp-note--pacto/);
    expect(source).toMatch(/✓/);
    expect(source).toMatch(/✕/);
    expect(source).toMatch(/aria-hidden="true">\{toneMark\(cell\)\}/);
    expect(source).toMatch(/class="sr-only">\{toneLabel\(cell\)\}/);
    expect(source).toMatch(/comparePartial/);
    expect(source).not.toMatch(/aria-label=\{toneLabel\(cell\)\}/);
    expect(source).not.toMatch(/<img|logo/i);
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    expect(home).toMatch(/<Comparison /);
    for (const locale of LOCALES) {
      const catalog = compareCatalog(locale);
      expect(catalog.compareCols).toHaveLength(7);
      expect(catalog.compareCells).toHaveLength(6);
      expect(catalog.compareCells.every((row) => row.length === 6)).toBe(true);
      expect(catalog.compareNotes).toHaveLength(5);
      expect(catalog.compareNotes[4].pacto).toBe(true);
      expect(catalog.compareNotes[0].body).toBe(catalog.compareSignal);
      expect(catalog.compareNotes[1].body).toBe(catalog.compareDiscord);
      expect(catalog.compareNotes[2].body).toBe(catalog.compareSelfhosted);
      expect(catalog.compareNotes[3].body).toBe(catalog.compareMastodon);
      expect(catalog.compareNotes[4].body).toBe(catalog.comparePacto);
    }
  });

  it('keeps protocol jargon and logos out of the comparison section', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(here, '../components/Comparison.astro'), 'utf8')).not.toMatch(COMPARE_JARGON);
    for (const locale of LOCALES) {
      expect(JSON.stringify(compareCatalog(locale)), locale).not.toMatch(COMPARE_JARGON);
    }
  });
});

const USE_CASES_JARGON =
  /\bMLS\b|NIP-17|\bE2E\b|\bAztec\b|\bblockchain\b|\bcrypto\b|on-chain|coming soon/i;

function useCasesCatalog(locale: Locale) {
  const { home } = getMessages(locale);
  return {
    useCasesKicker: home.useCasesKicker,
    useCasesH2: home.useCasesH2,
    useCasesLede: home.useCasesLede,
    useCasesCards: home.useCasesCards,
    partnersTitle: home.partnersTitle,
    partnersRaidGuildName: home.partnersRaidGuildName,
    partnersSuperBenefitName: home.partnersSuperBenefitName,
    partnersDao: home.partnersDao,
    partnersBuiltBy: home.partnersBuiltBy,
    partnersBody: home.partnersBody,
  };
}

describe('v2 use cases and partners', () => {
  it('locks English use-case and partner copy', () => {
    const catalog = useCasesCatalog('en');
    expect(catalog.useCasesKicker).toBe('Use cases');
    expect(catalog.useCasesH2).toBe('Built for organizations that cannot afford a single point of failure.');
    expect(catalog.useCasesLede).toBe(
      'Illustrative scenes showing how member-run groups combine private rooms, enforceable roles, and shared funds in one app.',
    );
    expect(catalog.useCasesCards).toHaveLength(4);
    expect(catalog.useCasesCards[0]).toEqual({
      tag: 'Illustrative · Labor or tenant union',
      h3: 'Chapter organizing and a shared defense fund',
      body: 'Organizers coordinate workplace or building actions in end-to-end encrypted channels, rotate stewards by majority vote, and release strike or legal-aid funds only when multiple elected officers approve.',
      meta: 'Encrypted squads · Elected stewards · Multi-approval treasury',
    });
    expect(catalog.useCasesCards[1].tag).toBe('Illustrative · Cooperative');
    expect(catalog.useCasesCards[2].tag).toBe('Illustrative · Campaign with chapters');
    expect(catalog.useCasesCards[3].tag).toBe('Illustrative · Journalist network');
    expect(catalog.useCasesCards[3].meta).toBe(
      'Encrypted file sharing · No central admin · Swappable relays',
    );
    expect(catalog.partnersTitle).toBe('Partners');
    expect(`${catalog.partnersRaidGuildName} ${catalog.partnersDao}`).toBe('RaidGuild DAO');
    expect(`${catalog.partnersSuperBenefitName} ${catalog.partnersDao}`).toBe('SuperBenefit DAO');
    expect(catalog.partnersBuiltBy).toBe('Built by DAOists');
    expect(catalog.partnersBody).toBe(
      'Pacto draws on a decade of running DAOs and learning where online self-governance falls short. We build it, and we organize on it.',
    );
  });

  it('locks Spanish use-case and partner copy', () => {
    const catalog = useCasesCatalog('es');
    expect(catalog.useCasesKicker).toBe('Casos de uso');
    expect(catalog.useCasesH2).toBe(
      'Pensada para organizaciones que no pueden permitirse un punto único de falla.',
    );
    expect(catalog.useCasesLede).toBe(
      'Escenarios ilustrativos de cómo grupos autogestionados combinan salas privadas, roles verificables y fondos compartidos en una sola aplicación.',
    );
    expect(catalog.useCasesCards).toHaveLength(4);
    expect(catalog.useCasesCards[0].tag).toBe('Ilustrativo · Sindicato o unión de inquilinos');
    expect(catalog.useCasesCards[0].meta).toBe(
      'Escuads cifrados · Representantes electos · Tesorería de aprobación múltiple',
    );
    expect(catalog.useCasesCards[1].tag).toBe('Ilustrativo · Cooperativa');
    expect(catalog.useCasesCards[2].tag).toBe('Ilustrativo · Campaña con capítulos');
    expect(catalog.useCasesCards[2].body).toBe(
      'Cada ciudad opera su propio escuad mientras pares aliados conectan a los delegados de cada capítulo. Si un repetidor sufre bloqueos o presiones, cambian a otro sin perder cuentas ni historial.',
    );
    expect(catalog.useCasesCards[3].tag).toBe('Ilustrativo · Red de periodistas');
    expect(catalog.partnersTitle).toBe('Aliados');
    expect(catalog.partnersBuiltBy).toBe('Hecho por DAOístas');
    expect(catalog.partnersBody).toBe(
      'Pacto nace de una década operando DAO y aprendiendo dónde falla la autogobernanza en línea. Lo construimos y nos organizamos en él.',
    );
  });

  it('renders four use-case cards and linked partner wordmarks', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const useCases = readFileSync(join(here, '../components/UseCases.astro'), 'utf8');
    const partners = readFileSync(join(here, '../components/Partners.astro'), 'utf8');
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    expect(useCases).toMatch(/id="use-cases"/);
    expect(useCases).toMatch(/id="use-cases-title"/);
    expect(useCases).toMatch(/class="band--usecases"/);
    expect(useCases).toMatch(/class="wrap"/);
    expect(useCases).toMatch(/class="uc-grid"/);
    expect(useCases).toMatch(/class="uc-card"/);
    expect(useCases).toMatch(/class="uc-meta"/);
    expect(useCases).toMatch(/home\.useCasesCards\.map/);
    expect(partners).toMatch(/id="partners"/);
    expect(partners).toMatch(/id="partners-title"/);
    expect(partners).toMatch(/aria-labelledby="partners-title"/);
    expect(partners).toMatch(/https:\/\/www\.raidguild\.org\//);
    expect(partners).toMatch(/https:\/\/superbenefit\.org\//);
    expect(partners).toMatch(/rel="noopener"/);
    expect(partners).toMatch(/target="_blank"/);
    expect(partners).toMatch(/home\.partnersBuiltBy/);
    expect(partners).not.toMatch(/<a[^>]*>\s*\{home\.partnersBuiltBy\}/);
    expect(partners).not.toMatch(/<img|logo/i);
    expect(useCases).not.toMatch(/<img|logo/i);
    expect(home).toMatch(/<UseCases /);
    expect(home).toMatch(/<Partners /);
    for (const locale of LOCALES) {
      expect(useCasesCatalog(locale).useCasesCards, locale).toHaveLength(4);
    }
  });

  it('keeps protocol jargon out of use cases and partners copy', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(here, '../components/UseCases.astro'), 'utf8')).not.toMatch(USE_CASES_JARGON);
    expect(readFileSync(join(here, '../components/Partners.astro'), 'utf8')).not.toMatch(USE_CASES_JARGON);
    for (const locale of LOCALES) {
      expect(JSON.stringify(useCasesCatalog(locale)), locale).not.toMatch(USE_CASES_JARGON);
    }
  });
});

const VERIFY_JARGON =
  /\bMLS\b|NIP-17|\bE2E\b|\bAztec\b|\bblockchain\b|\bcrypto\b|on-chain|coming soon/i;

function verifyCatalog(locale: Locale) {
  const { home } = getMessages(locale);
  return {
    verifyKicker: home.verifyKicker,
    verifyH2: home.verifyH2,
    verifyLede: home.verifyLede,
    verifyLedger: home.verifyLedger,
    limitsKicker: home.limitsKicker,
    limitsH2: home.limitsH2,
    limitsItems: home.limitsItems,
    downloadKicker: home.downloadKicker,
    downloadH2: home.downloadH2,
    downloadLede: home.downloadLede,
    downloadCtaPrimary: home.downloadCtaPrimary,
    downloadCtaSecondary: home.downloadCtaSecondary,
  };
}

describe('v2 verify, limits, and download', () => {
  it('locks English verify, limits, and download copy', () => {
    const catalog = verifyCatalog('en');
    expect(catalog.verifyKicker).toBe('Verification');
    expect(catalog.verifyH2).toBe('Every claim has a way to check it.');
    expect(catalog.verifyLede).toBe("Don't take our word for it. Each claim points to something you can inspect.");
    expect(catalog.verifyLedger).toHaveLength(5);
    expect(catalog.verifyLedger[0]).toEqual({
      h3: 'Messages are encrypted end to end.',
      before: 'Read the ',
      linkLabel: 'encryption notes',
      after: ' and the source.',
      status: 'By design',
    });
    expect(catalog.verifyLedger[3]).toEqual({
      h3: 'Updates are signed.',
      before: 'Check the ',
      linkLabel: 'release signatures',
      after: ' against the published key.',
      status: 'Check now',
    });
    expect(catalog.verifyLedger[4].status).toBe('Not yet');
    expect(catalog.verifyLedger[4].open).toBe(true);
    expect(catalog.limitsKicker).toBe('Honest limits');
    expect(catalog.limitsH2).toBe('What Pacto cannot protect you from.');
    expect(catalog.limitsItems).toHaveLength(6);
    expect(catalog.limitsItems[0].h3).toBe('No independent audit yet');
    expect(catalog.limitsItems[5].h3).toBe('Unsigned installers & no calls');
    expect(catalog.downloadKicker).toBe('Get started');
    expect(catalog.downloadH2).toBe('Start with one squad.');
    expect(catalog.downloadLede).toBe(
      "Practice self-governance every day, so you're ready when it counts. Install Pacto, make one squad with people you trust, and run it alongside what you use now.",
    );
    expect(catalog.downloadCtaPrimary).toBe('Download from GitHub ↗');
    expect(catalog.downloadCtaSecondary).toBe('Read the source');
  });

  it('locks Spanish verify, limits, and download copy', () => {
    const catalog = verifyCatalog('es');
    expect(catalog.verifyKicker).toBe('Verificación');
    expect(catalog.verifyH2).toBe('Cada afirmación tiene una forma de comprobarse.');
    expect(catalog.verifyLede).toBe('No nos creas por fe. Cada afirmación apunta a algo que puedes inspeccionar.');
    expect(catalog.verifyLedger).toHaveLength(5);
    expect(catalog.verifyLedger[0].h3).toBe('Los mensajes están cifrados de extremo a extremo.');
    expect(catalog.verifyLedger[1].h3).toBe('Los repetidores no pueden leer tus mensajes.');
    expect(catalog.verifyLedger[3]).toEqual({
      h3: 'Las actualizaciones están firmadas.',
      before: 'Compara las ',
      linkLabel: 'firmas del lanzamiento',
      after: ' con la llave publicada.',
      status: 'Compruébalo ahora',
    });
    expect(catalog.verifyLedger[4].status).toBe('Aún no');
    expect(catalog.verifyLedger[4].open).toBe(true);
    expect(catalog.limitsKicker).toBe('Límites claros');
    expect(catalog.limitsH2).toBe('De qué no te puede proteger Pacto.');
    expect(catalog.limitsItems).toHaveLength(6);
    expect(catalog.limitsItems[2].h3).toBe('Registros públicos');
    expect(catalog.limitsItems[2].body).toContain('registro distribuido');
    expect(catalog.downloadKicker).toBe('Empieza hoy');
    expect(catalog.downloadH2).toBe('Empieza con un escuad.');
    expect(catalog.downloadLede).toBe(
      'Practica la autogobernanza todos los días para estar listo cuando importe. Instala Pacto, crea un escuad con personas de confianza y úsalo en paralelo con las herramientas que ya tienes.',
    );
    expect(catalog.downloadCtaPrimary).toBe('Descargar desde GitHub ↗');
    expect(catalog.downloadCtaSecondary).toBe('Leer el código fuente');
  });

  it('renders the verification ledger, honest limits, and platform download CTA', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const verify = readFileSync(join(here, '../components/VerifyLimits.astro'), 'utf8');
    const download = readFileSync(join(here, '../components/DownloadCta.astro'), 'utf8');
    const home = readFileSync(join(here, '../components/pages/HomePage.astro'), 'utf8');
    expect(verify).toMatch(/id="verify"/);
    expect(verify).toMatch(/id="verify-title"/);
    expect(verify).toMatch(/class="band--verify"/);
    expect(verify).toMatch(/class="wrap"/);
    expect(verify).toMatch(/class="split"/);
    expect(verify).toMatch(/class="ledger"/);
    expect(verify).toMatch(/class="limits-block"/);
    expect(verify).toMatch(/id="limits"/);
    expect(verify).toMatch(/class="limits-list"/);
    expect(verify).toMatch(/status--open/);
    expect(verify).toMatch(/https:\/\/github\.com\/covenant-gov\/pacto-app\/blob\/main\/docs\/security\/CRYPTOGRAPHY\.md/);
    expect(verify).toMatch(/https:\/\/github\.com\/covenant-gov\/pacto-gov/);
    expect(verify).toMatch(/https:\/\/github\.com\/covenant-gov\/pacto-app\/releases\/latest/);
    expect(verify).toMatch(/https:\/\/github\.com\/covenant-gov\/pacto-app\/blob\/main\/docs\/audits\/README\.md/);
    expect(verify).toMatch(/rel="noopener"/);
    expect(verify).toMatch(/target="_blank"/);
    expect(download).toMatch(/id="download"/);
    expect(download).toMatch(/id="download-title"/);
    expect(download).toMatch(/class="download"/);
    expect(download).toMatch(/class="wrap dl-grid"/);
    expect(download).toMatch(/id="downloadPrimaryBtn"/);
    expect(download).toMatch(/js-download-btn/);
    expect(download).toMatch(/https:\/\/github\.com\/covenant-gov\/pacto-app\/releases/);
    expect(download).not.toMatch(/toggleDownloads|data-theme="night"|downloadsList/);
    expect(home).toMatch(/<VerifyLimits /);
    expect(home).toMatch(/<DownloadCta /);
    for (const locale of LOCALES) {
      expect(verifyCatalog(locale).verifyLedger, locale).toHaveLength(5);
      expect(verifyCatalog(locale).limitsItems, locale).toHaveLength(6);
    }
  });

  it('keeps protocol jargon out of verify, limits, and download copy', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    expect(readFileSync(join(here, '../components/VerifyLimits.astro'), 'utf8')).not.toMatch(VERIFY_JARGON);
    expect(readFileSync(join(here, '../components/DownloadCta.astro'), 'utf8')).not.toMatch(VERIFY_JARGON);
    for (const locale of LOCALES) {
      expect(JSON.stringify(verifyCatalog(locale)), locale).not.toMatch(VERIFY_JARGON);
    }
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

  it('keeps coming-soon copy out of remaining platform strings', () => {
    for (const locale of LOCALES) {
      const copy = JSON.stringify(getMessages(locale).platform);
      expect(copy, locale).not.toMatch(/coming soon/i);
      expect(copy, locale).not.toMatch(/próximamente/i);
      expect(getMessages(locale).platform, locale).not.toHaveProperty('comingSoon');
    }
  });

  it('keeps English and Spanish mocks keys in parity', () => {
    expect(catalogKeys(getMessages('es').mocks)).toEqual(catalogKeys(getMessages('en').mocks));
  });

  it('keeps Spanish landing copy on escuad, not escuadra', () => {
    for (const text of catalogStrings(getMessages('es'))) {
      expect(text).not.toMatch(/escuadr/i);
    }
  });
});
