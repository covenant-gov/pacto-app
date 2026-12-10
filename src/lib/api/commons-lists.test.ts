import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  fetchCommonsListsCached,
  syncCommonsLists,
  followCommonsTag,
  muteCommonsTag,
  upsertCommonsBundle,
  deleteCommonsBundle,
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
    });
    await deleteCommonsBundle('labor');
    expect(mockedInvoke).toHaveBeenCalledWith('commons_bundle_delete', { id: 'labor' });
  });
});
