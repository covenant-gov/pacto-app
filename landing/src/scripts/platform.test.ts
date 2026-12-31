import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  copyDesktopLink,
  detectPlatform,
  getBestAsset,
  isIntelMacDmg,
  labelFor,
  listedReleaseAssets,
  preservesSectionLink,
} from './platform';

const here = dirname(fileURLToPath(import.meta.url));

function asset(
  name: string,
  arch: string,
  extras: Partial<{ platform: string; url: string; label: string; size: number }> = {}
) {
  return {
    name,
    platform: extras.platform ?? 'macos',
    arch,
    label: extras.label ?? name,
    url: extras.url ?? `https://example.com/${name}`,
    size: extras.size ?? 1,
  };
}

const mixedAssets = [
  asset('pacto_0.8.2_x64.dmg', 'x86_64'),
  asset('pacto_0.8.2_x86_64.dmg', 'x86_64'),
  asset('pacto_0.8.2_amd64.dmg', 'x86_64'),
  asset('pacto_0.8.2_aarch64.dmg', 'aarch64', { url: 'https://example.com/mac-silicon.dmg' }),
  asset('pacto_0.8.2_x64-setup.exe', 'x86_64', {
    platform: 'windows',
    url: 'https://example.com/win.exe',
  }),
  asset('pacto_0.8.2_x64_en-US.msi', 'x86_64', { platform: 'windows' }),
  asset('pacto_0.8.2_amd64.AppImage', 'x86_64', {
    platform: 'linux',
    url: 'https://example.com/linux.AppImage',
  }),
  asset('pacto_0.8.2_amd64.deb', 'x86_64', { platform: 'linux' }),
];

const platformCopy = {
  getPactoFor: 'Get Pacto for {os}',
  downloadFor: 'Download for {os}',
};

function sectionLinkBtn(attrs: { style?: string; href?: string; headerCta?: boolean }) {
  return {
    getAttribute(name: string) {
      if (name === 'data-label-style') return attrs.style ?? null;
      if (name === 'href') return attrs.href ?? '';
      return null;
    },
    classList: { contains: (c: string) => c === 'header-cta' && Boolean(attrs.headerCta) },
  };
}

describe('preservesSectionLink', () => {
  it('keeps nav and header anchors on the download section', () => {
    expect(preservesSectionLink(sectionLinkBtn({ style: 'nav', href: '#download' }))).toBe(true);
    expect(preservesSectionLink(sectionLinkBtn({ headerCta: true, href: '/es/#download' }))).toBe(
      true,
    );
  });

  it('keeps in-page download anchors from release wiring', () => {
    expect(preservesSectionLink(sectionLinkBtn({ style: 'get', href: '#download' }))).toBe(true);
    expect(
      preservesSectionLink(sectionLinkBtn({ style: 'get', href: '/pacto-app/es/#download' })),
    ).toBe(true);
  });

  it('allows release wiring for the primary download cta', () => {
    expect(
      preservesSectionLink(
        sectionLinkBtn({ style: 'get', href: 'https://github.com/covenant-gov/pacto-app/releases' }),
      ),
    ).toBe(false);
  });
});

describe('labelFor', () => {
  it('keeps the short nav label without os details', () => {
    expect(
      labelFor('nav', 'macOS (Apple Silicon)', 'macos', {
        navLabel: 'Get Pacto',
        copy: platformCopy,
      }),
    ).toBe('Get Pacto');
    expect(
      labelFor('nav', 'macOS (Apple Silicon)', 'macos', {
        navLabel: 'Descargar Pacto',
        copy: platformCopy,
      }),
    ).toBe('Descargar Pacto');
  });

  it('expands get and download styles with the os label', () => {
    expect(
      labelFor('get', 'macOS (Apple Silicon)', 'macos', { copy: platformCopy }),
    ).toBe('Get Pacto for macOS (Apple Silicon)');
    expect(labelFor('download', 'Windows', 'windows', { copy: platformCopy })).toBe(
      'Download for Windows',
    );
  });

  it('does not use coming-soon copy for phone platforms', () => {
    expect(labelFor('get', 'iOS', 'ios', { copy: platformCopy })).not.toMatch(/coming soon/i);
    expect(labelFor('get', 'Android', 'android', { copy: platformCopy })).not.toMatch(/coming soon/i);
    expect(labelFor('get', 'iOS', 'ios', { copy: platformCopy })).toBe('Get Pacto for iOS');
    expect(labelFor('get', 'Android', 'android', { copy: platformCopy })).toBe(
      'Get Pacto for Android',
    );
  });
});

describe('detectPlatform macOS', () => {
  it('labels Intel Mac UA as Apple Silicon, never Intel', () => {
    const detected = detectPlatform({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      platform: 'MacIntel',
      ontouchend: false,
    });
    expect(detected.platform).toBe('macos');
    expect(detected.arch).toBe('aarch64');
    expect(detected.osLabel).toBe('macOS (Apple Silicon)');
    expect(detected.osLabel).not.toMatch(/Intel/i);
  });

  it('labels unknown Mac UA as Apple Silicon', () => {
    const detected = detectPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Mac OS X 14_0) AppleWebKit/605.1.15',
      platform: 'Mac',
      ontouchend: false,
    });
    expect(detected.osLabel).toBe('macOS (Apple Silicon)');
    expect(detected.arch).toBe('aarch64');
    expect(detected.osLabel).not.toMatch(/Intel/i);
  });

  it('treats MacIntel with touch as iOS (iPad desktop mode)', () => {
    const detected = detectPlatform({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      platform: 'MacIntel',
      ontouchend: true,
    });
    expect(detected.platform).toBe('ios');
    expect(detected.arch).toBeNull();
    expect(detected.filePattern).toBeNull();
  });

  it('treats Android Chrome as no download when platform says Linux', () => {
    const detected = detectPlatform({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      ontouchend: true,
    });
    expect(detected.platform).toBe('android');
    expect(detected.osLabel).toBe('Android');
    expect(detected.arch).toBeNull();
    expect(detected.filePattern).toBeNull();
  });

  it('keeps desktop Linux on the installer path', () => {
    const detected = detectPlatform({
      userAgent:
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      platform: 'Linux x86_64',
      ontouchend: false,
    });
    expect(detected.platform).toBe('linux');
    expect(detected.filePattern).not.toBeNull();
  });
});

describe('getBestAsset', () => {
  it('returns the aarch64 dmg even when Intel and unknown arch are present', () => {
    expect(getBestAsset(mixedAssets, /\.dmg$/i, 'aarch64')?.name).toBe('pacto_0.8.2_aarch64.dmg');
    expect(getBestAsset(mixedAssets, /\.dmg$/i, 'x86_64')?.name).toBe('pacto_0.8.2_aarch64.dmg');
    expect(getBestAsset(mixedAssets, /\.dmg$/i, null)?.name).toBe('pacto_0.8.2_aarch64.dmg');
  });

  it('prefers Windows .exe then .msi', () => {
    expect(getBestAsset(mixedAssets, /\.(exe|msi)$/i, null)?.name).toBe('pacto_0.8.2_x64-setup.exe');
  });

  it('prefers Linux AppImage then .deb for the card pattern', () => {
    expect(getBestAsset(mixedAssets, /\.(AppImage|deb)$/i, null)?.name).toBe(
      'pacto_0.8.2_amd64.AppImage',
    );
  });

  it('prefers AppImage over rpm for the auto-detect Linux pattern', () => {
    const linuxDetect = [
      asset('pacto_0.8.2_amd64.rpm', 'x86_64', { platform: 'linux' }),
      asset('pacto_0.8.2_amd64.deb', 'x86_64', { platform: 'linux' }),
      asset('pacto_0.8.2_amd64.AppImage', 'x86_64', {
        platform: 'linux',
        url: 'https://example.com/linux.AppImage',
      }),
    ];
    expect(getBestAsset(linuxDetect, /\.(AppImage|deb|rpm|tar\.gz|tgz)$/i, null)?.name).toBe(
      'pacto_0.8.2_amd64.AppImage',
    );
  });
});

describe('listedReleaseAssets', () => {
  it('omits Intel macOS dmgs from Show all Downloads', () => {
    const names = listedReleaseAssets(mixedAssets).map((a) => a.name);
    expect(names).toContain('pacto_0.8.2_aarch64.dmg');
    expect(names).not.toContain('pacto_0.8.2_x64.dmg');
    expect(names).not.toContain('pacto_0.8.2_x86_64.dmg');
    expect(names).not.toContain('pacto_0.8.2_amd64.dmg');
    expect(names).toContain('pacto_0.8.2_x64-setup.exe');
    expect(names).toContain('pacto_0.8.2_amd64.AppImage');
  });
});

describe('isIntelMacDmg', () => {
  it('matches x64, x86_64, and amd64 dmg names', () => {
    expect(isIntelMacDmg('pacto_0.8.2_x64.dmg')).toBe(true);
    expect(isIntelMacDmg('pacto_x86_64.dmg')).toBe(true);
    expect(isIntelMacDmg('pacto_amd64.dmg')).toBe(true);
    expect(isIntelMacDmg('pacto_0.8.2_aarch64.dmg')).toBe(false);
    expect(isIntelMacDmg('pacto_0.8.2_x64-setup.exe')).toBe(false);
  });
});

describe('copyDesktopLink', () => {
  const releases = 'https://github.com/covenant-gov/pacto-app/releases';

  it('copies the GitHub releases URL via clipboard', async () => {
    const clipboardWriteText = async (text: string) => {
      expect(text).toBe(releases);
    };
    await expect(copyDesktopLink({ clipboardWriteText })).resolves.toBe(true);
  });

  it('falls back when clipboard is unavailable', async () => {
    let copied = false;
    await expect(
      copyDesktopLink({
        clipboardWriteText: null,
        fallbackCopy: () => {
          copied = true;
          return true;
        },
      }),
    ).resolves.toBe(true);
    expect(copied).toBe(true);
  });

  it('reports failure when both clipboard and fallback fail', async () => {
    await expect(
      copyDesktopLink({
        clipboardWriteText: null,
        fallbackCopy: () => false,
      }),
    ).resolves.toBe(false);
  });
});

describe('source', () => {
  it('does not mention Mac Intel in platform.ts', () => {
    const src = readFileSync(join(here, 'platform.ts'), 'utf8');
    expect(src).not.toMatch(/Mac Intel/);
    expect(src).not.toMatch(/\(Intel\)/);
  });

  it('keeps phone download buttons on GitHub Releases with static labels', () => {
    const src = readFileSync(join(here, 'platform.ts'), 'utf8');
    expect(src).not.toMatch(/comingSoon|coming soon|href\s*=\s*['"]#['"]|preventDefault/i);
    expect(src).toMatch(/const phone = noDesktopBuild\(platform\)/);
    expect(src).toMatch(/phone\s*\?\s*getReleasesPageUrl\(\)/);
    expect(src).toMatch(/if \(!phone\) \{\s*labelEl\.textContent = labelFor/);
  });
});
