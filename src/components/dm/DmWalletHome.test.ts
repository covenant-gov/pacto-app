// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/svelte';
import { afterEach, describe, expect, it } from 'vitest';
import DmWalletHomeHarness from './DmWalletHome.harness.svelte';

afterEach(() => {
  cleanup();
});

describe('DmWalletHome', () => {
  it('disables share while a peer-info request is in flight', () => {
    render(DmWalletHomeHarness, { shareDisabled: true, shareBusy: true });
    expect(
      (screen.getByRole('button', { name: 'Sending…' }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it('leaves share enabled when no peer-info request is in flight', () => {
    render(DmWalletHomeHarness, { shareDisabled: false, shareBusy: false });
    expect(
      (screen.getByRole('button', { name: 'Share my address' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
});
