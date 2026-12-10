import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { runPaletteCommand } from './actions';
import { activeTopNavTab, activeView } from '../../stores/navigation';
import { catchUpDrawerOpen, resetCatchUpStore } from '../../stores/catch-up';
import {
  activeDmId,
  activeDmTab,
  composingNewChat,
  dmChatsByNpub,
  pinnedDmNpubs,
} from '../../stores/dm';

describe('runPaletteCommand catch-up', () => {
  beforeEach(() => {
    resetCatchUpStore();
    activeView.set('profile');
  });

  it('opens the drawer from any view', () => {
    runPaletteCommand({ type: 'catch-up' });
    expect(get(activeView)).toBe('hub');
    expect(get(catchUpDrawerOpen)).toBe(true);
  });
});

describe('runPaletteCommand dm', () => {
  beforeEach(() => {
    dmChatsByNpub.set({});
    pinnedDmNpubs.set(new Set());
    activeDmTab.set('requests');
    activeDmId.set(null);
    composingNewChat.set(false);
    activeTopNavTab.set('commons');
  });

  afterEach(() => {
    dmChatsByNpub.set({});
    pinnedDmNpubs.set(new Set());
    activeDmTab.set('friends');
    activeDmId.set(null);
    composingNewChat.set(false);
  });

  it('opens a pinned peer on the Friends tab', () => {
    dmChatsByNpub.set({
      npub1alice: {
        npub: 'npub1alice',
        hasFromMe: true,
        hasFromThem: true,
        lastAt: 1,
      },
    });
    pinnedDmNpubs.set(new Set(['npub1alice']));

    runPaletteCommand({ type: 'dm', npub: 'npub1alice' });

    expect(get(activeTopNavTab)).toBe('dms');
    expect(get(activeDmTab)).toBe('friends');
    expect(get(activeDmId)).toBe('npub1alice');
    expect(get(composingNewChat)).toBe(false);
  });
});