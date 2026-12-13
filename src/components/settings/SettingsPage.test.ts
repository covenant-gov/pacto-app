// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRawSnippet, tick } from 'svelte';
import { get } from 'svelte/store';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { accountDestination, activeView } from '../../stores/navigation';
import { requestedSettingsSection } from '../../stores/sensitive-export';
import SettingsPage from './SettingsPage.svelte';

function rect(top: number): DOMRect {
  return {
    top,
    bottom: top,
    left: 0,
    right: 0,
    width: 0,
    height: 0,
    x: 0,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function pageChildren() {
  return createRawSnippet(() => ({
    render: () =>
      '<div><div id="settings-nostr">Nostr body</div><div id="settings-dangerzone">Danger body</div></div>',
  }));
}

function renderPage() {
  return render(SettingsPage, {
    props: { onBack: () => {}, children: pageChildren() },
  });
}

beforeEach(() => {
  if (typeof globalThis.ResizeObserver === 'undefined') {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
  }
});

afterEach(() => {
  cleanup();
  requestedSettingsSection.set(null);
  activeView.set('hub');
  accountDestination.set(null);
});

describe('SettingsPage sidebar', () => {
  it('lists infra and backup sections without profile or gas', async () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Nostr' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'EVM' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Experimental' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Security & Backup' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Dangerzone' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Profile' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'EVM — gas' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Sponsored gas' })).toBeNull();
  });

  it('opens the Security & Backup page from the sidebar', async () => {
    activeView.set('hub');
    accountDestination.set('settings');
    renderPage();
    await fireEvent.click(screen.getByRole('button', { name: 'Security & Backup' }));
    expect(get(activeView)).toBe('settings');
    expect(get(accountDestination)).toBe('security');
  });

  it('does not mark Dangerzone current when another section is at the marker', async () => {
    renderPage();

    const main = document.querySelector('.settings-main') as HTMLElement;
    Object.defineProperty(main, 'scrollHeight', { configurable: true, value: 800 });
    Object.defineProperty(main, 'clientHeight', { configurable: true, value: 400 });
    Object.defineProperty(main, 'scrollTop', { configurable: true, value: 400 });
    main.getBoundingClientRect = () => rect(0);
    document.getElementById('settings-nostr')!.getBoundingClientRect = () => rect(20);
    document.getElementById('settings-dangerzone')!.getBoundingClientRect = () => rect(500);

    await fireEvent.scroll(main);
    await tick();
    expect(screen.getByRole('link', { name: 'Nostr' }).getAttribute('aria-current')).toBe('location');
    expect(screen.getByRole('link', { name: 'Dangerzone' }).getAttribute('aria-current')).toBeNull();
  });
});
