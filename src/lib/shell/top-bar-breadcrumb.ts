import { SQUAD_WARGAME_CHANNEL_ID } from '../squad/hub-channel-names';

export type TopBarSpace = 'commons' | 'dms' | 'squads';
export type TopBarView = 'hub' | 'profile' | 'wallet' | 'settings' | 'catch-up' | 'calendar';
export type TopBarAccountDestination = 'profile' | 'wallet' | 'settings' | 'security';

export type TopBarBreadcrumbLabels = {
  account: string;
  profile: string;
  wallet: string;
  settings: string;
  security: string;
  dms: string;
  squads: string;
  commons: string;
  catchUp: string;
  calendar: string;
};

export type TopBarBreadcrumbInput = {
  view: TopBarView;
  destination: TopBarAccountDestination | null;
  tab: TopBarSpace;
  labels: TopBarBreadcrumbLabels;
  squadName: string | null;
  channelLabel: string | null;
  modeLabel: string | null;
  peerLabel: string | null;
  /** Commons sub-area label when not on the explorer home. */
  commonsAreaLabel?: string | null;
  /** Accepted so callers can pass Wargame state without it becoming a crumb. */
  wargame?: boolean;
};

export function showWargameChip(input: {
  view: TopBarView;
  tab: TopBarSpace;
  channelId: string | null;
}): boolean {
  return (
    input.view === 'hub' &&
    input.tab === 'squads' &&
    input.channelId === SQUAD_WARGAME_CHANNEL_ID
  );
}

/** Squad › channel › mode, or an account trail. Wargame is a chip, not a crumb. */
export function buildTopBarBreadcrumb(input: TopBarBreadcrumbInput): string[] {
  if (input.view === 'catch-up') return [input.labels.catchUp];
  if (input.view === 'calendar') return [input.labels.calendar];
  if (input.view === 'wallet') return [input.labels.account, input.labels.wallet];
  if (input.view === 'profile' || input.view === 'settings') {
    const dest = input.destination;
    if (input.view === 'settings' && dest === 'security') {
      return [input.labels.settings, input.labels.security];
    }
    const second =
      dest === 'wallet'
        ? input.labels.wallet
        : dest === 'settings' || input.view === 'settings'
          ? input.labels.settings
          : input.labels.profile;
    return [input.labels.account, second];
  }
  if (input.tab === 'dms') {
    const peer = input.peerLabel?.trim();
    return peer ? [input.labels.dms, peer] : [input.labels.dms];
  }
  if (input.tab === 'commons') {
    const area = input.commonsAreaLabel?.trim();
    return area ? [input.labels.commons, area] : [input.labels.commons];
  }
  const crumbs: string[] = [];
  crumbs.push(input.squadName?.trim() || input.labels.squads);
  const channel = input.channelLabel?.trim();
  if (channel) crumbs.push(channel);
  const mode = input.modeLabel?.trim();
  if (channel && mode) crumbs.push(mode);
  return crumbs;
}

/** Narrow windows keep the last crumb so the bar does not clip. */
export function visibleTopBarCrumbs(crumbs: readonly string[], narrow: boolean): string[] {
  if (narrow && crumbs.length > 1) return [crumbs[crumbs.length - 1] ?? ''];
  return [...crumbs];
}

/** Drop a lone crumb that only restates the active space tab (icons already name it). */
export function omitRedundantSpaceCrumb(
  crumbs: readonly string[],
  spaceLabel: string,
): string[] {
  if (crumbs.length === 1 && crumbs[0] === spaceLabel) return [];
  return [...crumbs];
}
