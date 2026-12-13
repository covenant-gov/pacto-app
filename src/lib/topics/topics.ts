import { get } from 'svelte/store';
import { locale } from 'svelte-i18n';
import featuredFile from '../commons/featured-topics.json';
import { normalizeCommonsTag } from '../commons/tags';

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

export const TOPIC_GROUP_CHILD_MIN = 4;
export const TOPIC_GROUP_CHILD_MAX = 6;

export interface FeaturedTopicRow {
  slug: string;
  names: { en: string; es: string };
  icon: TopicIconName;
  group: string;
}

export interface FeaturedTopicsFile {
  featured: FeaturedTopicRow[];
  hidden: string[];
}

export const FEATURED_TOPICS_FILE = featuredFile as FeaturedTopicsFile;
export const FEATURED_TOPIC_ROWS: FeaturedTopicRow[] = FEATURED_TOPICS_FILE.featured;
export const HIDDEN_TOPIC_SLUGS: ReadonlySet<string> = new Set(
  FEATURED_TOPICS_FILE.hidden.map((slug) => slug.toLowerCase())
);

const FEATURED_BY_SLUG = new Map(FEATURED_TOPIC_ROWS.map((row) => [row.slug, row]));

export interface Topic {
  slug: string;
  labelKey?: string;
  icon: TopicIconName;
  aliases?: string[];
}

export interface TopicGroup extends Topic {
  children: string[];
}

export interface LocalizedLeaf {
  slug: string;
  title: string;
}

export interface LocalizedTopicGroup {
  slug: string;
  title: string;
  description: string;
  icon: TopicIconName;
  children: LocalizedLeaf[];
}

export type TopicTranslator = (key: string) => string;
export type TopicLocale = 'en' | 'es';

function group(slug: string, children: string[]): TopicGroup {
  const featured = FEATURED_BY_SLUG.get(slug);
  return {
    slug,
    icon: featured?.icon ?? DEFAULT_TOPIC_ICON,
    children,
  };
}

export const TOPIC_GROUPS: TopicGroup[] = [
  group('ai', ['agents', 'ai', 'llm', 'ml', 'robotics']),
  group('anarchism', ['anarchist', 'autonomous', 'black_block', 'mutual_aid', 'syndicalist']),
  group('build', ['builders', 'design', 'dev', 'open_source']),
  group('communism', ['communist', 'leninist', 'maoist', 'marxist']),
  group('crypto', ['crypto', 'defi', 'dex', 'lending', 'stablecoin', 'web3']),
  group('cooperatives', ['bread', 'co_op', 'credit_union', 'housing_coop', 'member_owned', 'worker_coop']),
  group('culture', ['art', 'film', 'literature', 'music', 'theater', 'writing']),
  group('dao', ['dao', 'moloch', 'multisig', 'onchain', 'token_gov']),
  group('economics', ['economics', 'free_market', 'labor', 'planned_economy', 'trade']),
  group('governance', ['coordination', 'decentralization', 'democracy', 'federalism', 'governance']),
  group('identity', ['bipoc', 'lgbtqia_plus', 'trans', 'women']),
  group('knowledge', ['academia', 'education', 'learning', 'research', 'science']),
  group('libertarianism', ['capitalist', 'libertarian', 'moderate', 'right']),
  group('local', ['community', 'events', 'irl', 'local']),
  group('privacy', ['anonymity', 'cypherpunk', 'encryption', 'opsec', 'privacy', 'surveillance']),
  group('socialist', ['left', 'public_ownership', 'reformist', 'socdem', 'socialist']),
  group('spirituality', ['faith', 'monotheism', 'mysticism', 'pantheism', 'polytheism', 'spiritual']),
  group('technology', ['hardware', 'infra', 'networking', 'software', 'systems', 'tech']),
  group('university', ['campus', 'faculty', 'graduate', 'students', 'undergrad', 'university']),
  group('unions', ['collective_bargaining', 'labor_union', 'strike', 'trade_union', 'union']),
];

export const LEAF_TOPICS: Topic[] = (() => {
  const seen = new Set<string>();
  const out: Topic[] = [];
  for (const g of TOPIC_GROUPS) {
    for (const slug of g.children) {
      if (seen.has(slug)) continue;
      seen.add(slug);
      out.push({
        slug,
        labelKey: `tags.tag.${slug}.title`,
        icon: DEFAULT_TOPIC_ICON,
      });
    }
  }
  return out;
})();

const GROUPS_BY_SLUG = new Map<string, TopicGroup>(TOPIC_GROUPS.map((g) => [g.slug, g]));
const LEAVES_BY_SLUG = new Map<string, Topic>(LEAF_TOPICS.map((t) => [t.slug, t]));

const ALIAS_TO_SLUG = new Map<string, string>();
for (const topic of [...TOPIC_GROUPS, ...LEAF_TOPICS]) {
  for (const alias of topic.aliases ?? []) {
    ALIAS_TO_SLUG.set(alias, topic.slug);
  }
}

export function isHiddenTopicSlug(slug: string): boolean {
  return HIDDEN_TOPIC_SLUGS.has(slug.toLowerCase());
}

export function resolveTopicLocale(t?: TopicTranslator): TopicLocale {
  if (t && t('tags.tag.ai.title') === 'IA') return 'es';
  try {
    const loc = String(get(locale) ?? 'en');
    return loc.startsWith('es') ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

export function featuredDisplayName(slug: string, loc: TopicLocale = 'en'): string | null {
  const row = FEATURED_BY_SLUG.get(slug);
  if (!row) return null;
  return row.names[loc] || row.names.en;
}

export function resolveTopicSlug(raw: string): string | null {
  const normalized = normalizeCommonsTag(raw);
  if (!normalized) return null;
  return ALIAS_TO_SLUG.get(normalized) ?? normalized;
}

export function getTopicGroup(slug: string): TopicGroup | null {
  const resolved = resolveTopicSlug(slug);
  if (!resolved) return null;
  return GROUPS_BY_SLUG.get(resolved) ?? null;
}

/** Group slug plus children so a featured hashtag matches its own tile. */
export function topicGroupFilterSlugs(group: TopicGroup): string[] {
  const slugs = new Set<string>([group.slug, ...group.children]);
  return [...slugs];
}

export function filterVisibleTopicGroups(
  groups: TopicGroup[],
  hiddenGroupIds: ReadonlySet<string>
): TopicGroup[] {
  return hiddenGroupIds.size === 0 ? groups : groups.filter((g) => !hiddenGroupIds.has(g.slug));
}

export function getTopic(slug: string): Topic | null {
  const resolved = resolveTopicSlug(slug);
  if (!resolved) return null;
  return GROUPS_BY_SLUG.get(resolved) ?? LEAVES_BY_SLUG.get(resolved) ?? null;
}

export function topicIcon(slug: string): TopicIconName {
  const resolved = resolveTopicSlug(slug);
  if (!resolved) return DEFAULT_TOPIC_ICON;
  return GROUPS_BY_SLUG.get(resolved)?.icon ?? DEFAULT_TOPIC_ICON;
}

export function topicLabel(slug: string, t: TopicTranslator): string {
  const resolved = resolveTopicSlug(slug) ?? slug;
  const featured = featuredDisplayName(resolved, resolveTopicLocale(t));
  if (featured) return featured;
  const topic = LEAVES_BY_SLUG.get(resolved);
  return topic?.labelKey ? t(topic.labelKey) : slug;
}

export function topicGroupLiveCount(
  group: TopicGroup,
  countsByTag: Record<string, number>
): number {
  return topicGroupFilterSlugs(group).reduce((sum, slug) => sum + (countsByTag[slug] ?? 0), 0);
}

export function localizeTopicGroup(t: TopicTranslator, group: TopicGroup): LocalizedTopicGroup {
  const loc = resolveTopicLocale(t);
  return {
    slug: group.slug,
    title: featuredDisplayName(group.slug, loc) ?? group.slug,
    description: '',
    icon: group.icon,
    children: group.children.map((slug) => ({
      slug,
      title: t(LEAVES_BY_SLUG.get(slug)?.labelKey ?? `tags.tag.${slug}.title`),
    })),
  };
}

export function getLocalizedTopicGroups(t: TopicTranslator): LocalizedTopicGroup[] {
  return TOPIC_GROUPS.map((group) => localizeTopicGroup(t, group));
}

export function getLocalizedTopicGroup(t: TopicTranslator, slug: string): LocalizedTopicGroup | null {
  const group = getTopicGroup(slug);
  return group ? localizeTopicGroup(t, group) : null;
}

/** Flattened leaf suggestions (catalog titles). Featured slugs keep leaf labels here. */
export function getLocalizedLeafTopics(t: TopicTranslator): LocalizedLeaf[] {
  return LEAF_TOPICS.map((leaf) => ({ slug: leaf.slug, title: t(leaf.labelKey ?? leaf.slug) }));
}

/** Leaf tags plus featured-only group slugs for picker suggestions. */
export function getLocalizedSuggestionTopics(t: TopicTranslator): LocalizedLeaf[] {
  const loc = resolveTopicLocale(t);
  const bySlug = new Map<string, LocalizedLeaf>();
  for (const leaf of LEAF_TOPICS) {
    bySlug.set(leaf.slug, { slug: leaf.slug, title: t(leaf.labelKey ?? leaf.slug) });
  }
  for (const row of FEATURED_TOPIC_ROWS) {
    if (isHiddenTopicSlug(row.slug)) continue;
    if (!bySlug.has(row.slug)) {
      bySlug.set(row.slug, { slug: row.slug, title: featuredDisplayName(row.slug, loc) ?? row.slug });
    }
  }
  return [...bySlug.values()];
}
