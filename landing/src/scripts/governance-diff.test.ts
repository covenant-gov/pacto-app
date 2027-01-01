import { describe, expect, it } from 'vitest';
import {
  DEFAULT_STEP,
  PLAY_DELAY_MS,
  PLAY_DELAY_REDUCED_MS,
  nextPlayStep,
  playDelayMs,
} from './governance-diff';

describe('governance diff helpers', () => {
  it('defaults to the enforced step', () => {
    expect(DEFAULT_STEP).toBe(2);
  });

  it('uses the longer play delay when reduced motion is preferred', () => {
    expect(playDelayMs(false)).toBe(PLAY_DELAY_MS);
    expect(playDelayMs(true)).toBe(PLAY_DELAY_REDUCED_MS);
    expect(PLAY_DELAY_MS).toBe(1800);
    expect(PLAY_DELAY_REDUCED_MS).toBe(2600);
  });

  it('cycles play steps 0 to 1 to 2 and wraps', () => {
    expect(nextPlayStep(0)).toBe(1);
    expect(nextPlayStep(1)).toBe(2);
    expect(nextPlayStep(2)).toBe(0);
  });
});
