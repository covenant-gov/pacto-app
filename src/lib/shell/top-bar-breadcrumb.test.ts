import { describe, expect, it } from 'vitest';
import { SQUAD_WARGAME_CHANNEL_ID } from '../squad/hub-channel-names';
import {
  buildTopBarBreadcrumb,
  omitRedundantSpaceCrumb,
  showWargameChip,
  visibleTopBarCrumbs,
  type TopBarBreadcrumbLabels,
} from './top-bar-breadcrumb';

const labels: TopBarBreadcrumbLabels = {
  account: 'Account',
  profile: 'Profile',
  wallet: 'Wallet',
  settings: 'Settings',
  security: 'Security & Backup',
  dms: 'DMs',
  squads: 'Squads',
  commons: 'Commons',
  catchUp: 'Catch up',
  calendar: 'My calendar',
};

describe('buildTopBarBreadcrumb', () => {
  it('builds squad, channel, and mode crumbs', () => {
    expect(
      buildTopBarBreadcrumb({
        view: 'hub',
        destination: null,
        tab: 'squads',
        labels,
        squadName: 'Pacto Core',
        channelLabel: 'Governance',
        modeLabel: 'Status',
        peerLabel: null,
      }),
    ).toEqual(['Pacto Core', 'Governance', 'Status']);
  });

  it('does not add a Wargame crumb when the chip is showing', () => {
    const crumbs = buildTopBarBreadcrumb({
      view: 'hub',
      destination: null,
      tab: 'squads',
      labels,
      squadName: 'Pacto Core',
      channelLabel: 'Governance',
      modeLabel: 'Status',
      peerLabel: null,
      wargame: true,
    });
    expect(crumbs).toEqual(['Pacto Core', 'Governance', 'Status']);
    expect(crumbs).not.toContain('Wargame');
  });

  it('names a Commons area when not on the explorer', () => {
    expect(
      buildTopBarBreadcrumb({
        view: 'hub',
        destination: null,
        tab: 'commons',
        labels,
        squadName: null,
        channelLabel: null,
        modeLabel: null,
        peerLabel: null,
      }),
    ).toEqual(['Commons']);
    expect(
      buildTopBarBreadcrumb({
        view: 'hub',
        destination: null,
        tab: 'commons',
        labels,
        squadName: null,
        channelLabel: null,
        modeLabel: null,
        peerLabel: null,
        commonsAreaLabel: 'Broadcasts',
      }),
    ).toEqual(['Commons', 'Broadcasts']);
  });

  it('names a DM with and without a peer', () => {
    expect(
      buildTopBarBreadcrumb({
        view: 'hub',
        destination: null,
        tab: 'dms',
        labels,
        squadName: null,
        channelLabel: null,
        modeLabel: null,
        peerLabel: null,
      }),
    ).toEqual(['DMs']);
    expect(
      buildTopBarBreadcrumb({
        view: 'hub',
        destination: null,
        tab: 'dms',
        labels,
        squadName: null,
        channelLabel: null,
        modeLabel: null,
        peerLabel: 'Ada',
      }),
    ).toEqual(['DMs', 'Ada']);
  });

  it('names each account destination', () => {
    const base = {
      tab: 'squads' as const,
      labels,
      squadName: null,
      channelLabel: null,
      modeLabel: null,
      peerLabel: null,
    };
    expect(buildTopBarBreadcrumb({ ...base, view: 'profile', destination: 'profile' })).toEqual([
      'Account',
      'Profile',
    ]);
    expect(buildTopBarBreadcrumb({ ...base, view: 'wallet', destination: 'wallet' })).toEqual([
      'Account',
      'Wallet',
    ]);
    expect(buildTopBarBreadcrumb({ ...base, view: 'settings', destination: 'settings' })).toEqual([
      'Account',
      'Settings',
    ]);
    expect(buildTopBarBreadcrumb({ ...base, view: 'settings', destination: 'security' })).toEqual([
      'Settings',
      'Security & Backup',
    ]);
    expect(buildTopBarBreadcrumb({ ...base, view: 'catch-up', destination: null })).toEqual(['Catch up']);
    expect(buildTopBarBreadcrumb({ ...base, view: 'calendar', destination: null })).toEqual(['My calendar']);
  });

  it('keeps the last crumb when the window is narrow', () => {
    const crumbs = ['Pacto Core', 'Governance', 'Status'];
    expect(visibleTopBarCrumbs(crumbs, true)).toEqual(['Status']);
    expect(visibleTopBarCrumbs(crumbs, false)).toEqual(crumbs);
  });
});

describe('omitRedundantSpaceCrumb', () => {
  it('drops a lone crumb that matches the space tab label', () => {
    expect(omitRedundantSpaceCrumb(['DMs'], 'DMs')).toEqual([]);
    expect(omitRedundantSpaceCrumb(['Commons'], 'Commons')).toEqual([]);
    expect(omitRedundantSpaceCrumb(['Squads'], 'Squads')).toEqual([]);
  });

  it('keeps trails with extra context', () => {
    expect(omitRedundantSpaceCrumb(['DMs', 'Ada'], 'DMs')).toEqual(['DMs', 'Ada']);
    expect(omitRedundantSpaceCrumb(['Pacto Core'], 'Squads')).toEqual(['Pacto Core']);
  });
});

describe('showWargameChip', () => {
  it('is on only for the squad wargame channel in the hub', () => {
    expect(
      showWargameChip({ view: 'hub', tab: 'squads', channelId: SQUAD_WARGAME_CHANNEL_ID }),
    ).toBe(true);
    expect(
      showWargameChip({ view: 'hub', tab: 'squads', channelId: '__governance__' }),
    ).toBe(false);
    expect(
      showWargameChip({ view: 'profile', tab: 'squads', channelId: SQUAD_WARGAME_CHANNEL_ID }),
    ).toBe(false);
    expect(
      showWargameChip({ view: 'hub', tab: 'dms', channelId: SQUAD_WARGAME_CHANNEL_ID }),
    ).toBe(false);
  });
});
