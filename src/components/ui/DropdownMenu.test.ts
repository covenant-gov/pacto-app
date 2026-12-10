// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';
import DropdownMenuHarness from './DropdownMenu.harness.svelte';

afterEach(() => {
  cleanup();
});

describe('DropdownMenu keyboard a11y', () => {
  it('opens, moves with arrows, activates with Enter, closes on Esc and restores focus', async () => {
    const onSelect = vi.fn();
    render(DropdownMenuHarness, { props: { onSelect } });

    const trigger = screen.getByRole('button', { name: 'Open menu' });
    trigger.focus();
    await fireEvent.click(trigger);

    const first = await screen.findByRole('menuitem', { name: 'Alpha' });
    await waitFor(() => {
      expect(document.activeElement).toBe(first);
    });

    await fireEvent.keyDown(first, { key: 'ArrowDown' });
    const second = screen.getByRole('menuitem', { name: 'Beta' });
    expect(document.activeElement).toBe(second);

    await fireEvent.keyDown(second, { key: 'Enter' });
    expect(onSelect).toHaveBeenCalledWith('beta');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });

    await fireEvent.click(trigger);
    const alpha = await screen.findByRole('menuitem', { name: 'Alpha' });
    await fireEvent.keyDown(alpha, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeNull();
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(trigger);
    });
  });
});
