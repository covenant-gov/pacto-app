import { SQUAD_WARGAME_CHANNEL_ID } from './hub-channel-names';

export function squadRailIsCurrent(input: {
  activeView: string;
  activeTopNavTab: string;
  activeSquadId: string | null;
  squadId: string;
}): boolean {
  return (
    input.activeView === 'hub' &&
    input.activeTopNavTab === 'squads' &&
    input.activeSquadId === input.squadId
  );
}

/** Amber tick when this squad's open or remembered channel is the wargame stack. */
export function squadShowsWargameTick(input: {
  squadId: string;
  activeSquadId: string | null;
  activeChannelId: string | null;
  lastChannelBySquadId: Record<string, string>;
}): boolean {
  if (input.lastChannelBySquadId[input.squadId] === SQUAD_WARGAME_CHANNEL_ID) return true;
  return (
    input.activeSquadId === input.squadId && input.activeChannelId === SQUAD_WARGAME_CHANNEL_ID
  );
}

/** Unread dot: any channel group, or poll / event / doc unseen counts for the squad. */
export function squadHasRailUnread(input: {
  squadId: string;
  channels: readonly { groupId: string }[];
  unreadByChat: Record<string, number>;
  unseenPolls: Record<string, number>;
  unseenEvents: Record<string, number>;
  unseenDocs: Record<string, number>;
}): boolean {
  if ((input.unseenPolls[input.squadId] ?? 0) > 0) return true;
  if ((input.unseenEvents[input.squadId] ?? 0) > 0) return true;
  if ((input.unseenDocs[input.squadId] ?? 0) > 0) return true;
  return input.channels.some((channel) => (input.unreadByChat[channel.groupId] ?? 0) > 0);
}
