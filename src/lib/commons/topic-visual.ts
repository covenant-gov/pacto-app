import type { DitherPattern } from '../dither';
import { DITHER_PATTERNS } from '../dither';
import { DEFAULT_TOPIC_ICON, type TopicIconName } from '../topics/topics';
import { isReservedCommonsTag, normalizeCommonsTag } from './tags';

export const TOPIC_VISUAL_SALT = 'pacto-topic-v87859:';

export const TOPIC_TINTS = [
  'var(--brand)',
  'var(--success)',
  'var(--warning)',
  'var(--text-secondary)',
  'color-mix(in oklch, var(--brand) 55%, var(--success))',
  'color-mix(in oklch, var(--brand) 55%, var(--warning))',
] as const;

export type TopicTint = (typeof TOPIC_TINTS)[number];

export const TOPIC_MIXES = [26, 32, 38, 44] as const;
export const TOPIC_TILES = [16, 24, 32] as const;
export const TOPIC_FADES = [0, 45, 90, 135, 180, 225, 270, 315] as const;

export interface TopicVisual {
  pattern: DitherPattern;
  tint: TopicTint;
  mix: (typeof TOPIC_MIXES)[number];
  tile: (typeof TOPIC_TILES)[number];
  fade: (typeof TOPIC_FADES)[number];
  icon: TopicIconName;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

const utf8 = new TextEncoder();

function fnv1a32(input: string): number {
  let hash = FNV_OFFSET;
  const bytes = utf8.encode(input);
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i] as number;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return hash >>> 0;
}

function xorshift32(x: number): number {
  let v = x >>> 0;
  v ^= v << 13;
  v >>>= 0;
  v ^= v >>> 17;
  v >>>= 0;
  v ^= v << 5;
  return v >>> 0;
}

function pick<T>(items: readonly T[], index: number): T {
  return items[index % items.length] as T;
}

export function topicVisual(slug: string): TopicVisual {
  const h = fnv1a32(`${TOPIC_VISUAL_SALT}${slug}`);
  const a = xorshift32(h);
  const b = xorshift32(a);
  const c = xorshift32(b);
  const d = xorshift32(c);
  return {
    pattern: pick(DITHER_PATTERNS, h),
    tint: pick(TOPIC_TINTS, a),
    mix: pick(TOPIC_MIXES, b),
    tile: pick(TOPIC_TILES, c),
    fade: pick(TOPIC_FADES, d),
    icon: DEFAULT_TOPIC_ICON,
  };
}

export function topicCoverSlug(tags: readonly string[], fallback: string): string {
  for (const raw of tags) {
    if (isReservedCommonsTag(raw)) continue;
    const normalized = normalizeCommonsTag(raw);
    if (normalized) return normalized;
  }
  return fallback;
}

export function topicVisualStyle(visual: TopicVisual, opts?: { chip?: boolean }): string {
  const tile = opts?.chip ? `calc(${visual.tile}px * 0.5)` : `${visual.tile}px`;
  return [
    `--tint: ${visual.tint}`,
    `--dither-mix: ${visual.mix}`,
    `--dither-tile: ${tile}`,
    `--topic-fade: ${visual.fade}deg`,
  ].join('; ');
}
