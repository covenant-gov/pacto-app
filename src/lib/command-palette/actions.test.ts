import { beforeEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { runPaletteCommand } from './actions';
import { activeView } from '../../stores/navigation';
import { catchUpDrawerOpen, resetCatchUpStore } from '../../stores/catch-up';

describe('runPaletteCommand catch-up', () => {
  beforeEach(() => {
    resetCatchUpStore();
    activeView.set('profile');
  });

  it('opens the drawer from any view', () => {
    runPaletteCommand({ type: 'catch-up' });
    expect(get(activeView)).toBe('hub');
    expect(get(catchUpDrawerOpen)).toBe(true);
  });
});