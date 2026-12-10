import { writable } from 'svelte/store';
import { persistenceKey } from '../../stores/persistence-context';

export const DM_SIDEBAR_SECTION_IDS = ['pinned', 'friends'] as const;
export type DmSidebarSectionId = (typeof DM_SIDEBAR_SECTION_IDS)[number];

export const DM_SIDEBAR_SECTIONS_PREFIX = 'pacto_dm_sidebar_sections';

export type DmSidebarSectionsState = Record<DmSidebarSectionId, boolean>;

const EXPANDED: DmSidebarSectionsState = { pinned: false, friends: false };

export const dmSidebarSectionsCollapsed = writable<DmSidebarSectionsState>({ ...EXPANDED });

function isSectionId(value: unknown): value is DmSidebarSectionId {
  return value === 'pinned' || value === 'friends';
}

function parseSections(raw: string | null): DmSidebarSectionsState {
  if (!raw) return { ...EXPANDED };
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return { ...EXPANDED };
    const next = { ...EXPANDED };
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (isSectionId(key) && typeof value === 'boolean') next[key] = value;
    }
    return next;
  } catch {
    return { ...EXPANDED };
  }
}

function persist(state: DmSidebarSectionsState): void {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(DM_SIDEBAR_SECTIONS_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // ignore quota
  }
}

export function loadDmSidebarSections(): void {
  if (typeof localStorage === 'undefined') {
    dmSidebarSectionsCollapsed.set({ ...EXPANDED });
    return;
  }
  const key = persistenceKey(DM_SIDEBAR_SECTIONS_PREFIX);
  dmSidebarSectionsCollapsed.set(parseSections(key ? localStorage.getItem(key) : null));
}

export function resetDmSidebarSections(): void {
  dmSidebarSectionsCollapsed.set({ ...EXPANDED });
}

export function setDmSidebarSectionCollapsed(id: DmSidebarSectionId, collapsed: boolean): void {
  dmSidebarSectionsCollapsed.update((current) => {
    const next = { ...current, [id]: collapsed };
    persist(next);
    return next;
  });
}

export function expandDmSidebarSection(id: DmSidebarSectionId): void {
  setDmSidebarSectionCollapsed(id, false);
}
