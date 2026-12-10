export function allSelected(current: ReadonlySet<string>, npubs: readonly string[]): boolean {
  return npubs.length > 0 && npubs.every((n) => current.has(n));
}

export function someSelected(current: ReadonlySet<string>, npubs: readonly string[]): boolean {
  return npubs.some((n) => current.has(n));
}

export function nextSelectedSet(
  current: ReadonlySet<string>,
  npubs: readonly string[],
  selectAll: boolean,
): Set<string> {
  const next = new Set(current);
  for (const npub of npubs) {
    if (selectAll) next.add(npub);
    else next.delete(npub);
  }
  return next;
}

export function toggleSelected(current: ReadonlySet<string>, npub: string): Set<string> {
  const next = new Set(current);
  if (next.has(npub)) next.delete(npub);
  else next.add(npub);
  return next;
}
