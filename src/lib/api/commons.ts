import { invoke } from './index';
import type { CommonsBroadcastDto, CommonsPublishBroadcastInput } from '../commons/types';

export async function publishCommonsBroadcast(
  input: CommonsPublishBroadcastInput
): Promise<CommonsBroadcastDto> {
  return invoke<CommonsBroadcastDto>('commons_publish_broadcast', { input });
}

export async function updateCommonsBroadcast(
  input: CommonsPublishBroadcastInput
): Promise<CommonsBroadcastDto> {
  return invoke<CommonsBroadcastDto>('commons_update_broadcast', { input });
}

export async function fetchCommonsBroadcasts(limit?: number): Promise<CommonsBroadcastDto[]> {
  return invoke<CommonsBroadcastDto[]>('commons_fetch_broadcasts', { limit: limit ?? null });
}

export async function fetchCommonsBroadcastsByTags(
  tags: string[],
  limit?: number
): Promise<CommonsBroadcastDto[]> {
  return invoke<CommonsBroadcastDto[]>('commons_fetch_broadcasts_by_tags', {
    tags,
    limit: limit ?? null,
  });
}

export async function fetchCommonsBroadcastsByRegion(
  regionCode: string,
  limit?: number
): Promise<CommonsBroadcastDto[]> {
  return invoke<CommonsBroadcastDto[]>('commons_fetch_broadcasts_by_region', {
    regionCode,
    limit: limit ?? null,
  });
}

export async function fetchCommonsTrendingTags(): Promise<string[]> {
  return invoke<string[]>('commons_trending_tags');
}

/** Local SQLite cache only — no relay sync; works before Nostr unlock. */
export async function fetchCommonsBroadcastsCached(limit?: number): Promise<CommonsBroadcastDto[]> {
  return invoke<CommonsBroadcastDto[]>('commons_list_cached_broadcasts', { limit: limit ?? null });
}

export async function getLocalActiveCommonsBroadcast(
  subject: 'user' | 'squad',
  subjectId: string,
  slot?: string
): Promise<CommonsBroadcastDto | null> {
  return invoke<CommonsBroadcastDto | null>('commons_get_local_active', {
    subject,
    subjectId,
    slot: slot ?? null,
  });
}

export async function cancelCommonsBroadcast(
  subject: 'user' | 'squad',
  subjectId: string,
  slot?: string
): Promise<void> {
  await invoke('commons_cancel_broadcast', { subject, subjectId, slot: slot ?? null });
}
