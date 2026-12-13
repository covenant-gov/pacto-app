import { resolveRegion } from './regions';

export interface FollowedRegion {
  code: string;
  until?: number;
}

export function activeFollowedRegions(
  items: readonly FollowedRegion[],
  nowSecs = Math.floor(Date.now() / 1000)
): FollowedRegion[] {
  return items.filter((row) => {
    const live = resolveRegion(row.code);
    if (!live) return false;
    if (row.until != null && row.until < nowSecs) return false;
    return true;
  });
}

/** End of the chosen civil date in local time, unix seconds. */
export function untilUnixFromDate(dateYmd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(y, mo - 1, d, 23, 59, 59);
  if (Number.isNaN(dt.getTime())) return null;
  return Math.floor(dt.getTime() / 1000);
}

export function isRegionFollowed(
  items: readonly FollowedRegion[],
  code: string,
  nowSecs = Math.floor(Date.now() / 1000)
): boolean {
  const live = resolveRegion(code);
  if (!live) return false;
  return activeFollowedRegions(items, nowSecs).some((r) => r.code === live.code);
}
