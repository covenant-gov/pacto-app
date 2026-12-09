export type PaletteGroupId = 'recent' | 'jump' | 'actions' | 'inbox';

export type PaletteCommand =
  | { type: 'dm'; npub: string }
  | { type: 'squad'; squadId: string }
  | { type: 'channel'; squadId: string; groupId: string; name: string }
  | { type: 'profile' }
  | { type: 'wallet' }
  | { type: 'settings' }
  | { type: 'security' }
  | { type: 'appearance' }
  | { type: 'new-message' }
  | { type: 'new-squad' }
  | { type: 'requests' }
  | { type: 'pending' }
  | { type: 'catch-up' }
  | { type: 'catch-up-entry'; chatId: string };

export type PaletteItem = {
  id: string;
  group: PaletteGroupId;
  label: string;
  hint?: string;
  action: PaletteCommand;
};

export type PaletteSection = {
  id: PaletteGroupId;
  label: string;
  items: PaletteItem[];
};

export type PaletteLabels = {
  groups: Record<PaletteGroupId, string>;
  wallet: string;
  profile: string;
  security: string;
  settings: string;
  appearance: string;
  newMessage: string;
  newSquad: string;
  requests: string;
  pending: string;
  catchUp: string;
};

export type PaletteIndexInput = {
  query: string;
  labels: PaletteLabels;
  dms: readonly { npub: string; name: string }[];
  squads: readonly {
    id: string;
    name: string;
    channels: readonly { groupId: string; name: string; order: number }[];
  }[];
  recentDmNpubs: readonly string[];
  recentSquadId: string | null;
  recentChannelId: string | null;
  catchUp: readonly { id: string; label: string; chatId: string; hint?: string }[];
};

/** Inbox row subtitle from a loaded DM or squad channel. Unknown ids stay blank. */
export function catchUpPaletteHint(
  chatId: string,
  dms: readonly { npub: string; name: string }[],
  squads: readonly {
    id: string;
    name: string;
    channels: readonly { groupId: string; name: string }[];
  }[],
): string | undefined {
  const id = chatId.trim();
  if (!id) return undefined;
  const dm = dms.find((row) => row.npub === id);
  const dmName = dm?.name.trim();
  if (dmName) return dmName;
  for (const squad of squads) {
    if (squad.id === id) return squad.name.trim() || undefined;
    const channel = squad.channels.find((row) => row.groupId === id);
    if (!channel) continue;
    const squadName = squad.name.trim();
    const channelName = channel.name.trim();
    if (squadName && channelName) return `${squadName} · #${channelName}`;
    return channelName || squadName || undefined;
  }
  return undefined;
}

const PREFIX = 300;
const SUBSTRING = 200;
const SUBSEQUENCE = 100;
const RECENT_BOOST = 40;

function matchScore(query: string, haystack: string): number | null {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const hay = haystack.toLowerCase();
  if (hay.startsWith(q)) return PREFIX;
  if (hay.includes(q)) return SUBSTRING;
  let index = 0;
  for (const char of hay) {
    if (char === q[index]) index += 1;
    if (index === q.length) return SUBSEQUENCE;
  }
  return null;
}

function haystack(item: PaletteItem): string {
  return item.hint ? `${item.label} ${item.hint}` : item.label;
}

function recentIds(input: PaletteIndexInput): Set<string> {
  const ids = new Set<string>();
  for (const npub of input.recentDmNpubs) {
    if (npub) ids.add(`dm:${npub}`);
  }
  if (input.recentSquadId) ids.add(`squad:${input.recentSquadId}`);
  if (input.recentChannelId) {
    for (const squad of input.squads) {
      if (squad.channels.some((channel) => channel.groupId === input.recentChannelId)) {
        ids.add(`channel:${squad.id}:${input.recentChannelId}`);
      }
    }
  }
  return ids;
}

function catalog(input: PaletteIndexInput): PaletteItem[] {
  const items: PaletteItem[] = [];
  for (const dm of input.dms) {
    items.push({
      id: `dm:${dm.npub}`,
      group: 'jump',
      label: dm.name,
      hint: dm.npub,
      action: { type: 'dm', npub: dm.npub },
    });
  }
  for (const squad of input.squads) {
    items.push({
      id: `squad:${squad.id}`,
      group: 'jump',
      label: squad.name,
      action: { type: 'squad', squadId: squad.id },
    });
    const channels = [...squad.channels].sort((a, b) => a.order - b.order);
    for (const channel of channels) {
      items.push({
        id: `channel:${squad.id}:${channel.groupId}`,
        group: 'jump',
        label: channel.name,
        hint: squad.name,
        action: {
          type: 'channel',
          squadId: squad.id,
          groupId: channel.groupId,
          name: channel.name,
        },
      });
    }
  }
  items.push(
    { id: 'wallet', group: 'jump', label: input.labels.wallet, action: { type: 'wallet' } },
    { id: 'profile', group: 'jump', label: input.labels.profile, action: { type: 'profile' } },
    { id: 'security', group: 'jump', label: input.labels.security, action: { type: 'security' } },
    { id: 'settings', group: 'jump', label: input.labels.settings, action: { type: 'settings' } },
    { id: 'new-message', group: 'actions', label: input.labels.newMessage, action: { type: 'new-message' } },
    { id: 'new-squad', group: 'actions', label: input.labels.newSquad, action: { type: 'new-squad' } },
    { id: 'appearance', group: 'actions', label: input.labels.appearance, action: { type: 'appearance' } },
    { id: 'requests', group: 'inbox', label: input.labels.requests, action: { type: 'requests' } },
    { id: 'pending', group: 'inbox', label: input.labels.pending, action: { type: 'pending' } },
    { id: 'catch-up', group: 'inbox', label: input.labels.catchUp, action: { type: 'catch-up' } },
  );
  for (const entry of input.catchUp) {
    items.push({
      id: `catch-up-entry:${entry.id}`,
      group: 'inbox',
      label: entry.label,
      hint: entry.hint,
      action: { type: 'catch-up-entry', chatId: entry.chatId },
    });
  }
  return items;
}

function recentItems(input: PaletteIndexInput, byId: Map<string, PaletteItem>): PaletteItem[] {
  const items: PaletteItem[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (seen.has(id)) return;
    const item = byId.get(id);
    if (!item) return;
    seen.add(id);
    items.push({ ...item, id: `recent:${id}`, group: 'recent' });
  };
  for (const npub of input.recentDmNpubs) push(`dm:${npub}`);
  if (input.recentSquadId) push(`squad:${input.recentSquadId}`);
  if (input.recentChannelId) {
    for (const squad of input.squads) {
      if (squad.channels.some((channel) => channel.groupId === input.recentChannelId)) {
        push(`channel:${squad.id}:${input.recentChannelId}`);
      }
    }
  }
  return items;
}

/** Local palette rows. Empty groups are omitted. Recent only when the query is empty. */
export function buildPaletteSections(input: PaletteIndexInput): PaletteSection[] {
  const query = input.query.trim();
  const all = catalog(input);
  const byId = new Map(all.map((item) => [item.id, item]));
  const recent = recentIds(input);
  const grouped = new Map<PaletteGroupId, { item: PaletteItem; score: number; index: number }[]>();

  if (!query) {
    const pinned = recentItems(input, byId);
    if (pinned.length > 0) {
      grouped.set(
        'recent',
        pinned.map((item, index) => ({ item, score: 1, index })),
      );
    }
  }

  all.forEach((item, index) => {
    const score = matchScore(query, haystack(item));
    if (score == null) return;
    const boosted = query && recent.has(item.id) ? score + RECENT_BOOST : score;
    const list = grouped.get(item.group) ?? [];
    list.push({ item, score: boosted, index });
    grouped.set(item.group, list);
  });

  if (query) {
    for (const [group, list] of grouped) {
      list.sort((a, b) => b.score - a.score || a.index - b.index);
      grouped.set(group, list);
    }
  }

  const order: PaletteGroupId[] = ['recent', 'jump', 'actions', 'inbox'];
  return order
    .filter((id) => (grouped.get(id)?.length ?? 0) > 0)
    .map((id) => ({
      id,
      label: input.labels.groups[id],
      items: (grouped.get(id) ?? []).map((row) => row.item),
    }));
}
