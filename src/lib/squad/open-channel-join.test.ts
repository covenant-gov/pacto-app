import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { setCurrentNpubForPersistence } from '../../stores/persistence-context';
import { squads, type Squad } from '../../stores/squads';
import type { PendingMlsWelcome } from '../api/nostr';

const acceptStagedChannelWelcome = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const attachChannelToParent = vi.hoisted(() => vi.fn());

vi.mock('../invites/accept-invite', () => ({
  acceptStagedChannelWelcome: (...args: unknown[]) => acceptStagedChannelWelcome(...args),
  attachChannelToParent: (...args: unknown[]) => attachChannelToParent(...args),
  sameMlsGroupId: (left: string, right: string) =>
    left.trim().toLowerCase() === right.trim().toLowerCase(),
}));

vi.mock('../api/nostr', () => ({
  listPendingMlsWelcomes: vi.fn(),
  listMlsGroups: vi.fn(),
}));

const requestSquadStateSync = vi.hoisted(() => vi.fn().mockResolvedValue(true));

vi.mock('./squad-state-sync', async () => {
  const { get, writable } = await import('svelte/store');
  const squadStateSyncRequestInFlight = writable(new Set<string>());
  return {
    requestSquadStateSync: (...args: unknown[]) => requestSquadStateSync(...args),
    squadStateSyncRequestInFlight,
    isSquadStateSyncInFlight: (parentId: string) =>
      get(squadStateSyncRequestInFlight).has(parentId),
  };
});

import { listMlsGroups, listPendingMlsWelcomes } from '../api/nostr';
import { declinedWelcomeGroupIds } from '../../stores/invite-decisions';
import {
  resetPendingSquadAdmissions,
  upsertPendingSquadAdmission,
} from '../../stores/pending-squad-admission';
import {
  openChannelJoinTarget,
  resetOpenChannelJoinSessionForTests,
  tryCompleteOpenChannelJoins,
} from './open-channel-join';
import {
  pendingOpenChannelJoins,
  resetPendingOpenChannelJoins,
  upsertPendingOpenChannelJoin,
} from './pending-open-channel-joins';
import { applySquadChannelsCatalog, formatSquadChannelsCatalog } from './squad-channels-catalog';
import { blockedDmNpubs } from '../../stores/dm';
import { resetPendingWelcomeFinalizations } from '../../stores/pending-welcome-finalization';
import { squadStateSyncRequestInFlight } from './squad-state-sync';

vi.mock('./squad-catalog', () => ({
  persistSquadPatch: vi.fn(async (parentId: string, patch: (s: Squad) => Squad) => {
    squads.update((list) => list.map((s) => (s.id === parentId ? patch(s) : s)));
  }),
}));

vi.mock('./public-channel', () => ({
  watchKnownPublicChannels: vi.fn(),
}));

function parentSquad(overrides: Partial<Squad> = {}): Squad {
  return {
    id: 'ann-gid',
    name: 'Crew',
    channels: [
      { name: 'announcements', groupId: 'ann-gid', order: 0 },
      { name: 'polls', groupId: 'ann-gid', order: 1 },
    ],
    kind: 'squad',
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

function welcome(overrides: Partial<PendingMlsWelcome> = {}): PendingMlsWelcome {
  return {
    id: 'w-c1',
    wrapper_event_id: 'wrap-c1',
    nostr_group_id: 'g-c1',
    group_name: 'c1',
    group_description: null,
    group_admin_pubkeys: [],
    group_relays: [],
    welcomer: 'npub1admit',
    member_count: 2,
    ...overrides,
  };
}

describe('open-channel-join', () => {
  beforeEach(() => {
    setCurrentNpubForPersistence('npub1joiner');
    resetPendingOpenChannelJoins();
    acceptStagedChannelWelcome.mockReset().mockResolvedValue(undefined);
    attachChannelToParent.mockReset();
    requestSquadStateSync.mockReset().mockResolvedValue(true);
    resetOpenChannelJoinSessionForTests();
    squadStateSyncRequestInFlight.set(new Set());
    resetPendingSquadAdmissions();
    resetPendingWelcomeFinalizations();
    blockedDmNpubs.set(new Set());
    declinedWelcomeGroupIds.set([]);
    vi.mocked(listPendingMlsWelcomes).mockReset().mockResolvedValue([]);
    vi.mocked(listMlsGroups).mockReset().mockResolvedValue(['ann-gid']);
    squads.set([parentSquad()]);
  });

  afterEach(() => {
    resetPendingOpenChannelJoins();
    setCurrentNpubForPersistence(null);
  });

  it('stores wanted rows without attaching when no welcome is pending', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
    expect(get(pendingOpenChannelJoins)).toHaveLength(1);
    expect(get(squads)[0]?.channels.some((c) => c.name === 'c1')).toBe(false);
  });

  it('accepts a later channel welcome onto the existing parent', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([welcome({ nostr_group_id: 'G-C1' })]);
    await tryCompleteOpenChannelJoins('g-c1');
    expect(acceptStagedChannelWelcome).toHaveBeenCalledWith({
      welcomeId: 'w-c1',
      channelGroupId: 'G-C1',
      parentId: 'ann-gid',
      channelName: 'c1',
      access: 'open',
    });
    expect(get(pendingOpenChannelJoins)).toEqual([]);
  });

  it('heals a ghost sidebar row when a pending welcome still exists', async () => {
    squads.set([
      parentSquad({
        channels: [
          { name: 'announcements', groupId: 'ann-gid', order: 0 },
          { name: 'c1', groupId: 'g-c1', order: 2, access: 'open' },
        ],
      }),
    ]);
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([welcome()]);
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).toHaveBeenCalledWith(
      expect.objectContaining({
        welcomeId: 'w-c1',
        parentId: 'ann-gid',
        channelName: 'c1',
      }),
    );
  });

  it('attaches when already an MLS member and forgets the wanted row', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    vi.mocked(listMlsGroups).mockResolvedValue(['ann-gid', 'g-c1']);
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).toHaveBeenCalledWith('ann-gid', 'g-c1', 'c1', 'open');
    expect(get(pendingOpenChannelJoins)).toEqual([]);
  });

  it('does not treat a local channel as a new squad target', () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    expect(openChannelJoinTarget('G-C1')).toMatchObject({
      parentId: 'ann-gid',
      name: 'c1',
    });
    expect(openChannelJoinTarget('ann-gid')).toBeNull();
  });

  it('does not heal a custom row that shares the announcements group id or a placeholder', async () => {
    squads.set([
      parentSquad({
        channels: [
          { name: 'announcements', groupId: 'ann-gid', order: 0 },
          { name: 'shared', groupId: 'ann-gid', order: 2, access: 'open' },
          { name: 'pending', groupId: 'creating-1', order: 3, access: 'open' },
        ],
      }),
    ]);
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ id: 'w-ann', nostr_group_id: 'ann-gid' }),
      welcome({ id: 'w-new', nostr_group_id: 'creating-1' }),
    ]);
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
  });

  it('does not re-attach a healthy local channel the device already joined', async () => {
    squads.set([
      parentSquad({
        channels: [
          { name: 'announcements', groupId: 'ann-gid', order: 0 },
          { name: 'c1', groupId: 'g-c1', order: 2, access: 'open' },
        ],
      }),
    ]);
    vi.mocked(listMlsGroups).mockResolvedValue(['ann-gid', 'G-C1']);
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
  });

  it('batches unfiltered unmatched Welcomes once per existing squad without attaching them', async () => {
    squads.set([parentSquad(), parentSquad({ id: 'other-ann' })]);
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ nostr_group_id: 'g-new' }),
      welcome({ id: 'w-private', nostr_group_id: 'private-group' }),
    ]);
    await Promise.all([tryCompleteOpenChannelJoins(), tryCompleteOpenChannelJoins()]);
    await tryCompleteOpenChannelJoins('G-NEW');
    expect(requestSquadStateSync.mock.calls).toEqual([['ann-gid'], ['other-ann']]);
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
    expect(get(squads).every((s) => s.channels.length === 2)).toBe(true);
  });

  it('joins only the channel established by a delayed catalog, leaving private Welcomes pending', async () => {
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome(),
      welcome({ id: 'w-private', nostr_group_id: 'private-group' }),
    ]);
    await tryCompleteOpenChannelJoins();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    applySquadChannelsCatalog(
      formatSquadChannelsCatalog({
        parent_id: 'ann-gid',
        channels: [{ name: 'c1', groupId: 'g-c1', order: 2, access: 'open' }],
      }),
      'ann-gid',
    );
    await vi.waitFor(() => expect(acceptStagedChannelWelcome).toHaveBeenCalledTimes(1));
    expect(acceptStagedChannelWelcome).toHaveBeenCalledWith({
      welcomeId: 'w-c1',
      channelGroupId: 'g-c1',
      parentId: 'ann-gid',
      channelName: 'c1',
      access: 'open',
    });
    expect(get(pendingOpenChannelJoins)).toEqual([]);
    expect(requestSquadStateSync).toHaveBeenCalledTimes(1);
  });

  it('requests missing membership once after a catalog establishes an open channel', async () => {
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).not.toHaveBeenCalled();
    applySquadChannelsCatalog(
      formatSquadChannelsCatalog({
        parent_id: 'ann-gid',
        channels: [{ name: 'missing', groupId: 'g-missing', order: 2, access: 'open' }],
      }),
      'ann-gid',
    );
    await vi.waitFor(() =>
      expect(get(pendingOpenChannelJoins).some((row) => row.groupId === 'g-missing')).toBe(true),
    );
    await vi.waitFor(() => expect(requestSquadStateSync.mock.calls).toEqual([['ann-gid']]));
    requestSquadStateSync.mockClear();
    await tryCompleteOpenChannelJoins();
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).not.toHaveBeenCalled();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
  });

  it('clears catalog recovery keys when membership sync already covered the parent', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-missing',
      name: 'missing',
      access: 'open',
    });
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ id: 'w-new', nostr_group_id: 'g-new' }),
    ]);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync.mock.calls).toEqual([['ann-gid']]);
    // Membership target gone; unmatched Welcome still needs catalog rediscovery.
    resetPendingOpenChannelJoins();
    requestSquadStateSync.mockClear();
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ id: 'w-new', nostr_group_id: 'g-new' }),
    ]);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync.mock.calls).toEqual([['ann-gid']]);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).toHaveBeenCalledTimes(1);
  });

  it('does not request membership recovery when the MLS membership read fails', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-missing',
      name: 'missing',
      access: 'open',
    });
    vi.mocked(listMlsGroups).mockRejectedValue(new Error('unavailable'));
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).not.toHaveBeenCalled();
  });

  it('keeps recovery dedupe scoped to the active account', async () => {
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([welcome()]);
    await tryCompleteOpenChannelJoins();
    setCurrentNpubForPersistence('npub1another');
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).toHaveBeenCalledTimes(2);
  });

  it.each(['false', 'throw'])('can retry membership recovery after a %s result', async (failure) => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid', groupId: 'g-missing', name: 'missing', access: 'open',
    });
    if (failure === 'false') requestSquadStateSync.mockResolvedValueOnce(false);
    else requestSquadStateSync.mockRejectedValueOnce(new Error('send failed'));

    await tryCompleteOpenChannelJoins();
    await tryCompleteOpenChannelJoins();
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync.mock.calls).toEqual([['ann-gid'], ['ann-gid']]);
  });

  it('retries catalog discovery after an overlapping state request finishes', async () => {
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ nostr_group_id: 'g-new' }),
    ]);
    squadStateSyncRequestInFlight.set(new Set(['ann-gid']));
    requestSquadStateSync.mockResolvedValueOnce(false);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).toHaveBeenCalledTimes(1);
    squadStateSyncRequestInFlight.set(new Set());
    await vi.waitFor(() => expect(requestSquadStateSync).toHaveBeenCalledTimes(2));
  });

  it('rechecks missing membership after an overlapping state request finishes', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-missing',
      name: 'missing',
      access: 'open',
    });
    squadStateSyncRequestInFlight.set(new Set(['ann-gid']));
    requestSquadStateSync.mockResolvedValueOnce(false);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).toHaveBeenCalledTimes(1);
    squadStateSyncRequestInFlight.set(new Set());
    await vi.waitFor(() => expect(requestSquadStateSync).toHaveBeenCalledTimes(2));
  });

  it('accepts a Welcome that arrived during overlapping recovery without requesting again', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    squadStateSyncRequestInFlight.set(new Set(['ann-gid']));
    requestSquadStateSync.mockResolvedValueOnce(false);
    await tryCompleteOpenChannelJoins();
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([welcome()]);
    squadStateSyncRequestInFlight.set(new Set());
    await vi.waitFor(() => expect(acceptStagedChannelWelcome).toHaveBeenCalledTimes(1));
    expect(requestSquadStateSync).toHaveBeenCalledTimes(1);
  });

  it('does not discover declined, blocked, pending-admission, or known closed groups', async () => {
    squads.set([parentSquad({
      channels: [
        { name: 'announcements', groupId: 'ann-gid', order: 0 },
        { name: 'private', groupId: 'g-closed', order: 1, access: 'closed' },
      ],
    })]);
    declinedWelcomeGroupIds.set(['g-declined']);
    blockedDmNpubs.set(new Set(['npub1blocked']));
    upsertPendingSquadAdmission({
      messageId: 'invite-1',
      groupId: 'g-admission',
      squadName: 'Other',
      acceptedAt: 1,
    });
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ nostr_group_id: 'g-closed' }),
      welcome({ id: 'w-declined', nostr_group_id: 'g-declined' }),
      welcome({ id: 'w-blocked', nostr_group_id: 'g-blocked', welcomer: 'npub1blocked' }),
      welcome({ id: 'w-admission', nostr_group_id: 'g-admission' }),
    ]);
    await tryCompleteOpenChannelJoins();
    expect(requestSquadStateSync).not.toHaveBeenCalled();
    expect(acceptStagedChannelWelcome).not.toHaveBeenCalled();
    expect(attachChannelToParent).not.toHaveBeenCalled();
  });

  it('does not request a catalog for squad, declined, or absent welcomes', async () => {
    vi.mocked(listPendingMlsWelcomes).mockResolvedValue([
      welcome({ nostr_group_id: 'ann-gid' }),
      welcome({ id: 'w-d', nostr_group_id: 'g-declined' }),
    ]);
    declinedWelcomeGroupIds.set(['g-declined']);
    await tryCompleteOpenChannelJoins('ann-gid');
    await tryCompleteOpenChannelJoins('g-declined');
    await tryCompleteOpenChannelJoins('g-missing');
    expect(requestSquadStateSync).not.toHaveBeenCalled();
  });
});
