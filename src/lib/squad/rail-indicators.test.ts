import { describe, expect, it } from 'vitest';
import { SQUAD_WARGAME_CHANNEL_ID } from './hub-channel-names';
import { squadHasRailUnread, squadRailIsCurrent, squadShowsWargameTick } from './rail-indicators';

const baseTick = {
  squadId: 's1',
  activeSquadId: 's1',
  activeChannelId: 'g1',
  lastChannelBySquadId: {} as Record<string, string>,
};

describe('squadRailIsCurrent', () => {
  it('is current only on the squads hub for the open squad', () => {
    expect(
      squadRailIsCurrent({
        activeView: 'hub',
        activeTopNavTab: 'squads',
        activeSquadId: 's1',
        squadId: 's1',
      }),
    ).toBe(true);
    expect(
      squadRailIsCurrent({
        activeView: 'hub',
        activeTopNavTab: 'dms',
        activeSquadId: 's1',
        squadId: 's1',
      }),
    ).toBe(false);
    expect(
      squadRailIsCurrent({
        activeView: 'settings',
        activeTopNavTab: 'squads',
        activeSquadId: 's1',
        squadId: 's1',
      }),
    ).toBe(false);
  });
});

describe('squadShowsWargameTick', () => {
  it('ticks when the remembered or active channel is the wargame stack', () => {
    expect(squadShowsWargameTick(baseTick)).toBe(false);
    expect(
      squadShowsWargameTick({
        ...baseTick,
        activeChannelId: SQUAD_WARGAME_CHANNEL_ID,
      }),
    ).toBe(true);
    expect(
      squadShowsWargameTick({
        ...baseTick,
        activeSquadId: 'other',
        lastChannelBySquadId: { s1: SQUAD_WARGAME_CHANNEL_ID },
      }),
    ).toBe(true);
    expect(
      squadShowsWargameTick({
        ...baseTick,
        activeSquadId: 'other',
        activeChannelId: SQUAD_WARGAME_CHANNEL_ID,
      }),
    ).toBe(false);
  });
});

describe('squadHasRailUnread', () => {
  const empty = {
    squadId: 's1',
    channels: [{ groupId: 'g1' }],
    unreadByChat: {},
    unseenPolls: {},
    unseenEvents: {},
    unseenDocs: {},
  };

  it('is unread from a channel count or a hub alert', () => {
    expect(squadHasRailUnread(empty)).toBe(false);
    expect(squadHasRailUnread({ ...empty, unreadByChat: { g1: 2 } })).toBe(true);
    expect(squadHasRailUnread({ ...empty, unseenPolls: { s1: 1 } })).toBe(true);
    expect(squadHasRailUnread({ ...empty, unseenEvents: { s1: 1 } })).toBe(true);
    expect(squadHasRailUnread({ ...empty, unseenDocs: { s1: 1 } })).toBe(true);
    expect(squadHasRailUnread({ ...empty, unreadByChat: { other: 4 } })).toBe(false);
  });
});
