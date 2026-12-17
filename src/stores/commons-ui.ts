import { get, writable } from 'svelte/store';
import { fetchActiveUserCommonsBroadcast } from '../lib/commons/user-broadcast';

const COMMONS_AREAS = ['explorer', 'broadcasts', 'events', 'map'] as const;

export type CommonsArea = (typeof COMMONS_AREAS)[number];

/** Known areas stay; a stale `newcomers` request (or anything else) opens the explorer. */
export function resolveCommonsArea(area: string): CommonsArea {
  return (COMMONS_AREAS as readonly string[]).includes(area) ? (area as CommonsArea) : 'explorer';
}

export type CommonsAreaFilterRequest = {
  tags?: string[];
  regionCode?: string | null;
  tagMatch?: 'and' | 'or';
  subjectFilter?: 'both' | 'squads' | 'users';
  audienceFilter?: 'any' | 'new_user' | 'active_user';
};

/** Explorer / Broadcasts / Events / Map. */
export const commonsArea = writable<CommonsArea>('explorer');

/** Apply filters when entering Broadcasts (bundle, topic chip, recruiting). */
export const commonsAreaFilterRequest = writable<CommonsAreaFilterRequest | null>(null);

/** @deprecated Prefer commonsAreaFilterRequest; kept for one-call migration. */
export const commonsBundleFilterRequest = writable<{ tags: string[] } | null>(null);

/** Personal broadcast modal open (sidebar + or in-view Start Broadcast). */
export const commonsBroadcastModalOpen = writable(false);

/** Bumped when the modal closes so Commons can refresh personal state / feed. */
export const commonsBroadcastModalClosedNonce = writable(0);

/** True while the signed-in user has a non-expired Commons user broadcast. */
export const commonsUserHasActiveBroadcast = writable(false);

/** One-shot: empty-map CTA asks the composer to open a live broadcast in edit. */
export const commonsBroadcastModalEditRequest = writable(false);

/** One-shot: Explorer placeholder asks the composer to focus the tag field. */
export const commonsBroadcastModalFocusTagsRequest = writable(false);

export function resetCommonsArea(): void {
  commonsArea.set('explorer');
  commonsAreaFilterRequest.set(null);
  commonsBundleFilterRequest.set(null);
}

export async function syncCommonsUserActiveBroadcast(npub: string | undefined): Promise<void> {
  if (!npub) {
    commonsUserHasActiveBroadcast.set(false);
    return;
  }
  const active = await fetchActiveUserCommonsBroadcast(npub);
  commonsUserHasActiveBroadcast.set(!!active);
}

export function openCommonsBroadcastModal(options?: { edit?: boolean }): void {
  commonsBroadcastModalEditRequest.set(options?.edit === true);
  commonsBroadcastModalOpen.set(true);
}

/** Opens the personal composer and focuses the tag field after it loads. */
export function openCommonsBroadcastModalForTags(): void {
  commonsBroadcastModalFocusTagsRequest.set(true);
  openCommonsBroadcastModal();
}

/** Returns the edit request and clears it. */
export function takeCommonsBroadcastModalEditRequest(): boolean {
  const edit = get(commonsBroadcastModalEditRequest);
  commonsBroadcastModalEditRequest.set(false);
  return edit;
}

/** Returns the tag-focus request and clears it. */
export function takeCommonsBroadcastModalFocusTagsRequest(): boolean {
  const focus = get(commonsBroadcastModalFocusTagsRequest);
  commonsBroadcastModalFocusTagsRequest.set(false);
  return focus;
}

export function closeCommonsBroadcastModal(): void {
  if (!get(commonsBroadcastModalOpen)) return;
  commonsBroadcastModalOpen.set(false);
  commonsBroadcastModalEditRequest.set(false);
  commonsBroadcastModalFocusTagsRequest.set(false);
  commonsBroadcastModalClosedNonce.update((n) => n + 1);
}
