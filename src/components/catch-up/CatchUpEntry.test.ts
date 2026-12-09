// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

const acceptStagedChannelWelcome = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const acceptOfferedWelcome = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const resolveOneCatchUpEntry = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const closeCatchUpDrawer = vi.hoisted(() => vi.fn());
const treasuryAuthorityCrewVote = vi.hoisted(() => vi.fn().mockResolvedValue({ txHash: '0x1' }));
const getSquadCapabilities = vi.hoisted(() => vi.fn());
const showToast = vi.hoisted(() => vi.fn());
const getJoinInboxState = vi.hoisted(() => vi.fn());
const acceptJoinRequest = vi.hoisted(() => vi.fn());

vi.mock('../../lib/invites/accept-invite', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/invites/accept-invite')>();
  return {
    ...actual,
    acceptStagedChannelWelcome: (...args: unknown[]) => acceptStagedChannelWelcome(...args),
  };
});

vi.mock('../../lib/invites/pending-welcomes', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/invites/pending-welcomes')>();
  return {
    ...actual,
    acceptOfferedWelcome: (...args: unknown[]) => acceptOfferedWelcome(...args),
  };
});

vi.mock('../../stores/catch-up', () => ({
  resolveOneCatchUpEntry: (...args: unknown[]) => resolveOneCatchUpEntry(...args),
  closeCatchUpDrawer: (...args: unknown[]) => closeCatchUpDrawer(...args),
  hydrateCatchUpCount: vi.fn(),
}));

vi.mock('../../lib/squad/join-inbox', () => ({
  getJoinInboxState: (...args: unknown[]) => getJoinInboxState(...args),
}));

vi.mock('../../lib/squad/accept-join-request', () => ({
  acceptJoinRequest: (...args: unknown[]) => acceptJoinRequest(...args),
}));

vi.mock('../../stores/events-navigation', () => ({
  focusSquadEvent: vi.fn(),
  focusSquadEventSeries: vi.fn(),
}));

vi.mock('../../stores/toast', () => ({
  showToast: (...args: unknown[]) => showToast(...args),
}));

vi.mock('../../stores/backup-verification', () => ({
  requireBackupVerified: () => true,
}));

vi.mock('../../lib/governance/api/treasury', () => ({
  treasuryAuthorityCrewVote: (...args: unknown[]) => treasuryAuthorityCrewVote(...args),
  treasuryAuthorityCaptainVote: vi.fn(),
  treasuryAuthorityExecute: vi.fn(),
  listTreasuryProposals: vi.fn(),
}));

vi.mock('../../lib/governance/api/squad-admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/governance/api/squad-admin')>();
  return {
    ...actual,
    getSquadCapabilities: (...args: unknown[]) => getSquadCapabilities(...args),
  };
});

import CatchUpEntry from './CatchUpEntry.svelte';
import { pendingMlsWelcomes } from '../../stores/mls-chat';
import { squadInfraByParentId, squads, type Squad } from '../../stores/squads';
import { pendingJoinRequestsBySquadId } from '../../stores/squad-join-requests';
import { clearOnChainJobs } from '../../stores/pending-on-chain';
import { backendDmMessages } from '../../stores/dm';
import type { CatchUpEntry as CatchUpEntryType } from '../../lib/api/catch-up';
import { formatEventTimestampMs } from '../../lib/squad/squad-event-display';
import { eventTimeFormat } from '../../stores/event-time-format';
import {
  resetPendingOpenChannelJoins,
  upsertPendingOpenChannelJoin,
} from '../../lib/squad/pending-open-channel-joins';
import { setCurrentNpubForPersistence } from '../../stores/persistence-context';

function welcomeEntry(overrides: Partial<CatchUpEntryType> = {}): CatchUpEntryType {
  return {
    kind: 'welcome',
    chatId: 'group-1',
    sourceEventId: 'ev-1',
    ...overrides,
  } as CatchUpEntryType;
}

describe('CatchUpEntry', () => {
  beforeEach(() => {
    pendingMlsWelcomes.set([]);
    squads.set([]);
    backendDmMessages.set({});
    setCurrentNpubForPersistence('npub1joiner');
    resetPendingOpenChannelJoins();
    acceptStagedChannelWelcome.mockReset().mockResolvedValue(undefined);
    acceptOfferedWelcome.mockReset().mockResolvedValue(undefined);
    resolveOneCatchUpEntry.mockReset().mockResolvedValue(undefined);
    closeCatchUpDrawer.mockReset();
    treasuryAuthorityCrewVote.mockReset().mockResolvedValue({ txHash: '0x1' });
    showToast.mockReset();
    getJoinInboxState.mockReset();
    acceptJoinRequest.mockReset();
    clearOnChainJobs();
    pendingJoinRequestsBySquadId.set({});
    getSquadCapabilities.mockReset().mockResolvedValue({
      rosterAddress: '0x1111111111111111111111111111111111111111',
      wearsCaptain: false,
      wearsCrew: true,
      captainIsSafe: false,
      roleLabel: 'Crew',
      squadAdminFull: false,
      squadAdminPaused: false,
      capabilities: { crewVote: { allowed: true, reason: '' } },
    });
    squadInfraByParentId.set({
      'squad-1': [
        {
          id: 'infra',
          parentId: 'squad-1',
          infraType: 'pacto_gov',
          chain: 'sepolia',
          canonicalRef: 'ref',
          providerPayload: JSON.stringify({
            treasuryAuthority: '0xabc',
            safe: '0xsafe',
          }),
          createdAtMs: 0,
          updatedAtMs: 0,
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    eventTimeFormat.set('system');
    pendingMlsWelcomes.set([]);
    squads.set([]);
    backendDmMessages.set({});
    resetPendingOpenChannelJoins();
    setCurrentNpubForPersistence(null);
    squadInfraByParentId.set({});
    pendingJoinRequestsBySquadId.set({});
    clearOnChainJobs();
  });

  it('disables Accept when no matching pending welcome exists for the entry chatId', () => {
    render(CatchUpEntry, { props: { entry: welcomeEntry({ chatId: 'group-missing' }) } });
    const accept = screen.getByText('Accept').closest('button') as HTMLButtonElement;
    expect(accept.disabled).toBe(true);
  });

  it.each(['system', '12h', '24h'] as const)('labels an event reminder by kind and fire time only in %s format', (clockFormat) => {
    eventTimeFormat.set(clockFormat);
    squads.set([
      {
        id: 'squad-1',
        name: 'Crew',
        channels: [{ name: 'announcements', groupId: 'grp-ann', order: 0 }],
        kind: 'squad',
      } as unknown as Squad,
    ]);
    const fireAtMs = 1_767_224_700_000;
    render(CatchUpEntry, {
      props: {
        entry: {
          id: 'c1',
          kind: 'event_reminder',
          chatId: 'grp-ann',
          sourceEventId: `evt-1:${fireAtMs}`,
          createdAt: 0,
          resolvedAt: null,
        },
      },
    });
    expect(screen.getByText('Event reminder')).toBeTruthy();
    expect(screen.getByText(formatEventTimestampMs(fireAtMs, { locale: 'en', clockFormat }))).toBeTruthy();
    expect((screen.getByText('Event reminder').closest('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('accepts a wanted open-channel welcome as a channel, not a new squad', async () => {
    upsertPendingOpenChannelJoin({
      parentId: 'ann-gid',
      groupId: 'g-c1',
      name: 'c1',
      access: 'open',
    });
    pendingMlsWelcomes.set([
      {
        id: 'w-c1',
        wrapper_event_id: 'ev-1',
        nostr_group_id: 'g-c1',
        group_name: 'c1',
        group_description: null,
        group_admin_pubkeys: [],
        group_relays: [],
        welcomer: 'npub1admit',
        member_count: 2,
      },
    ]);
    render(CatchUpEntry, { props: { entry: welcomeEntry({ chatId: 'g-c1' }) } });
    await fireEvent.click(screen.getByText('Accept'));
    await vi.waitFor(() => {
      expect(acceptStagedChannelWelcome).toHaveBeenCalledWith({
        welcomeId: 'w-c1',
        channelGroupId: 'g-c1',
        parentId: 'ann-gid',
        channelName: 'c1',
        access: 'open',
      });
    });
    expect(acceptOfferedWelcome).not.toHaveBeenCalled();
  });

  it('votes yea on a treasury prompt and clears the row', async () => {
    render(CatchUpEntry, {
      props: {
        entry: {
          id: 'row-1',
          kind: 'action_prompt',
          chatId: 'grp-ann',
          sourceEventId: 'gov-vote:treasury:squad-1:7',
          createdAt: 0,
          resolvedAt: null,
        },
      },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Vote yea' }));
    await vi.waitFor(() => {
      expect(treasuryAuthorityCrewVote).toHaveBeenCalledWith(
        expect.objectContaining({
          parentId: 'squad-1',
          proposalId: '7',
          support: true,
          treasuryAuthority: '0xabc',
        }),
      );
      expect(resolveOneCatchUpEntry).toHaveBeenCalledWith('gov-vote:treasury:squad-1:7');
    });
  });

  it('keeps the row when a treasury vote fails', async () => {
    treasuryAuthorityCrewVote.mockRejectedValueOnce(new Error('nope'));
    render(CatchUpEntry, {
      props: {
        entry: {
          id: 'row-1',
          kind: 'action_prompt',
          chatId: 'grp-ann',
          sourceEventId: 'gov-vote:treasury:squad-1:7',
          createdAt: 0,
          resolvedAt: null,
        },
      },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Vote yea' }));
    await vi.waitFor(() => {
      expect(showToast).toHaveBeenCalledWith('nope', undefined, undefined, { error: true });
    });
    expect(resolveOneCatchUpEntry).not.toHaveBeenCalled();
  });

  it('closes the drawer when Open navigates', async () => {
    squads.set([
      {
        id: 'squad-1',
        name: 'Crew',
        channels: [{ name: 'announcements', groupId: 'grp-ann', order: 0 }],
        kind: 'squad',
      } as unknown as Squad,
    ]);
    render(CatchUpEntry, {
      props: {
        entry: {
          id: 'c1',
          kind: 'mention',
          chatId: 'grp-ann',
          sourceEventId: 'e1',
          createdAt: 0,
          resolvedAt: null,
        },
      },
    });
    await fireEvent.click(screen.getByText('Mention'));
    expect(closeCatchUpDrawer).toHaveBeenCalledOnce();
  });

  it('does not admit a join request unless this account holds the inbox secret', async () => {
    getJoinInboxState.mockResolvedValue({ iAmHolder: false, hasLocalSecret: true });
    squads.set([{ id: 'squad-1', name: 'Crew', channels: [], kind: 'squad' } as unknown as Squad]);
    pendingJoinRequestsBySquadId.set({
      'squad-1': [
        {
          eventId: 'evt-1',
          requesterNpub: 'npub1req',
          squadId: 'squad-1',
          squadName: 'Crew',
          broadcastEventId: 'b1',
          createdAt: 0,
          status: 'pending',
        },
      ],
    });
    render(CatchUpEntry, {
      props: {
        entry: {
          id: 'row-join',
          kind: 'action_prompt',
          chatId: 'grp-ann',
          sourceEventId: 'join-request:evt-1',
          createdAt: 0,
          resolvedAt: null,
        },
      },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Accept' }));
    await vi.waitFor(() => {
      expect(getJoinInboxState).toHaveBeenCalledWith('squad-1');
    });
    expect(acceptJoinRequest).not.toHaveBeenCalled();
    expect(resolveOneCatchUpEntry).not.toHaveBeenCalled();
  });
});
