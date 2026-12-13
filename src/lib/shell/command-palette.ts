import { writable } from 'svelte/store';

/** Shared with the top-bar button and the palette host. */
export const commandPaletteOpen = writable(false);

export function requestCommandPalette(): void {
  commandPaletteOpen.update((open) => !open);
}

export function closeCommandPalette(): void {
  commandPaletteOpen.set(false);
}
