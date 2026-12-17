import { describe, expect, it } from 'vitest';
import {
  isStoredPimlicoKeyDone,
  setupChecklistAllDone,
  setupChecklistDoneCount,
  setupChecklistKeyMask,
  setupChecklistVisible,
} from './setup-checklist';

describe('setup checklist helpers', () => {
  it('counts done items and all-done', () => {
    expect(
      setupChecklistDoneCount({ backupDone: false, keyDone: false, usernameDone: false }),
    ).toBe(0);
    expect(
      setupChecklistDoneCount({ backupDone: true, keyDone: true, usernameDone: false }),
    ).toBe(2);
    expect(setupChecklistAllDone({ backupDone: true, keyDone: true, usernameDone: true })).toBe(
      true,
    );
    expect(setupChecklistAllDone({ backupDone: true, keyDone: true, usernameDone: false })).toBe(
      false,
    );
  });

  it('shows the list while any item is pending even if hidden was stored', () => {
    expect(setupChecklistVisible(false, true)).toBe(true);
    expect(setupChecklistVisible(true, true)).toBe(false);
    expect(setupChecklistVisible(true, false)).toBe(true);
  });

  it('treats only a stored key as done; env operator key stays pending', () => {
    expect(isStoredPimlicoKeyDone(true)).toBe(true);
    expect(isStoredPimlicoKeyDone(false)).toBe(false);
  });

  it('masks last-4 when present', () => {
    expect(setupChecklistKeyMask('7K2Q')).toEqual({ kind: 'masked', last4: '7K2Q' });
    expect(setupChecklistKeyMask(null)).toEqual({ kind: 'saved' });
    expect(setupChecklistKeyMask('ab')).toEqual({ kind: 'saved' });
  });
});
