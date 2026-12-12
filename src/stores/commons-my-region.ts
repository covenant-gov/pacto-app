import { writable } from 'svelte/store';
import { currentNpubForPersistence, persistenceKey } from './persistence-context';
import { resolveRegion } from '../lib/commons/regions';

export const PACTO_COMMONS_MY_REGION_PREFIX = 'pacto_commons_my_region_v1';

export const commonsMyRegion = writable<string | null>(null);

function readStored(): string | null {
  const key = persistenceKey(PACTO_COMMONS_MY_REGION_PREFIX);
  if (!key || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return resolveRegion(raw)?.code ?? null;
  } catch {
    return null;
  }
}

currentNpubForPersistence.subscribe(() => {
  commonsMyRegion.set(readStored());
});

commonsMyRegion.subscribe((value) => {
  const key = persistenceKey(PACTO_COMMONS_MY_REGION_PREFIX);
  if (!key || typeof localStorage === 'undefined') return;
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Session still honors the in-memory value.
  }
});
