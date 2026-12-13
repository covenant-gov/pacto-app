import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { get } from 'svelte/store';
import { setCurrentNpubForPersistence } from '../../stores/persistence-context';
import {
  DM_SIDEBAR_SECTIONS_PREFIX,
  dmSidebarSectionsCollapsed,
  expandDmSidebarSection,
  loadDmSidebarSections,
  resetDmSidebarSections,
  setDmSidebarSectionCollapsed,
} from './dm-sidebar-sections';

describe('dm-sidebar-sections', () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage);
    setCurrentNpubForPersistence('npub1tester');
    resetDmSidebarSections();
  });

  afterEach(() => {
    setCurrentNpubForPersistence(null);
    vi.unstubAllGlobals();
  });

  it('defaults both sections to expanded', () => {
    expect(get(dmSidebarSectionsCollapsed)).toEqual({ pinned: false, friends: false });
  });

  it('persists collapse per account and reloads it', () => {
    setDmSidebarSectionCollapsed('pinned', true);
    const key = `${DM_SIDEBAR_SECTIONS_PREFIX}_npub1tester`;
    expect(JSON.parse(store.get(key) ?? '')).toEqual({ pinned: true, friends: false });

    resetDmSidebarSections();
    expect(get(dmSidebarSectionsCollapsed).pinned).toBe(false);

    loadDmSidebarSections();
    expect(get(dmSidebarSectionsCollapsed).pinned).toBe(true);
  });

  it('expandDmSidebarSection clears a collapsed pin section', () => {
    setDmSidebarSectionCollapsed('pinned', true);
    expandDmSidebarSection('pinned');
    expect(get(dmSidebarSectionsCollapsed).pinned).toBe(false);
  });
});
