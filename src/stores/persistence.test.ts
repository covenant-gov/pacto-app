import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { loadAccountState } from './persistence';
import { squads, type Squad } from './squads';
import { setCurrentNpubForPersistence } from './persistence-context';

const mocks = vi.hoisted(() => ({
  hydrateSquadsFromDb: vi.fn(),
  tryCompleteOpenChannelJoins: vi.fn(),
  reconcileStaleInviteDecisions: vi.fn(),
}));

vi.mock('../lib/squad/squad-catalog', () => ({
  hydrateSquadsFromDb: mocks.hydrateSquadsFromDb,
}));
vi.mock('../lib/squad/open-channel-join', () => ({
  tryCompleteOpenChannelJoins: mocks.tryCompleteOpenChannelJoins,
}));
vi.mock('../lib/invites/accept-invite', () => ({
  tryCompleteAllPendingSquadAdmissions: vi.fn(),
  reconcileStaleInviteDecisions: mocks.reconcileStaleInviteDecisions,
}));
vi.mock('../lib/invites/pending-welcomes', () => ({
  tryCompleteAllPendingWelcomeFinalizations: vi.fn(),
}));
vi.mock('../lib/parent/pending-admit', () => ({
  loadPendingAdmitQueue: vi.fn(),
  startPendingAdmitDrain: vi.fn(),
}));
vi.mock('../lib/squad/join-inbox-holder-sync', () => ({
  startJoinInboxHolderSync: vi.fn(),
}));
vi.mock('../lib/squad/join-request-finalize', () => ({
  loadPendingApprovedJoins: vi.fn(),
  tryCompletePendingApprovedJoins: vi.fn(),
}));
vi.mock('./backup-verification', () => ({ loadBackupVerified: vi.fn() }));
vi.mock('./tor', () => ({ loadTorRoutingEnabled: vi.fn() }));

const parent: Squad = {
  id: 'ann-gid',
  name: 'Crew',
  channels: [{ name: 'announcements', groupId: 'ann-gid', order: 0 }],
  kind: 'squad',
  createdAt: 1,
  updatedAt: 1,
};

describe('account startup Welcome reconciliation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('localStorage', undefined);
    squads.set([]);
    mocks.tryCompleteOpenChannelJoins.mockResolvedValue(undefined);
  });

  afterEach(() => {
    squads.set([]);
    setCurrentNpubForPersistence(null);
    vi.unstubAllGlobals();
  });

  it('waits for DB hydration before discovering pending Welcomes for existing squads', async () => {
    const hydration = Promise.withResolvers<void>();
    mocks.hydrateSquadsFromDb.mockReturnValue(hydration.promise);
    mocks.tryCompleteOpenChannelJoins.mockImplementation(async () => {
      expect(get(squads)).toEqual([parent]);
    });

    loadAccountState('npub1joiner');
    expect(mocks.hydrateSquadsFromDb).toHaveBeenCalledTimes(1);
    expect(mocks.tryCompleteOpenChannelJoins).not.toHaveBeenCalled();
    // Flush deferred work while hydration is still pending.
    await Promise.resolve();
    await Promise.resolve();
    expect(mocks.tryCompleteOpenChannelJoins).not.toHaveBeenCalled();
    squads.set([parent]);
    hydration.resolve();
    await vi.waitFor(() => expect(mocks.tryCompleteOpenChannelJoins).toHaveBeenCalledTimes(1));
    expect(mocks.reconcileStaleInviteDecisions).toHaveBeenCalledTimes(1);
  });

  it('still discovers pending Welcomes when squad DB hydrate rejects', async () => {
    mocks.hydrateSquadsFromDb.mockRejectedValue(new Error('db unavailable'));
    loadAccountState('npub1joiner');
    await vi.waitFor(() => expect(mocks.tryCompleteOpenChannelJoins).toHaveBeenCalledTimes(1));
    expect(mocks.reconcileStaleInviteDecisions).not.toHaveBeenCalled();
  });
});
