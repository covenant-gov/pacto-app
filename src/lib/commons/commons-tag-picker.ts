import { isReservedCommonsTag } from './tags';

export interface CommonsTagPickerSuggestions {
  followed: string[];
  heating: string[];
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
