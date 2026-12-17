export type SetupChecklistItems = {
  backupDone: boolean;
  /** Stored Pimlico key only. Env operator key stays pending. */
  keyDone: boolean;
  usernameDone: boolean;
  storedKeyLast4: string | null;
};

export function isStoredPimlicoKeyDone(hasStoredKey: boolean): boolean {
  return hasStoredKey === true;
}

export function setupChecklistDoneCount(items: Pick<SetupChecklistItems, 'backupDone' | 'keyDone' | 'usernameDone'>): number {
  return (items.backupDone ? 1 : 0) + (items.keyDone ? 1 : 0) + (items.usernameDone ? 1 : 0);
}

export function setupChecklistAllDone(
  items: Pick<SetupChecklistItems, 'backupDone' | 'keyDone' | 'usernameDone'>,
): boolean {
  return items.backupDone && items.keyDone && items.usernameDone;
}

/** Hidden only sticks when every step is done. Pending steps always show. */
export function setupChecklistVisible(allDone: boolean, hidden: boolean): boolean {
  if (!allDone) return true;
  return !hidden;
}

export function setupChecklistKeyMask(
  last4: string | null,
): { kind: 'masked'; last4: string } | { kind: 'saved' } {
  if (last4 && last4.length === 4) return { kind: 'masked', last4 };
  return { kind: 'saved' };
}
