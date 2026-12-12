import type { SquadVisibility } from '../../stores/squads';
import { normalizeSquadBroadcastTags } from '../commons/tags';
import { resolveRegion } from '../commons/regions';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';

/**
 * Catalog prefs for Commons broadcasting.
 * `visibility: 'public'` means Commons on (wire); the MLS squad stays private.
 * Create-with-Commons-on auto-broadcasts, so callers should pass 1–5 tags.
 * Enabling Commons later in settings may omit tags until the first broadcast.
 */
export function resolveSquadCommonsOnCreate(
  visibility: SquadVisibility,
  tags: string[],
  regionCode?: string | null
): { visibility: SquadVisibility; commonsTags?: string[]; regionCode?: string } {
  if (visibility !== 'public') {
    return { visibility: 'private' };
  }
  const commonsTags = normalizeSquadBroadcastTags(tags) ?? undefined;
  const region = regionCode ? resolveRegion(regionCode)?.code : undefined;
  return { visibility: 'public', commonsTags, regionCode: region };
}

/** Create flow with Commons on: 1–5 tags (auto `#new` broadcast). */
export function validateCommonsOnCreateTags(tags: string[]): string | null {
  if (!normalizeSquadBroadcastTags(tags)) {
    return get(t)('commons.errors.createTagsRequired');
  }
  return null;
}

/** @deprecated Use validateCommonsOnCreateTags */
export function validatePublicSquadTags(tags: string[]): string | null {
  return validateCommonsOnCreateTags(tags);
}
