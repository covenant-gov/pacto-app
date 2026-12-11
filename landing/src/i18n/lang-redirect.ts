const LEGACY_BACK_FORWARD = 2;

export function landingNavigationType(perf: {
  getEntriesByType?: (type: string) => Array<{ type?: string }>;
  navigation?: { type?: number };
}): string {
  const entry = perf.getEntriesByType?.('navigation')?.[0];
  if (entry?.type) return entry.type;
  if (perf.navigation?.type === LEGACY_BACK_FORWARD) return 'back_forward';
  return 'navigate';
}

export function shouldReplaceEnglishWithSpanish(
  stored: string | null,
  navigationType: string | undefined,
): boolean {
  return stored === 'es' && navigationType !== 'back_forward';
}
