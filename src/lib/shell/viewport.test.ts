import { describe, expect, it } from 'vitest';
import {
  clampInlineWalletMaxWidth,
  overlayWalletWidthPx,
  shellViewportFromWidth,
  DM_THREAD_MIN_PX,
  DM_WALLET_MAX_PX,
  DM_WALLET_MIN_PX,
  DM_WALLET_OVERLAY_GUTTER_PX,
  DM_WALLET_OVERLAY_MAX_PX,
  SHELL_RAIL_WIDTH_PX,
} from './viewport';

describe('shellViewportFromWidth', () => {
  it('classifies narrow, medium, and wide', () => {
    expect(shellViewportFromWidth(400)).toBe('narrow');
    expect(shellViewportFromWidth(720)).toBe('narrow');
    expect(shellViewportFromWidth(721)).toBe('medium');
    expect(shellViewportFromWidth(1180)).toBe('medium');
    expect(shellViewportFromWidth(1181)).toBe('wide');
    expect(shellViewportFromWidth(1920)).toBe('wide');
  });
});

describe('clampInlineWalletMaxWidth', () => {
  it('caps at 900 when the thread still has room', () => {
    expect(clampInlineWalletMaxWidth(1920, 240)).toBe(DM_WALLET_MAX_PX);
  });

  it('shrinks so the thread keeps its minimum', () => {
    const list = 280;
    const windowWidth = 1440;
    const expected = windowWidth - SHELL_RAIL_WIDTH_PX - list - DM_THREAD_MIN_PX;
    expect(clampInlineWalletMaxWidth(windowWidth, list)).toBe(expected);
  });

  it('never drops below the wallet minimum', () => {
    expect(clampInlineWalletMaxWidth(800, 400)).toBe(DM_WALLET_MIN_PX);
  });
});

describe('overlayWalletWidthPx', () => {
  it('uses 360 when the window is wide enough', () => {
    expect(overlayWalletWidthPx(1024)).toBe(DM_WALLET_OVERLAY_MAX_PX);
  });

  it('leaves a 3rem gutter on a small window', () => {
    expect(overlayWalletWidthPx(400)).toBe(400 - DM_WALLET_OVERLAY_GUTTER_PX);
  });
});
