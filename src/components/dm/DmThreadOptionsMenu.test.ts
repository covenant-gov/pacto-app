// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { get } from 'svelte/store';
import DmThreadOptionsMenu from './DmThreadOptionsMenu.svelte';
import { dmChatsByNpub, pinnedDmNpubs, pinnedList } from '../../stores/dm';
import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';

vi.mock('../../lib/utils/clipboard-copy', () => ({
  copyTextToClipboard: vi.fn(() => Promise.resolve(true)),
}));

vi.mock('../../lib/api/dm-mutes', () => ({
  setDmChatMute: vi.fn(() => Promise.resolve()),
  clearDmChatMute: vi.fn(() => Promise.resolve()),
  listDmChatMutes: vi.fn(() => Promise.resolve([])),
}));

vi.mock('../../lib/api/notifications', () => ({
  setNotificationLevel: vi.fn(),
  DEFAULT_NOTIFICATION_LEVEL: 'mentions',
}));

const peerA = 'npub1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const peerB = 'npub1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const peer = 'npub1peerxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

beforeEach(() => {
  dmChatsByNpub.set({
    [peerA]: {
      npub: peerA,
      hasFromMe: true,
      hasFromThem: true,
      lastAt: 1,
    },
    [peerB]: {
      npub: peerB,
      hasFromMe: true,
      hasFromThem: true,
      lastAt: 1,
    },
  });
  pinnedDmNpubs.set(new Set([peerA, peerB]));
});

afterEach(() => {
  cleanup();
  dmChatsByNpub.set({});
  pinnedDmNpubs.set(new Set());
  vi.clearAllMocks();
});

describe('DmThreadOptionsMenu', () => {
  it('shows pin count as n/5 · synced and copies npub via clipboard util', async () => {
    expect(get(pinnedList)).toHaveLength(2);

    render(DmThreadOptionsMenu, {
      props: {
        npub: peer,
        pinMenuVisible: true,
        isPinned: false,
        showWalletButton: true,
        canDelete: true,
        onSetNickname: () => {},
        onPin: () => {},
        onUnpin: () => {},
        onViewProfile: () => {},
        onBlock: () => {},
        onDelete: () => {},
      },
    });

    await fireEvent.click(screen.getByTitle('Options'));
    expect(await screen.findByText('2/5 · synced')).toBeTruthy();

    await fireEvent.click(screen.getByRole('menuitem', { name: 'Copy full npub' }));
    expect(copyTextToClipboard).toHaveBeenCalledWith(peer);
  });
});
