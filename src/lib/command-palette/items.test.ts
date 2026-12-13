import { describe, expect, it } from 'vitest';
import {
  buildPaletteSections,
  catchUpPaletteHint,
  type PaletteIndexInput,
  type PaletteLabels,
} from './items';

const labels: PaletteLabels = {
  groups: { recent: 'Recent', jump: 'Jump to', actions: 'Actions', inbox: 'Inbox' },
  wallet: 'Wallet',
  profile: 'Profile',
  security: 'Security & Backup',
  settings: 'Settings',
  appearance: 'Appearance',
  newMessage: 'New message',
  newSquad: 'Organize Squad',
  requests: 'Requests',
  pending: 'Pending',
  catchUp: 'Catch up',
};

function input(overrides: Partial<PaletteIndexInput> = {}): PaletteIndexInput {
  return {
    query: '',
    labels,
    dms: [],
    squads: [],
    recentDmNpubs: [],
    recentSquadId: null,
    recentChannelId: null,
    catchUp: [],
    ...overrides,
  };
}

function labelsIn(group: string, sections = buildPaletteSections(input())): string[] {
  return sections.find((section) => section.id === group)?.items.map((item) => item.label) ?? [];
}

describe('buildPaletteSections', () => {
  it('ranks prefix ahead of substring ahead of subsequence', () => {
    const sections = buildPaletteSections(
      input({
        query: 'set',
        squads: [
          { id: 'preset', name: 'preset', channels: [] },
          { id: 'sheet', name: 'sheet', channels: [] },
        ],
      }),
    );
    expect(labelsIn('jump', sections)).toEqual(['Settings', 'preset', 'sheet', 'Security & Backup']);
  });

  it('boosts a recent id within the same match class', () => {
    const sections = buildPaletteSections(
      input({
        query: 'set',
        recentSquadId: 'preset',
        squads: [
          { id: 'resetting', name: 'resetting', channels: [] },
          { id: 'preset', name: 'preset', channels: [] },
        ],
      }),
    );
    expect(labelsIn('jump', sections)).toEqual([
      'Settings',
      'preset',
      'resetting',
      'Security & Backup',
    ]);
  });

  it('shows recent only for an empty query and drops empty groups', () => {
    const empty = buildPaletteSections(input());
    expect(empty.map((section) => section.id)).toEqual(['jump', 'actions', 'inbox']);
    expect(labelsIn('inbox', empty)).toEqual(['Requests', 'Pending', 'Catch up']);

    const withRecent = buildPaletteSections(
      input({
        recentSquadId: 's1',
        squads: [{ id: 's1', name: 'Alpha', channels: [{ groupId: 'g1', name: 'general', order: 0 }] }],
      }),
    );
    expect(withRecent[0]?.id).toBe('recent');
    expect(withRecent[0]?.items.map((item) => item.label)).toEqual(['Alpha']);
    expect(labelsIn('jump', withRecent)).toContain('Alpha');
    expect(labelsIn('jump', withRecent)).toContain('general');

    const searched = buildPaletteSections(input({ query: 'zzzz' }));
    expect(searched).toEqual([]);
  });

  it('keeps catch-up rows when entries are loaded and the destination when they are not', () => {
    const loaded = buildPaletteSections(
      input({ catchUp: [{ id: 'row-1', label: 'Mention', chatId: 'npub1' }] }),
    );
    expect(labelsIn('inbox', loaded)).toEqual(['Requests', 'Pending', 'Catch up', 'Mention']);
    const mention = loaded
      .find((section) => section.id === 'inbox')
      ?.items.find((item) => item.label === 'Mention');
    expect(mention?.hint).toBeUndefined();
  });
});

describe('catchUpPaletteHint', () => {
  const squads = [
    { id: 's1', name: 'Alpha', channels: [{ groupId: 'g1', name: 'general' }] },
  ];

  it('uses a peer name, a squad channel, or nothing', () => {
    expect(catchUpPaletteHint('npub1', [{ npub: 'npub1', name: 'Ada' }], squads)).toBe('Ada');
    expect(catchUpPaletteHint('s1', [], squads)).toBe('Alpha');
    expect(catchUpPaletteHint('g1', [], squads)).toBe('Alpha · #general');
    expect(catchUpPaletteHint('missing', [{ npub: 'npub1', name: 'Ada' }], squads)).toBeUndefined();
  });
});
