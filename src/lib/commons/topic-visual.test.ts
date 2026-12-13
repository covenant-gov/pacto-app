import { describe, expect, it } from 'vitest';
import { DEFAULT_TOPIC_ICON, TOPIC_GROUPS, topicIcon } from '../topics/topics';
import { TOPIC_TINTS, topicCoverSlug, topicVisual } from './topic-visual';

const SEED_SNAPSHOT: Record<
  string,
  { pattern: string; tint: string; mix: number; tile: number; fade: number }
> = {
  ai: { pattern: 'bayer', tint: 'warning', mix: 32, tile: 32, fade: 180 },
  anarchism: { pattern: 'hline', tint: 'success', mix: 32, tile: 24, fade: 225 },
  build: { pattern: 'checker', tint: 'success', mix: 44, tile: 16, fade: 45 },
  communism: { pattern: 'dots', tint: 'brand+warning', mix: 38, tile: 24, fade: 90 },
  crypto: { pattern: 'diag', tint: 'warning', mix: 26, tile: 16, fade: 270 },
  cooperatives: { pattern: 'vline', tint: 'text-secondary', mix: 38, tile: 32, fade: 315 },
  culture: { pattern: 'hline', tint: 'brand', mix: 26, tile: 32, fade: 315 },
  dao: { pattern: 'hline', tint: 'brand+success', mix: 44, tile: 24, fade: 315 },
  economics: { pattern: 'vline', tint: 'warning', mix: 32, tile: 32, fade: 45 },
  governance: { pattern: 'cross', tint: 'success', mix: 26, tile: 16, fade: 135 },
  identity: { pattern: 'checker', tint: 'brand+warning', mix: 38, tile: 24, fade: 315 },
  knowledge: { pattern: 'dots', tint: 'text-secondary', mix: 38, tile: 32, fade: 90 },
  libertarianism: { pattern: 'diag', tint: 'brand+warning', mix: 44, tile: 32, fade: 0 },
  local: { pattern: 'dots', tint: 'brand+success', mix: 32, tile: 16, fade: 45 },
  privacy: { pattern: 'cross', tint: 'brand+success', mix: 32, tile: 32, fade: 90 },
  socialist: { pattern: 'hline', tint: 'text-secondary', mix: 32, tile: 16, fade: 90 },
  spirituality: { pattern: 'diag', tint: 'text-secondary', mix: 44, tile: 32, fade: 225 },
  technology: { pattern: 'bayer', tint: 'brand+warning', mix: 32, tile: 16, fade: 0 },
  university: { pattern: 'diag', tint: 'brand', mix: 44, tile: 32, fade: 0 },
  unions: { pattern: 'vline', tint: 'brand', mix: 44, tile: 16, fade: 135 },
};

function tintKey(tint: string): string {
  if (tint === TOPIC_TINTS[0]) return 'brand';
  if (tint === TOPIC_TINTS[1]) return 'success';
  if (tint === TOPIC_TINTS[2]) return 'warning';
  if (tint === TOPIC_TINTS[3]) return 'text-secondary';
  if (tint === TOPIC_TINTS[4]) return 'brand+success';
  if (tint === TOPIC_TINTS[5]) return 'brand+warning';
  return tint;
}

describe('topicVisual', () => {
  it('matches the 20 seed topic snapshot', () => {
    const pairs = new Set<string>();
    for (const [slug, expected] of Object.entries(SEED_SNAPSHOT)) {
      const visual = topicVisual(slug);
      expect(
        {
          pattern: visual.pattern,
          tint: tintKey(visual.tint),
          mix: visual.mix,
          tile: visual.tile,
          fade: visual.fade,
        },
        slug
      ).toEqual(expected);
      expect(visual.icon).toBe(topicIcon(slug));
      pairs.add(`${visual.pattern}:${tintKey(visual.tint)}`);
    }
    expect(pairs.size).toBe(20);
  });

  it('is deterministic for the same slug', () => {
    expect(topicVisual('ai')).toEqual(topicVisual('ai'));
  });

  it('uses hash for custom and reserved slugs', () => {
    expect(topicVisual('tenantunion').icon).toBe(DEFAULT_TOPIC_ICON);
    expect(topicVisual('new').icon).toBe(DEFAULT_TOPIC_ICON);
    expect(topicVisual('npub1coverseedexample').icon).toBe(DEFAULT_TOPIC_ICON);
  });

  it('gives featured groups a non-hash icon', () => {
    for (const group of TOPIC_GROUPS) {
      expect(topicVisual(group.slug).icon).toBe(group.icon);
    }
  });
});

describe('topicCoverSlug', () => {
  it('uses the first non-reserved tag', () => {
    expect(topicCoverSlug(['new', 'tenantunion', 'dao'], 'fallback')).toBe('tenantunion');
  });

  it('falls back when every tag is reserved or empty', () => {
    expect(topicCoverSlug(['new'], 'npub1seed')).toBe('npub1seed');
    expect(topicCoverSlug([], 'npub1seed')).toBe('npub1seed');
  });
});
