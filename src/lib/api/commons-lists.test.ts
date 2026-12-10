import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  fetchCommonsListsCached,
  syncCommonsLists,
  followCommonsTag,
  muteCommonsTag,
  upsertCommonsBundle,
  deleteCommonsBundle,
  followCommonsRegion,
} from './commons-lists';

vi.mock('@tauri-apps/api/core');

const mockedInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockedInvoke.mockReset();
});

describe('commons list command wrappers', () => {
  it('fetchCommonsListsCached sends commons_lists_cached', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [],
    });
    await fetchCommonsListsCached();
    expect(mockedInvoke).toHaveBeenCalledWith('commons_lists_cached');
  });

  it('syncCommonsLists sends commons_lists_sync', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [],
    });
    await syncCommonsLists();
    expect(mockedInvoke).toHaveBeenCalledWith('commons_lists_sync');
  });

  it('followCommonsTag sends commons_follow_tag', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: ['neo'],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [],
    });
    await followCommonsTag('neo', true);
    expect(mockedInvoke).toHaveBeenCalledWith('commons_follow_tag', { tag: 'neo', follow: true });
  });

  it('muteCommonsTag sends commons_mute_tag', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: ['spam'],
      bundles: [],
      followedRegions: [],
    });
    await muteCommonsTag('spam', true);
    expect(mockedInvoke).toHaveBeenCalledWith('commons_mute_tag', { tag: 'spam', mute: true });
  });

  it('upsertCommonsBundle sends commons_bundle_upsert', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [{ id: 'labor', title: 'Labor', tags: ['neo'] }],
      followedRegions: [],
    });
    await upsertCommonsBundle('labor', 'Labor', ['neo']);
    expect(mockedInvoke).toHaveBeenCalledWith('commons_bundle_upsert', {
      id: 'labor',
      title: 'Labor',
      tags: ['neo'],
    });
  });

  it('deleteCommonsBundle sends commons_bundle_delete', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [],
    });
    await deleteCommonsBundle('labor');
    expect(mockedInvoke).toHaveBeenCalledWith('commons_bundle_delete', { id: 'labor' });
  });

  it('followCommonsRegion sends commons_follow_region', async () => {
    mockedInvoke.mockResolvedValueOnce({
      followedTags: [],
      followedBundles: [],
      mutedTags: [],
      bundles: [],
      followedRegions: [{ code: 'es-ct-barcelona', until: 1800000000 }],
    });
    await followCommonsRegion('es-ct-barcelona', true, 1800000000);
    expect(mockedInvoke).toHaveBeenCalledWith('commons_follow_region', {
      code: 'es-ct-barcelona',
      follow: true,
      until: 1800000000,
    });
  });
});
