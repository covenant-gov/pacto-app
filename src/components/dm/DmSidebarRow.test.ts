// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import DmSidebarRow from './DmSidebarRow.svelte';
import { dmChatsByNpub } from '../../stores/dm';

const npub = 'npub1peerpreviewxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';

beforeEach(() => {
  dmChatsByNpub.set({});
});

afterEach(() => {
  cleanup();
  dmChatsByNpub.set({});
});

describe('DmSidebarRow preview', () => {
  it('shows the token and a relative time for a friend', () => {
    const at = Date.now() - (5 * 60_000 + 30_000);
    dmChatsByNpub.set({
      [npub]: {
        npub,
        hasFromMe: true,
        hasFromThem: true,
        lastAt: at,
        lastMessagePreview: 'photo',
        lastMessageAt: at,
        lastMessageFromMe: true,
        requestPreview: null,
      },
    });
    render(DmSidebarRow, { npub, onclick: () => {} });
    expect(screen.getByText('You: Photo')).toBeTruthy();
    expect(screen.getByText('5m')).toBeTruthy();
  });

  it('does not render the stored last message on a request', () => {
    dmChatsByNpub.set({
      [npub]: {
        npub,
        hasFromMe: false,
        hasFromThem: true,
        lastAt: Date.now(),
        lastMessagePreview: 'secret later message',
        lastMessageAt: Date.now(),
        lastMessageFromMe: false,
        requestPreview: 'hello there',
      },
    });
    render(DmSidebarRow, { npub, onclick: () => {} });
    expect(screen.queryByText('secret later message')).toBeNull();
    expect(screen.getByText('hello there')).toBeTruthy();
    expect(screen.queryByText('now')).toBeNull();
    expect(screen.queryByText('You: hello there')).toBeNull();
  });
});
