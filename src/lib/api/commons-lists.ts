import { invoke } from './index';

export interface CommonsBundleDto {
  id: string;
  title: string;
  tags: string[];
}

export interface FollowedRegionDto {
  code: string;
  until?: number;
}

export interface CommonsListsState {
  followedTags: string[];
  followedBundles: string[];
  mutedTags: string[];
  bundles: CommonsBundleDto[];
  followedRegions: FollowedRegionDto[];
}

export async function fetchCommonsListsCached(): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_lists_cached');
}

export async function syncCommonsLists(): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_lists_sync');
}

export async function followCommonsTag(tag: string, follow: boolean): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_follow_tag', { tag, follow });
}

export async function muteCommonsTag(tag: string, mute: boolean): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_mute_tag', { tag, mute });
}

export async function upsertCommonsBundle(
  id: string,
  title: string,
  tags: string[]
): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_bundle_upsert', { id, title, tags });
}

export async function deleteCommonsBundle(id: string): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_bundle_delete', { id });
}

export async function followCommonsBundle(
  coord: string,
  follow: boolean
): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_follow_bundle', { coord, follow });
}

export async function followCommonsRegion(
  code: string,
  follow: boolean,
  until?: number | null
): Promise<CommonsListsState> {
  return invoke<CommonsListsState>('commons_follow_region', { code, follow, until: until ?? null });
}
