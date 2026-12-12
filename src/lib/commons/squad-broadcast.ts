import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import {
  cancelCommonsBroadcast,
  getLocalActiveCommonsBroadcast,
  publishCommonsBroadcast,
  updateCommonsBroadcast,
} from '../api/commons';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import type { CommonsBroadcastDurationHours, CommonsBroadcastLocalState } from './types';
import {
  clearCommonsBroadcastLocalState,
  getActiveCommonsBroadcastLocalState,
  localStateFromDto,
  recordCommonsBroadcastLocalState,
} from './local-broadcast-state';
import {
  isPublicSquadForCommonsBroadcast,
  type PublicSquadBroadcastTarget,
} from './squad-create-broadcast';
import { normalizeSquadBroadcastTags } from './tags';
import { resolveRegion } from './regions';
import { COMMONS_SQUAD_MANAGED_SLOTS } from './commons-live-square';
import { getJoinInboxState } from '../squad/join-inbox';

const tFn = get(t);

async function requireJoinInboxHolder(squadId: string): Promise<string | null> {
  const state = await getJoinInboxState(squadId);
  if (!state) return tFn('commons.errors.joinInboxNotInitialized');
  if (!state.iAmHolder || !state.hasLocalSecret) {
    return tFn('commons.errors.joinInboxHolderRequired');
  }
  return null;
}

export async function fetchActiveSquadCommonsBroadcast(
  squadId: string,
  slot = 'general'
): Promise<CommonsBroadcastLocalState | null> {
  const local = getActiveCommonsBroadcastLocalState('squad', squadId, undefined, slot);
  if (local) return local;
  try {
    const dto = await getLocalActiveCommonsBroadcast('squad', squadId, slot);
    if (!dto) return null;
    recordCommonsBroadcastLocalState(dto);
    return localStateFromDto(dto);
  } catch (e) {
    console.warn('[commons] fetchActiveSquadCommonsBroadcast failed', e);
    return null;
  }
}

/** Active general + recruiting slots for a squad (Join inbox local cache / SQLite). */
export async function listActiveSquadCommonsBroadcasts(
  squadId: string
): Promise<CommonsBroadcastLocalState[]> {
  const out: CommonsBroadcastLocalState[] = [];
  for (const slot of COMMONS_SQUAD_MANAGED_SLOTS) {
    const active = await fetchActiveSquadCommonsBroadcast(squadId, slot);
    if (active) out.push(active);
  }
  return out;
}

export function formatBroadcastCooldownRemaining(
  expiresAtSecs: number,
  nowSecs = Math.floor(Date.now() / 1000)
): string {
  const remaining = expiresAtSecs - nowSecs;
  if (remaining <= 0) return '';
  const hours = Math.floor(remaining / 3600);
  const minutes = Math.floor((remaining % 3600) / 60);
  if (hours > 0) {
    return get(t)('commons.duration.hoursMinutes', { values: { hours, minutes } });
  }
  if (minutes > 0) {
    return get(t)('commons.duration.minutesOnly', { values: { minutes } });
  }
  return get(t)('commons.duration.underOneMinute');
}

export async function cancelSquadCommonsBroadcast(
  squadId: string,
  slot = 'general'
): Promise<{ ok: true } | { ok: false; error: string }> {
  const gate = await requireJoinInboxHolder(squadId);
  if (gate) return { ok: false, error: gate };
  try {
    await cancelCommonsBroadcast('squad', squadId, slot);
    clearCommonsBroadcastLocalState('squad', squadId, slot);
    return { ok: true };
  } catch (e: unknown) {
    return { ok: false, error: getInvokeErrorMessage(e, tFn('commons.errors.cancelBroadcastFailed')) };
  }
}

export async function publishSquadCommonsBroadcast(
  squad: PublicSquadBroadcastTarget,
  options: {
    message: string;
    durationHours: CommonsBroadcastDurationHours;
    skipIfActive?: boolean;
    /** Reserved tags applied by the app (e.g. `#new` at creation). */
    extraTags?: string[];
    /** Author-selected tags; falls back to squad.commonsTags when omitted. */
    tags?: string[];
    regionCode?: string | null;
    /** `general` (default) or `recruiting`. */
    slot?: string;
  }
): Promise<{ ok: true; skipped?: boolean } | { ok: false; error: string }> {
  if (!isPublicSquadForCommonsBroadcast(squad)) {
    return { ok: false, error: tFn('commons.errors.commonsNotEnabled') };
  }

  const message = options.message.trim();
  if (!message) {
    return { ok: false, error: tFn('commons.errors.messageRequired') };
  }

  const gate = await requireJoinInboxHolder(squad.id);
  if (gate) return { ok: false, error: gate };

  const {
    requireMySquadPrivilege,
    squadPrivilegeDeniedMessage,
  } = await import('../governance/squad-privilege-enforce');
  const priv = await requireMySquadPrivilege(squad.id, 'broadcast');
  if (!priv.ok) {
    return { ok: false, error: squadPrivilegeDeniedMessage(priv, tFn) };
  }

  const slot = (options.slot?.trim() || 'general').toLowerCase();
  const active = await fetchActiveSquadCommonsBroadcast(squad.id, slot);
  if (active && options.skipIfActive) return { ok: true, skipped: true };

  const normalized = normalizeSquadBroadcastTags(options.tags ?? squad.commonsTags ?? []);
  if (!normalized) {
    return { ok: false, error: tFn('commons.errors.tagCountInvalid') };
  }
  const tags = [...normalized, ...(options.extraTags ?? [])];

  let regionCode: string | null = null;
  const rawRegion = options.regionCode ?? squad.regionCode ?? null;
  if (rawRegion?.trim()) {
    const live = resolveRegion(rawRegion);
    if (!live) {
      return { ok: false, error: tFn('commons.errors.unknownRegion') };
    }
    regionCode = live.code;
  }

  try {
    const payload = {
      subject: 'squad' as const,
      message,
      durationHours: options.durationHours,
      tags,
      slot,
      regionCode,
      squad: {
        id: squad.id,
        name: squad.name,
        kind: squad.kind,
        iconUrl: squad.iconUrl,
      },
    };
    const dto = active
      ? await updateCommonsBroadcast(payload)
      : await publishCommonsBroadcast(payload);
    recordCommonsBroadcastLocalState(dto);
    return { ok: true };
  } catch (e: unknown) {
    return {
      ok: false,
      error: getInvokeErrorMessage(e, tFn('commons.errors.publishBroadcastFailed')),
    };
  }
}
