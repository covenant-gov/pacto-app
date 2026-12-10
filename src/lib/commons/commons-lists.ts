import { get, writable } from 'svelte/store';
import {
  deleteCommonsBundle,
  fetchCommonsListsCached,
  followCommonsRegion,
  followCommonsTag,
  muteCommonsTag,
  syncCommonsLists,
  upsertCommonsBundle,
  type CommonsListsState,
} from '../api/commons-lists';

const EMPTY: CommonsListsState = {
  followedTags: [],
  followedBundles: [],
  mutedTags: [],
  bundles: [],
  followedRegions: [],
};

export const commonsLists = writable<CommonsListsState>(EMPTY);

export function resetCommonsLists(): void {
  commonsLists.set(EMPTY);
}

function apply(state: CommonsListsState): CommonsListsState {
  commonsLists.set(state);
  return state;
}

export async function hydrateCommonsLists(): Promise<void> {
  try {
    apply(await fetchCommonsListsCached());
  } catch {
    // Offline / no account yet.
  }
  try {
    apply(await syncCommonsLists());
  } catch {
    // Keep cached state.
  }
}

export async function setCommonsRegionFollowed(
  code: string,
  follow: boolean,
  until?: number | null
): Promise<void> {
  apply(await followCommonsRegion(code, follow, until));
}

export async function setCommonsTagFollowed(tag: string, follow: boolean): Promise<void> {
  apply(await followCommonsTag(tag, follow));
}

export async function setCommonsTagMuted(tag: string, mute: boolean): Promise<void> {
  apply(await muteCommonsTag(tag, mute));
}

export async function saveCommonsBundle(id: string, title: string, tags: string[]): Promise<void> {
  apply(await upsertCommonsBundle(id, title, tags));
}

export async function removeCommonsBundle(id: string): Promise<void> {
  apply(await deleteCommonsBundle(id));
}

export function isCommonsTagFollowed(tag: string): boolean {
  return get(commonsLists).followedTags.includes(tag);
}

export function isCommonsTagMuted(tag: string): boolean {
  return get(commonsLists).mutedTags.includes(tag);
}
