import { describe, expect, it } from 'vitest';
import { isReservedCommonsTag, normalizeCommonsTag } from '../commons/tags';
import featuredFile from '../commons/featured-topics.json';
import enTags from '../i18n/locales/en/tags.json';
import {
  DEFAULT_TOPIC_ICON,
  FEATURED_TOPIC_ROWS,
  HIDDEN_TOPIC_SLUGS,
  LEAF_TOPICS,
  TOPIC_GROUPS,
  TOPIC_GROUP_CHILD_MAX,
  TOPIC_GROUP_CHILD_MIN,
  featuredDisplayName,
  filterVisibleTopicGroups,
  getLocalizedSuggestionTopics,
  getLocalizedTopicGroups,
  getTopic,
  getTopicGroup,
  resolveTopicSlug,
  topicGroupFilterSlugs,
  topicIcon,
  topicLabel,
  type TopicTranslator,
} from './topics';

const testT: TopicTranslator = (key) => (enTags as Record<string, string>)[key] ?? key;

describe('TOPIC_GROUPS', () => {
  it('has 20 featured groups with 4–6 unique children', () => {
    expect(TOPIC_GROUPS).toHaveLength(20);
    const seen = new Set<string>();
    for (const group of TOPIC_GROUPS) {
      expect(group.children.length, group.slug).toBeGreaterThanOrEqual(TOPIC_GROUP_CHILD_MIN);
      expect(group.children.length, group.slug).toBeLessThanOrEqual(TOPIC_GROUP_CHILD_MAX);
      for (const slug of group.children) {
        expect(seen.has(slug), `duplicate tag: ${slug}`).toBe(false);
        seen.add(slug);
      }
    }
    expect(seen.size).toBe(LEAF_TOPICS.length);
    expect(LEAF_TOPICS).toHaveLength(102);
  });

  it('sorts leaf tags A–Z by title within each group', () => {
    const tree = getLocalizedTopicGroups(testT);
    for (const group of tree) {
      const titles = group.children.map((c) => c.title);
      const sorted = [...titles].sort((a, b) =>
        a.localeCompare(b, undefined, { sensitivity: 'base' })
      );
      expect(titles, group.slug).toEqual(sorted);
    }
  });

  it('includes featured-only slugs in picker suggestions', () => {
    const slugs = getLocalizedSuggestionTopics(testT).map((s) => s.slug);
    expect(slugs).toContain('anarchism');
    expect(slugs).toContain('black_block');
  });

  it('gives each featured group a distinct icon', () => {
    const icons = TOPIC_GROUPS.map((g) => g.icon);
    expect(new Set(icons).size).toBe(TOPIC_GROUPS.length);
    expect(icons).not.toContain(DEFAULT_TOPIC_ICON);
  });
});

describe('topic lookup', () => {
  it('returns featured topic for a group slug', () => {
    const topic = getTopic('ai');
    expect(topic?.icon).toBe('bot');
    expect(featuredDisplayName('ai', 'en')).toBe('AI');
    expect(featuredDisplayName('ai', 'es')).toBe('Inteligencia artificial');
  });

  it('returns hash icon for a non-featured leaf', () => {
    expect(getTopic('black_block')?.icon).toBe(DEFAULT_TOPIC_ICON);
    expect(topicIcon('black_block')).toBe(DEFAULT_TOPIC_ICON);
  });

  it('returns hash for unknown slugs', () => {
    expect(getTopic('tenantunion')).toBeNull();
    expect(topicIcon('tenantunion')).toBe(DEFAULT_TOPIC_ICON);
    expect(topicLabel('tenantunion', testT)).toBe('tenantunion');
  });

  it('resolves aliases when present', () => {
    expect(resolveTopicSlug('AI')).toBe('ai');
    expect(resolveTopicSlug('#Black_Block')).toBe('black_block');
  });
});

describe('filterVisibleTopicGroups', () => {
  it('drops groups whose slug is hidden', () => {
    const [first, second] = TOPIC_GROUPS;
    const visible = filterVisibleTopicGroups(TOPIC_GROUPS, new Set([first.slug]));
    expect(visible.some((g) => g.slug === first.slug)).toBe(false);
    expect(visible.some((g) => g.slug === second.slug)).toBe(true);
  });

  it('returns the same list when nothing is hidden', () => {
    expect(filterVisibleTopicGroups(TOPIC_GROUPS, new Set())).toEqual(TOPIC_GROUPS);
  });
});

describe('featured-topics.json', () => {
  it('loads locally with en/es names and valid slugs', () => {
    expect(featuredFile.featured).toHaveLength(20);
    expect(FEATURED_TOPIC_ROWS).toHaveLength(20);
    expect(Array.isArray(featuredFile.hidden)).toBe(true);
    expect(HIDDEN_TOPIC_SLUGS.size).toBe(featuredFile.hidden.length);
    for (const row of FEATURED_TOPIC_ROWS) {
      expect(normalizeCommonsTag(row.slug), row.slug).toBe(row.slug);
      expect(row.names.en.length).toBeGreaterThan(0);
      expect(row.names.es.length).toBeGreaterThan(0);
      expect(row.group).toBe(row.slug);
    }
  });
});

describe('legacy slugs', () => {
  it('keeps every leaf, group slug, and reserved new as valid tags', () => {
    for (const leaf of LEAF_TOPICS) {
      expect(normalizeCommonsTag(leaf.slug), leaf.slug).toBe(leaf.slug);
      expect(getTopic(leaf.slug), leaf.slug).not.toBeNull();
    }
    for (const group of TOPIC_GROUPS) {
      expect(normalizeCommonsTag(group.slug), group.slug).toBe(group.slug);
      expect(getTopicGroup(group.slug), group.slug).not.toBeNull();
    }
    expect(normalizeCommonsTag('new')).toBe('new');
    expect(isReservedCommonsTag('new')).toBe(true);
  });

  it('includes the group slug in category OR filters', () => {
    const anarchism = getTopicGroup('anarchism');
    expect(anarchism).not.toBeNull();
    const slugs = topicGroupFilterSlugs(anarchism!);
    expect(slugs).toContain('anarchism');
    expect(slugs).toContain('black_block');
  });
});
