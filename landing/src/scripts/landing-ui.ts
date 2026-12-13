export interface LandingPlatformCopy {
  comingSoon: string;
  getPactoFor: string;
  downloadFor: string;
  downloadForYourOs: string;
  showAllDownloads: string;
  hideAllDownloads: string;
  platformNote: string;
  platformNoteUnavailable: string;
  noDownloads: string;
  downloadLink: string;
  yourOs: string;
  copyDesktopLink: string;
  copySuccess: string;
  copyFailure: string;
}

export interface LandingThemeCopy {
  switchToDark: string;
  switchToLight: string;
}

export interface LandingLayoutCopy {
  getPacto: string;
}

export interface LandingUiPayload {
  locale: string;
  platform: LandingPlatformCopy;
  theme: LandingThemeCopy;
  layout?: LandingLayoutCopy;
}

export function readLandingUi(): LandingUiPayload | null {
  const el = document.getElementById('pacto-landing-ui');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as LandingUiPayload;
  } catch {
    return null;
  }
}

export function formatPlatformLabel(
  template: string,
  osLabel: string
): string {
  return template.replace('{os}', osLabel);
}