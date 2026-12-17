import { isReservedCommonsTag } from './tags';

export interface CommonsTagPickerSuggestions {
  followed: string[];
  heating: string[];
}

export type CommonsTagPickerChoice =
  | { kind: 'custom'; slug: string }
  | { kind: 'tag'; slug: string };

/** Error only when the stripped query cannot be a tag and nothing matches. A bare `#` is an empty search. */
export function commonsTagPickerShowsInvalid(input: {
  query: string;
  normalized: string | null;
  reserved: boolean;
  matchCount: number;
}): boolean {
  const stripped = input.query.trim().replace(/^#+/, '');
  if (!stripped || input.matchCount > 0) return false;
  return input.normalized === null || input.reserved;
}

/** Custom slug, then Following, then Heating up. */
export function commonsTagPickerChoices(input: {
  customSlug: string | null;
  followed: readonly string[];
  heating: readonly string[];
}): CommonsTagPickerChoice[] {
  const choices: CommonsTagPickerChoice[] = [];
  if (input.customSlug) choices.push({ kind: 'custom', slug: input.customSlug });
  for (const slug of input.followed) choices.push({ kind: 'tag', slug });
  for (const slug of input.heating) choices.push({ kind: 'tag', slug });
  return choices;
}

/** Following (stored order) then Heating up. Muted, followed, and `#new` stay out of Heating up. */
export function buildCommonsTagPickerSuggestions(input: {
  followed: readonly string[];
  trending: readonly string[];
  muted: readonly string[];
  query: string;
}): CommonsTagPickerSuggestions {
  const q = input.query.trim().toLowerCase().replace(/^#+/, '');
  const muted = new Set(input.muted);
  const followedSet = new Set(input.followed.map((slug) => slug.toLowerCase()));
  const matches = (slug: string) => !q || slug.toLowerCase().includes(q);
  return {
    followed: input.followed.filter((slug) => !muted.has(slug) && matches(slug)),
    heating: input.trending.filter(
      (slug) =>
        !muted.has(slug) &&
        !followedSet.has(slug.toLowerCase()) &&
        !isReservedCommonsTag(slug) &&
        matches(slug)
    ),
  };
}
