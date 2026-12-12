import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shouldShowNewcomerPicker } from './newcomer-gate';

const fresh = {
  squadCount: 0,
  dmCount: 0,
  everBroadcast: false,
  dismissed: false,
  hydrated: true,
};

describe('shouldShowNewcomerPicker', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows for a hydrated empty account that has never broadcast', () => {
    expect(shouldShowNewcomerPicker(fresh)).toBe(true);
  });

  it('hides until chats and the squad catalog have loaded', () => {
    expect(shouldShowNewcomerPicker({ ...fresh, hydrated: false })).toBe(false);
  });

  it('hides after dismiss, a squad, a DM, or a prior broadcast', () => {
    expect(shouldShowNewcomerPicker({ ...fresh, dismissed: true })).toBe(false);
    expect(shouldShowNewcomerPicker({ ...fresh, squadCount: 1 })).toBe(false);
    expect(shouldShowNewcomerPicker({ ...fresh, dmCount: 1 })).toBe(false);
    expect(shouldShowNewcomerPicker({ ...fresh, everBroadcast: true })).toBe(false);
  });
});
