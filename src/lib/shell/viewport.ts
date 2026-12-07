import { SHELL_MEDIUM_MAX_PX, SHELL_NARROW_MAX_PX, SHELL_WIDE_QUERY } from './breakpoints';

export type ShellViewport = 'narrow' | 'medium' | 'wide';

export const SHELL_RAIL_WIDTH_PX = 64;
export const DM_WALLET_MIN_PX = 240;
export const DM_WALLET_MAX_PX = 900;
export const DM_WALLET_OVERLAY_MAX_PX = 360;
export const DM_WALLET_OVERLAY_GUTTER_PX = 48;
export const DM_THREAD_MIN_PX = 360;

export function shellViewportFromWidth(width: number): ShellViewport {
  if (width <= SHELL_NARROW_MAX_PX) return 'narrow';
  if (width <= SHELL_MEDIUM_MAX_PX) return 'medium';
  return 'wide';
}

export function clampInlineWalletMaxWidth(windowWidth: number, dmListWidth: number): number {
  const cap = windowWidth - SHELL_RAIL_WIDTH_PX - dmListWidth - DM_THREAD_MIN_PX;
  return Math.max(DM_WALLET_MIN_PX, Math.min(DM_WALLET_MAX_PX, cap));
}

export function overlayWalletWidthPx(windowWidth: number): number {
  return Math.min(DM_WALLET_OVERLAY_MAX_PX, Math.max(0, windowWidth - DM_WALLET_OVERLAY_GUTTER_PX));
}

/** True when the window is above the medium breakpoint (inline aside). */
export function subscribeShellWide(onChange: (wide: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    onChange(true);
    return () => {};
  }
  const mq = window.matchMedia(SHELL_WIDE_QUERY);
  const emit = () => onChange(mq.matches);
  emit();
  mq.addEventListener('change', emit);
  return () => mq.removeEventListener('change', emit);
}
