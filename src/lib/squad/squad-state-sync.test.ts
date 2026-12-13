import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const {
  sendDmMessage,
  syncMlsGroupsNow,
  listMlsGroups,
  listPendingMlsWelcomes,
  regenerateDeviceKeypackage,
  publishSquadEvmRosterSnapshot,
  publishSquadNetworkUpdated,
  publishSquadRpcUpdated,
  listSquadInfra,
  currentUser,
  publishSquadChannelsCatalog,
  publishSquadIdentityUpdated,
  republishSquadTools,
  getMlsGroupMembers,
  inviteMemberToGroup,
  requireMySquadPrivilege,
  mockParent,
} = vi.hoisted(() => {
  /** Minimal writable stand-in so hoisted mocks avoid `require('svelte/store')`. */
  function makeStore<T>(initial: T) {
    let value = initial;
    const subs = new Set<(v: T) => void>();
    return {
      subscribe(run: (v: T) => void) {
        subs.add(run);
        run(value);
        return () => {
          subs.delete(run);
        };
      },
      set(next: T) {
        value = next;
        for (const run of subs) run(value);
      },
      update(fn: (v: T) => T) {
        this.set(fn(value));
      },
    };
  }
  return {
    sendDmMessage: vi.fn(),
    syncMlsGroupsNow: vi.fn(),
    listMlsGroups: vi.fn(),
    listPendingMlsWelcomes: vi.fn(),
    regenerateDeviceKeypackage: vi.fn(),
    publishSquadEvmRosterSnapshot: vi.fn(),
    publishSquadNetworkUpdated: vi.fn(),
    publishSquadRpcUpdated: vi.fn(),
    listSquadInfra: vi.fn(),
    publishSquadChannelsCatalog: vi.fn(),
    publishSquadIdentityUpdated: vi.fn(),
    republishSquadTools: vi.fn(),
    getMlsGroupMembers: vi.fn(),
    inviteMemberToGroup: vi.fn(),
    requireMySquadPrivilege: vi.fn(),
    currentUser: makeStore<{ npub: string } | null>({ npub: 'npub1responder' }),
    mockParent: {
      id: 'ann-gid',
      name: 'Alpha',
      iconUrl: 'https://cdn.example/a.jpg' as string | undefined,
      channels: [
        { name: 'announcements', groupId: 'ann-gid', order: 0 },
        { name: 'ops', groupId: 'g-ops', order: 1, access: 'open' },
      ],
      kind: 'squad',
      createdAt: 1,
      updatedAt: 1,
    },
  };
});

vi.mock('../governance/squad-privilege-enforce', () => ({
  decideSquadPrivilege: vi.fn(async () => ({ ok: true, active: true })),
  requireMySquadPrivilege: (parentId: string, action: string) =>
    requireMySquadPrivilege(parentId, action),
}));

vi.mock('../api/nostr', () => ({
  sendDmMessage: (...args: unknown[]) => sendDmMessage(...args),
  syncMlsGroupsNow: (...args: unknown[]) => syncMlsGroupsNow(...args),
  listMlsGroups: (...args: unknown[]) => listMlsGroups(...args),
  listPendingMlsWelcomes: (...args: unknown[]) => listPendingMlsWelcomes(...args),
  regenerateDeviceKeypackage: (...args: unknown[]) => regenerateDeviceKeypackage(...args),
  getMlsGroupMembers: (...args: unknown[]) => getMlsGroupMembers(...args),
  inviteMemberToGroup: (...args: unknown[]) => inviteMemberToGroup(...args),
  formatChannelInSquadMessage: () => 'channel-notify',
  republishSquadTools: (...args: unknown[]) => republishSquadTools(...args),
}));

vi.mock('./squad-identity-announce', () => ({
  publishSquadIdentityUpdated: (...args: unknown[]) => publishSquadIdentityUpdated(...args),
}));

vi.mock('./squad-channels-catalog', () => ({
  publishSquadChannelsCatalog: (...args: unknown[]) => publishSquadChannelsCatalog(...args),
}));

vi.mock('../parent-navbar', () => ({
  getAnnouncementsChannel: () => ({ name: 'announcements', groupId: 'ann-gid', order: 0 }),
}));

vi.mock('../../stores/squads', () => ({
  squads: {
    subscribe: (run: (v: unknown) => void) => {
      run([mockParent]);
      return () => {};
    },
  },
}));
vi.mock('./squad-evm-roster-snapshot', () => ({
  publishSquadEvmRosterSnapshot: (...args: unknown[]) => publishSquadEvmRosterSnapshot(...args),
}));

vi.mock('./squad-network-share', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./squad-network-share')>();
  return {
    ...actual,
    publishSquadNetworkUpdated: (...args: unknown[]) => publishSquadNetworkUpdated(...args),
  };
});

vi.mock('./squad-rpc-share', () => ({
  publishSquadRpcUpdated: (...args: unknown[]) => publishSquadRpcUpdated(...args),
}));

vi.mock('../governance/api', () => ({
  listSquadInfra: (...args: unknown[]) => listSquadInfra(...args),
  squadInfraLegacyProvider: (t: string) => (t === 'standalone_safe' ? 'gnosis_safe' : t),
}));

vi.mock('../governance/gov-replica', () => ({
  listSquadGovReplica: vi.fn(async () => []),
  parseGovReplicaSnapshot: (raw: string) => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },
}));

vi.mock('./join-inbox', () => ({
  getJoinInboxState: vi.fn(async () => null),
  formatJoinInboxMeta: vi.fn((state: { squadId: string }) =>
    JSON.stringify({ schema: 'pacto.squad.join_inbox.meta.v1', squadId: state.squadId }),
  ),
}));

vi.mock('../../stores/auth-session', () => ({
  currentUser,
}));

import {
  formatSquadStateSyncRequest,
  isSquadStateSyncInFlight,
  maybeAutoRequestSquadStateSyncAfterJoin,
  parseSquadStateSyncRequest,
  requestSquadStateSync,
  resetSquadStateSyncRequestInFlight,
  resetSquadStateSyncRespondStateForTests,
  respondToSquadStateSyncRequest,
  SQUAD_STATE_SYNC_REQUEST_TYPE,
} from './squad-state-sync';
import { pendingOpenChannelJoins } from './pending-open-channel-joins';

describe('squad-state-sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSquadStateSyncRespondStateForTests();
    resetSquadStateSyncRequestInFlight();
    currentUser.set({ npub: 'npub1responder' });
    syncMlsGroupsNow.mockResolvedValue({ synced: 0, total: 0 });
    listMlsGroups.mockReset().mockResolvedValue(['ann-gid', 'g-ops']);
    listPendingMlsWelcomes.mockReset().mockResolvedValue([]);
    regenerateDeviceKeypackage.mockReset().mockResolvedValue(undefined);
    pendingOpenChannelJoins.set([]);
    sendDmMessage.mockResolvedValue(undefined);
    publishSquadEvmRosterSnapshot.mockResolvedValue(true);
    publishSquadNetworkUpdated.mockResolvedValue(true);
    publishSquadRpcUpdated.mockResolvedValue(true);
    publishSquadChannelsCatalog.mockResolvedValue(true);
    publishSquadIdentityUpdated.mockResolvedValue(true);
    republishSquadTools.mockResolvedValue(undefined);
    getMlsGroupMembers.mockResolvedValue({ group_id: 'g', members: [], admins: [], pending_welcomes: [] });
    inviteMemberToGroup.mockResolvedValue(undefined);
    requireMySquadPrivilege.mockReset();
    requireMySquadPrivilege.mockResolvedValue({ ok: true, active: false, flags: null });
    listSquadInfra.mockResolvedValue([]);
    mockParent.iconUrl = 'https://cdn.example/a.jpg';
    mockParent.channels = [
      { name: 'announcements', groupId: 'ann-gid', order: 0 },
      { name: 'ops', groupId: 'g-ops', order: 1, access: 'open' },
    ];
    const session = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => session.get(k) ?? null,
      setItem: (k: string, v: string) => {
        session.set(k, v);
      },
      removeItem: (k: string) => {
        session.delete(k);
      },
      clear: () => session.clear(),
      key: () => null,
      get length() {
        return session.size;
      },
    } as Storage);
  });

  afterEach(() => {
    resetSquadStateSyncRequestInFlight();
    vi.unstubAllGlobals();
  });

  it('formats and parses a sync request', () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-1',
      requesterNpub: 'npub1joiner',
    });
    expect(JSON.parse(raw)).toMatchObject({
      type: SQUAD_STATE_SYNC_REQUEST_TYPE,
      pacto_virtual_bucket: 'announcements',
      payload: {
        parent_id: 'ann-gid',
        request_id: 'req-1',
        requester_npub: 'npub1joiner',
      },
    });
    expect(parseSquadStateSyncRequest(raw)).toEqual({
      parent_id: 'ann-gid',
      request_id: 'req-1',
      requester_npub: 'npub1joiner',
      requested: [
        'evm',
        'infra',
        'network',
        'rpc',
        'channels',
        'identity',
        'gov_replica',
        'join_inbox',
        'tools',
      ],
    });
  });

  it('round-trips explicit missing-group readiness and rejects malformed signals', () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-readiness',
      requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    expect(parseSquadStateSyncRequest(raw)?.missing_group_ids).toEqual(['g-ops']);
    const envelope = JSON.parse(raw);
    for (const invalid of ['g-ops', [null], [' ']]) {
      envelope.payload.missing_group_ids = invalid;
      expect(parseSquadStateSyncRequest(JSON.stringify(envelope))).toBeNull();
    }
  });

  it('rejects invalid sync request envelopes', () => {
    expect(parseSquadStateSyncRequest(null)).toBeNull();
    expect(parseSquadStateSyncRequest(undefined)).toBeNull();
    expect(parseSquadStateSyncRequest(12 as unknown as string)).toBeNull();
    expect(parseSquadStateSyncRequest('plain')).toBeNull();
    expect(parseSquadStateSyncRequest('{')).toBeNull();
    expect(parseSquadStateSyncRequest('null')).toBeNull();
    expect(parseSquadStateSyncRequest(JSON.stringify({ type: 'other' }))).toBeNull();
    expect(
      parseSquadStateSyncRequest(JSON.stringify({ type: SQUAD_STATE_SYNC_REQUEST_TYPE, payload: null })),
    ).toBeNull();
    expect(
      parseSquadStateSyncRequest(
        JSON.stringify({
          type: SQUAD_STATE_SYNC_REQUEST_TYPE,
          payload: { parent_id: '', request_id: 'r', requester_npub: 'n' },
        }),
      ),
    ).toBeNull();
    expect(
      parseSquadStateSyncRequest(
        JSON.stringify({
          type: SQUAD_STATE_SYNC_REQUEST_TYPE,
          payload: {
            parent_id: 'p',
            request_id: 'r',
            requester_npub: 'n',
            requested: ['evm', 2, 'infra'],
          },
        }),
      ),
    ).toEqual({
      parent_id: 'p',
      request_id: 'r',
      requester_npub: 'n',
      requested: ['evm', 'infra'],
    });
    expect(
      parseSquadStateSyncRequest(
        JSON.stringify({
          type: SQUAD_STATE_SYNC_REQUEST_TYPE,
          payload: { parent_id: 'p', request_id: 'r', requester_npub: 'n' },
        }),
      )?.requested,
    ).toBeUndefined();
  });

  it('publishes a request via requestSquadStateSync', async () => {
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(true);
    expect(syncMlsGroupsNow).toHaveBeenCalledWith('ann-gid');
    expect(sendDmMessage).toHaveBeenCalledWith(
      'ann-gid',
      expect.stringContaining(SQUAD_STATE_SYNC_REQUEST_TYPE),
      '',
      { virtualBucket: 'announcements' },
    );
  });

  it('refreshes the KeyPackage before reporting a roster-known channel missing locally', async () => {
    listMlsGroups.mockResolvedValue(['ann-gid']);
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(true);
    expect(regenerateDeviceKeypackage).toHaveBeenCalledTimes(1);
    expect(regenerateDeviceKeypackage.mock.invocationCallOrder[0])
      .toBeLessThan(sendDmMessage.mock.invocationCallOrder[0]);
    const request = parseSquadStateSyncRequest(sendDmMessage.mock.calls[0][1]);
    expect(request?.missing_group_ids).toEqual(['g-ops']);
  });

  it('carries receiver readiness through Request sync to an authorized fresh Welcome', async () => {
    currentUser.set({ npub: 'npub1joiner' });
    listMlsGroups.mockResolvedValue(['ann-gid']);
    await requestSquadStateSync('ann-gid');
    const request = sendDmMessage.mock.calls[0][1];
    currentUser.set({ npub: 'npub1responder' });
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops', members: ['npub1joiner'], admins: ['npub1responder'], pending_welcomes: [],
    });
    await respondToSquadStateSyncRequest(request, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledExactlyOnceWith('g-ops', 'npub1joiner', false, 'ann-gid');
    expect(sendDmMessage).toHaveBeenCalledWith('npub1joiner', 'channel-notify');
  });

  it('reports pending catalog joins even when no sidebar row exists', async () => {
    pendingOpenChannelJoins.set([
      { parentId: 'ann-gid', groupId: 'g-catalog', name: 'catalog', access: 'open', at: Date.now() },
      { parentId: 'ann-gid', groupId: 'g-closed', name: 'private', access: 'closed', at: Date.now() },
      { parentId: 'other', groupId: 'g-other', name: 'other', access: 'open', at: Date.now() },
    ]);
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(true);
    expect(parseSquadStateSyncRequest(sendDmMessage.mock.calls[0][1])?.missing_group_ids)
      .toEqual(['g-catalog']);
  });

  it('does not request destructive restoration for joined or pending-welcome channels', async () => {
    listMlsGroups.mockResolvedValue(['ann-gid']);
    listPendingMlsWelcomes.mockResolvedValue([{ nostr_group_id: 'G-OPS' }]);
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(true);
    expect(regenerateDeviceKeypackage).not.toHaveBeenCalled();
    expect(parseSquadStateSyncRequest(sendDmMessage.mock.calls[0][1])?.missing_group_ids).toEqual([]);
    sendDmMessage.mockClear();
    listMlsGroups.mockResolvedValue(['ann-gid', 'G-OPS']);
    listPendingMlsWelcomes.mockResolvedValue([]);
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(true);
    expect(regenerateDeviceKeypackage).not.toHaveBeenCalled();
    expect(parseSquadStateSyncRequest(sendDmMessage.mock.calls[0][1])?.missing_group_ids).toEqual([]);
  });

  it('fails without publishing restoration claims when readiness cannot be read', async () => {
    listMlsGroups.mockRejectedValue(new Error('MLS store unavailable'));
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(false);
    expect(regenerateDeviceKeypackage).not.toHaveBeenCalled();
    expect(sendDmMessage).not.toHaveBeenCalled();
    expect(isSquadStateSyncInFlight('ann-gid')).toBe(false);
  });

  it('fails without publishing restoration claims when fresh KeyPackage publication fails', async () => {
    listMlsGroups.mockResolvedValue(['ann-gid']);
    regenerateDeviceKeypackage.mockRejectedValue(new Error('relay unavailable'));
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(false);
    expect(sendDmMessage).not.toHaveBeenCalled();
    expect(isSquadStateSyncInFlight('ann-gid')).toBe(false);
  });

  it('marks sync request in-flight during publish and no-ops concurrent calls', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    sendDmMessage.mockImplementation(async () => {
      expect(isSquadStateSyncInFlight('ann-gid')).toBe(true);
      await gate;
    });

    const pending = requestSquadStateSync('ann-gid');
    await vi.waitFor(() => expect(isSquadStateSyncInFlight('ann-gid')).toBe(true));
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(false);
    expect(sendDmMessage).toHaveBeenCalledTimes(1);

    release();
    await expect(pending).resolves.toBe(true);
    expect(isSquadStateSyncInFlight('ann-gid')).toBe(false);
  });

  it('requestSquadStateSync handles empty gid, missing user, and publish failures', async () => {
    await expect(requestSquadStateSync('  ')).resolves.toBe(false);
    currentUser.set(null);
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(false);
    currentUser.set({ npub: 'npub1responder' });
    syncMlsGroupsNow.mockRejectedValueOnce(new Error('offline'));
    sendDmMessage.mockRejectedValueOnce(new Error('relay down'));
    await expect(requestSquadStateSync('ann-gid')).resolves.toBe(false);
  });

  it('maybeAutoRequestSquadStateSyncAfterJoin runs once per session', async () => {
    await maybeAutoRequestSquadStateSyncAfterJoin('  ');
    expect(sendDmMessage).not.toHaveBeenCalled();
    await maybeAutoRequestSquadStateSyncAfterJoin('ann-gid');
    expect(sendDmMessage).toHaveBeenCalledTimes(1);
    await maybeAutoRequestSquadStateSyncAfterJoin('ann-gid');
    expect(sendDmMessage).toHaveBeenCalledTimes(1);
  });

  it('ignores own sync request when responding', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-2',
      requesterNpub: 'npub1responder',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1responder');
    expect(publishSquadEvmRosterSnapshot).not.toHaveBeenCalled();
    expect(publishSquadNetworkUpdated).not.toHaveBeenCalled();
  });

  it('republishes EVM, announcements infra, and network for peer requests', async () => {
    listSquadInfra.mockResolvedValueOnce([
      {
        id: 'gov-1',
        parentId: 'ann-gid',
        infraType: 'pacto_gov',
        chain: 'sepolia',
        canonicalRef: '42',
        providerPayload: '{}',
        createdAtMs: 1,
        updatedAtMs: 1,
      },
      {
        id: 'safe-1',
        parentId: 'ann-gid',
        infraType: 'standalone_safe',
        chain: 'sepolia',
        canonicalRef: '0xabc',
        createdAtMs: 1,
        updatedAtMs: 1,
      },
      {
        id: 'pacto-gov-wargame-ann-gid',
        parentId: 'ann-gid',
        infraType: 'pacto_gov_wargame',
        chain: 'sepolia',
        canonicalRef: '99',
        providerPayload: JSON.stringify({
          status: 'active',
          round: '1',
          gameSquadId: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
          sponsor: '0x5555555555555555555555555555555555555555',
        }),
        createdAtMs: 1,
        updatedAtMs: 1,
      },
    ]);
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-3',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalledWith('ann-gid', null);
    expect(publishSquadNetworkUpdated).toHaveBeenCalledWith('ann-gid');
    expect(publishSquadIdentityUpdated).toHaveBeenCalled();
    const govCalls = sendDmMessage.mock.calls.filter((c) =>
      String(c[1]).includes('governance_updated'),
    );
    expect(govCalls).toHaveLength(1);
    expect(String(govCalls[0][1])).toContain('pacto_gov');
    expect(String(govCalls[0][1])).not.toContain('gnosis_safe');
    const warCalls = sendDmMessage.mock.calls.filter((c) =>
      String(c[1]).includes('war_game_updated'),
    );
    expect(warCalls).toHaveLength(1);
    expect(String(warCalls[0][1])).toContain('game_squad_id');
    expect(String(warCalls[0][1])).not.toContain('"provider":"pacto_gov"');
  });

  it('looks up the bind with the catalog parent id when it differs from announcements', async () => {
    mockParent.id = 'squad-catalog';
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-catalog-bind',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalledWith('ann-gid', 'squad-catalog');
    mockParent.id = 'ann-gid';
  });

  it('skips EVM snapshot when no certified rows but still syncs network', async () => {
    publishSquadEvmRosterSnapshot.mockResolvedValueOnce(false);
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-unbound',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalled();
    expect(publishSquadNetworkUpdated).toHaveBeenCalledWith('ann-gid');
  });

  it('debounces duplicate respond for the same request_id', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-4',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalledTimes(1);
    expect(publishSquadNetworkUpdated).toHaveBeenCalledTimes(1);
  });

  it('ignores sync requests whose parent_id differs from the MLS groupId', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'other-parent',
      requestId: 'req-5',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).not.toHaveBeenCalled();
    expect(publishSquadNetworkUpdated).not.toHaveBeenCalled();
    expect(listSquadInfra).not.toHaveBeenCalled();
  });

  it('allows retry when republish fails without recording cooldown', async () => {
    publishSquadEvmRosterSnapshot.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    publishSquadNetworkUpdated.mockResolvedValue(false);
    publishSquadRpcUpdated.mockResolvedValue(false);
    publishSquadChannelsCatalog.mockResolvedValue(false);
    publishSquadIdentityUpdated.mockResolvedValue(false);
    republishSquadTools.mockRejectedValue(new Error('tools'));
    inviteMemberToGroup.mockRejectedValue(new Error('skip'));
    listSquadInfra.mockResolvedValue([]);
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-6',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalledTimes(2);
  });

  it('does not infer missing receiver state from sender roster membership alone', async () => {
    listSquadInfra.mockResolvedValueOnce([]);
    getMlsGroupMembers.mockResolvedValueOnce({
      group_id: 'g-ops',
      members: ['npub1joiner'],
      admins: [],
      pending_welcomes: [],
    });
    const raw = JSON.stringify({
      type: SQUAD_STATE_SYNC_REQUEST_TYPE,
      payload: {
        parent_id: 'ann-gid',
        request_id: 'req-infra',
        requester_npub: 'npub1joiner',
        requested: ['infra', 'channels'],
      },
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadEvmRosterSnapshot).not.toHaveBeenCalled();
    expect(publishSquadNetworkUpdated).not.toHaveBeenCalled();
    expect(publishSquadChannelsCatalog).toHaveBeenCalled();
    expect(republishSquadTools).not.toHaveBeenCalled();
    expect(publishSquadIdentityUpdated).not.toHaveBeenCalled();
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
  });

  it('restores a roster-known open-channel member only when explicitly missing on the receiver', async () => {
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops',
      members: ['npub1joiner'],
      admins: ['npub1responder'],
      pending_welcomes: [],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-restore-missing',
      requesterNpub: 'npub1joiner',
      missingGroupIds: ['G-OPS'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledExactlyOnceWith('g-ops', 'npub1joiner', false, 'ann-gid');
    expect(sendDmMessage).toHaveBeenCalledWith('npub1joiner', 'channel-notify');
  });

  it('elects one MLS admin to restore the same missing member across responders', async () => {
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops',
      members: ['npub1joiner'],
      admins: ['npub1responder', 'npub1earlier'],
      pending_welcomes: [],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-two-admins', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
    resetSquadStateSyncRequestInFlight();
    currentUser.set({ npub: 'npub1earlier' });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledExactlyOnceWith('g-ops', 'npub1joiner', false, 'ann-gid');
  });

  it('leaves an existing pending Welcome under the invite retry flow', async () => {
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops',
      members: ['npub1joiner'],
      admins: ['npub1responder'],
      pending_welcomes: ['NPUB1JOINER'],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-pending-welcome', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
  });

  it('does not restore roster members without local MLS admin rights', async () => {
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops', members: ['npub1joiner'], admins: [], pending_welcomes: [],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-not-admin', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
  });

  it('does not restore without inviteAccept even for an MLS admin', async () => {
    requireMySquadPrivilege.mockResolvedValue({ ok: false, reason: 'denied' });
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops', members: ['npub1joiner'], admins: ['npub1responder'], pending_welcomes: [],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-no-privilege', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
  });

  it('never restores closed or public channels named by the requester', async () => {
    mockParent.channels.push(
      { name: 'private', groupId: 'g-closed', order: 2, access: 'closed' },
      { name: 'public', groupId: 'g-public', order: 3, access: 'public' },
    );
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops', members: ['npub1joiner'], admins: ['npub1responder'], pending_welcomes: [],
    });
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-closed', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-closed', 'g-public'],
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(getMlsGroupMembers).toHaveBeenCalledExactlyOnceWith('g-ops');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
  });

  it('dedupes concurrent restoration of the same request and clears dedupe on account reset', async () => {
    getMlsGroupMembers.mockResolvedValue({
      group_id: 'g-ops', members: ['npub1joiner'], admins: ['npub1responder'], pending_welcomes: [],
    });
    const { promise, resolve: release } = Promise.withResolvers<void>();
    inviteMemberToGroup.mockReturnValueOnce(promise);
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid', requestId: 'req-concurrent-restore', requesterNpub: 'npub1joiner',
      missingGroupIds: ['g-ops'],
    });
    const first = respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    await vi.waitFor(() => expect(inviteMemberToGroup).toHaveBeenCalledTimes(1));
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledTimes(1);
    release();
    await first;
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledTimes(1);
    resetSquadStateSyncRequestInFlight();
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledTimes(2);
  });

  it('skips identity republish when the local squad has no photo', async () => {
    mockParent.iconUrl = undefined;
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-no-icon',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadIdentityUpdated).not.toHaveBeenCalled();
  });

  it('skips identity republish when requested omits identity', async () => {
    const raw = JSON.stringify({
      type: SQUAD_STATE_SYNC_REQUEST_TYPE,
      payload: {
        parent_id: 'ann-gid',
        request_id: 'req-no-identity',
        requester_npub: 'npub1joiner',
        requested: ['evm'],
      },
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(publishSquadIdentityUpdated).not.toHaveBeenCalled();
    expect(publishSquadEvmRosterSnapshot).toHaveBeenCalled();
  });

  it('admits a missing open channel with the parent id', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-admit',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(inviteMemberToGroup).toHaveBeenCalledWith('g-ops', 'npub1joiner', false, 'ann-gid');
  });

  it('does not mark a sync handled when tools republish fails', async () => {
    publishSquadChannelsCatalog.mockResolvedValue(true);
    republishSquadTools.mockRejectedValue(new Error('tools'));
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-tools-fail',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(republishSquadTools).toHaveBeenCalledTimes(2);
  });

  it('republishes tools on a full sync request', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-tools',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1joiner');
    expect(republishSquadTools).toHaveBeenCalledWith('ann-gid');
  });

  it('ignores a sync request whose author is not the requester', async () => {
    const raw = formatSquadStateSyncRequest({
      parentId: 'ann-gid',
      requestId: 'req-forged',
      requesterNpub: 'npub1joiner',
    });
    await respondToSquadStateSyncRequest(raw, 'ann-gid', 'npub1other');
    expect(inviteMemberToGroup).not.toHaveBeenCalled();
    expect(publishSquadEvmRosterSnapshot).not.toHaveBeenCalled();
    expect(publishSquadChannelsCatalog).not.toHaveBeenCalled();
  });
});
