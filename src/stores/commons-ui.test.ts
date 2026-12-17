import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { get } from 'svelte/store';
import type { CommonsBroadcastLocalState } from '../lib/commons/types';
import {
  commonsBroadcastModalOpen,
  commonsBroadcastModalClosedNonce,
  commonsBroadcastModalEditRequest,
  commonsBroadcastModalFocusTagsRequest,
  commonsUserHasActiveBroadcast,
  syncCommonsUserActiveBroadcast,
  openCommonsBroadcastModal,
  openCommonsBroadcastModalForTags,
  takeCommonsBroadcastModalEditRequest,
  takeCommonsBroadcastModalFocusTagsRequest,
  closeCommonsBroadcastModal,
} from './commons-ui';
import { fetchActiveUserCommonsBroadcast } from '../lib/commons/user-broadcast';

vi.mock('../lib/commons/user-broadcast', () => ({
  fetchActiveUserCommonsBroadcast: vi.fn(),
}));

describe('commons-ui', () => {
  beforeEach(() => {
    vi.mocked(fetchActiveUserCommonsBroadcast).mockReset();
  });

  afterEach(() => {
    commonsBroadcastModalOpen.set(false);
    commonsBroadcastModalClosedNonce.set(0);
    commonsBroadcastModalEditRequest.set(false);
    commonsBroadcastModalFocusTagsRequest.set(false);
    commonsUserHasActiveBroadcast.set(false);
  });

  it('has expected initial values', () => {
    expect(get(commonsBroadcastModalOpen)).toBe(false);
    expect(get(commonsBroadcastModalClosedNonce)).toBe(0);
    expect(get(commonsUserHasActiveBroadcast)).toBe(false);
  });

  it('syncs active broadcast state when npub is provided', async () => {
    vi.mocked(fetchActiveUserCommonsBroadcast).mockResolvedValue({ eventId: 'b1', subject: 'user', subjectId: 'npub1abc' } as CommonsBroadcastLocalState);
    await syncCommonsUserActiveBroadcast('npub1abc');
    expect(get(commonsUserHasActiveBroadcast)).toBe(true);
    expect(fetchActiveUserCommonsBroadcast).toHaveBeenCalledWith('npub1abc');
  });

  it('syncs inactive broadcast state when npub is provided', async () => {
    vi.mocked(fetchActiveUserCommonsBroadcast).mockResolvedValue(null);
    await syncCommonsUserActiveBroadcast('npub1abc');
    expect(get(commonsUserHasActiveBroadcast)).toBe(false);
  });

  it('sets active broadcast to false when npub is missing', async () => {
    commonsUserHasActiveBroadcast.set(true);
    await syncCommonsUserActiveBroadcast(undefined);
    expect(get(commonsUserHasActiveBroadcast)).toBe(false);
    expect(fetchActiveUserCommonsBroadcast).not.toHaveBeenCalled();
  });

  it('opens the broadcast modal when no active broadcast', () => {
    openCommonsBroadcastModal();
    expect(get(commonsBroadcastModalOpen)).toBe(true);
    expect(get(commonsBroadcastModalEditRequest)).toBe(false);
  });

  it('opens in edit only when requested, and take consumes the request', () => {
    openCommonsBroadcastModal({ edit: true });
    expect(get(commonsBroadcastModalEditRequest)).toBe(true);
    expect(takeCommonsBroadcastModalEditRequest()).toBe(true);
    expect(takeCommonsBroadcastModalEditRequest()).toBe(false);
    expect(get(commonsBroadcastModalEditRequest)).toBe(false);
  });

  it('close clears an untaken edit request', () => {
    openCommonsBroadcastModal({ edit: true });
    closeCommonsBroadcastModal();
    expect(get(commonsBroadcastModalEditRequest)).toBe(false);
    expect(takeCommonsBroadcastModalEditRequest()).toBe(false);
  });

  it('opens the composer for a new tag and take consumes the focus request', () => {
    openCommonsBroadcastModalForTags();
    expect(get(commonsBroadcastModalOpen)).toBe(true);
    expect(get(commonsBroadcastModalFocusTagsRequest)).toBe(true);
    expect(takeCommonsBroadcastModalFocusTagsRequest()).toBe(true);
    expect(takeCommonsBroadcastModalFocusTagsRequest()).toBe(false);
  });

  it('close clears an untaken tag focus request', () => {
    openCommonsBroadcastModalForTags();
    closeCommonsBroadcastModal();
    expect(get(commonsBroadcastModalFocusTagsRequest)).toBe(false);
    expect(takeCommonsBroadcastModalFocusTagsRequest()).toBe(false);
  });

  it('opens the broadcast modal when an active broadcast exists', () => {
    commonsUserHasActiveBroadcast.set(true);
    openCommonsBroadcastModal();
    expect(get(commonsBroadcastModalOpen)).toBe(true);
  });

  it('closes the modal and bumps the closed nonce', () => {
    commonsBroadcastModalOpen.set(true);
    closeCommonsBroadcastModal();
    expect(get(commonsBroadcastModalOpen)).toBe(false);
    expect(get(commonsBroadcastModalClosedNonce)).toBe(1);
  });

  it('does not bump the nonce when the modal is already closed', () => {
    closeCommonsBroadcastModal();
    expect(get(commonsBroadcastModalClosedNonce)).toBe(0);
  });
});
