export const TOPIC_ICON_NAMES = [
  'bot',
  'flame',
  'hammer',
  'star',
  'bitcoin',
  'handshake',
  'palette',
  'vote',
  'chart-line',
  'landmark',
  'fingerprint',
  'book-open',
  'key-round',
  'map-pin',
  'eye-off',
  'users',
  'sparkles',
  'cpu',
  'graduation-cap',
  'megaphone',
  'hash',
] as const;

export type TopicIconName = (typeof TOPIC_ICON_NAMES)[number];

export const DEFAULT_TOPIC_ICON: TopicIconName = 'hash';
