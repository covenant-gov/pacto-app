import { describe, expect, it } from 'vitest';
import { countMessagesAfter, formatUnreadBadgeCount, isScrollAtBottom, sumUnreadForChats } from './dm-unread';

describe('sumUnreadForChats', () => {
  it('sums the listed chats and ignores MLS ids that were not passed', () => {
    expect(
      sumUnreadForChats({ npub1alice: 2, npub1bob: 0, 'mls-group-1': 9 }, ['npub1alice', 'npub1bob']),
    ).toBe(2);
    expect(sumUnreadForChats({ npub1alice: 2 }, ['npub1alice', 'npub1alice'])).toBe(2);
  });
});

describe('formatUnreadBadgeCount', () => {
  it('formats counts for badges', () => {
    expect(formatUnreadBadgeCount(0)).toBe('');
    expect(formatUnreadBadgeCount(3)).toBe('3');
    expect(formatUnreadBadgeCount(99)).toBe('99');
    expect(formatUnreadBadgeCount(100)).toBe('99+');
    expect(formatUnreadBadgeCount(-1)).toBe('');
  });
});

describe('isScrollAtBottom', () => {
  it('detects when scroller is near the bottom', () => {
    const el = {
      scrollHeight: 1000,
      scrollTop: 850,
      clientHeight: 100,
    } as HTMLElement;
    expect(isScrollAtBottom(el)).toBe(true);
    expect(isScrollAtBottom({ ...el, scrollTop: 700 } as HTMLElement)).toBe(false);
  });

  it('uses the provided threshold', () => {
    const el = {
      scrollHeight: 1000,
      scrollTop: 821,
      clientHeight: 100,
    } as HTMLElement;
    expect(isScrollAtBottom(el, 80)).toBe(true);
    expect(isScrollAtBottom(el, 79)).toBe(false);
  });

  it('treats an exact-gap value as not at bottom', () => {
    const el = { scrollHeight: 500, scrollTop: 300, clientHeight: 100 } as HTMLElement;
    expect(isScrollAtBottom(el, 100)).toBe(false);
  });
});

describe('countMessagesAfter', () => {
  const messages = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('counts the tail appended after the last seen message', () => {
    expect(countMessagesAfter(messages, 'a')).toBe(2);
    expect(countMessagesAfter(messages, 'c')).toBe(0);
  });

  it('counts everything when the seen message is unknown or missing', () => {
    expect(countMessagesAfter(messages, null)).toBe(3);
    expect(countMessagesAfter(messages, 'gone')).toBe(3);
  });

  it('returns zero for an empty list', () => {
    expect(countMessagesAfter([], 'a')).toBe(0);
  });
});
