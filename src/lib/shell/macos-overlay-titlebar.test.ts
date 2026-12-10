import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockIsFullscreen = vi.fn(async () => false);

vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    isFullscreen: () => mockIsFullscreen(),
    onResized: async () => () => {},
  }),
}));

import {
  MAC_OVERLAY_RAIL_WIDTH_PX,
  MAC_OVERLAY_TITLEBAR_CLASS,
  MAC_OVERLAY_TITLEBAR_FULLSCREEN_CLASS,
  SHELL_RAIL_WIDTH_VAR,
  initMacOverlayTitleBar,
  macOverlayTitleBarActive,
} from './macos-overlay-titlebar';

function makeHtmlDoc(): Document {
  const classes = new Set<string>();
  const props = new Map<string, string>();
  const root = {
    classList: {
      add: (...names: string[]) => names.forEach((n) => classes.add(n)),
      remove: (...names: string[]) => names.forEach((n) => classes.delete(n)),
      contains: (name: string) => classes.has(name),
      toggle: (name: string, force?: boolean) => {
        const on = force ?? !classes.has(name);
        if (on) classes.add(name);
        else classes.delete(name);
        return on;
      },
    },
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => {
        props.delete(name);
      },
      getPropertyValue: (name: string) => props.get(name) ?? '',
    },
  };
  return { documentElement: root } as unknown as Document;
}

describe('macOverlayTitleBarActive', () => {
  const priorWindow = globalThis.window;

  afterEach(() => {
    vi.stubGlobal('window', priorWindow);
    vi.unstubAllGlobals();
  });

  it('is false outside Tauri even on Mac platform', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    vi.stubGlobal('window', { __TAURI__: undefined });
    expect(macOverlayTitleBarActive()).toBe(false);
  });

  it('is true in Tauri on Mac platform', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    vi.stubGlobal('window', { __TAURI__: {} });
    expect(macOverlayTitleBarActive()).toBe(true);
  });
});

describe('initMacOverlayTitleBar', () => {
  beforeEach(() => {
    mockIsFullscreen.mockReset();
    mockIsFullscreen.mockResolvedValue(false);
    vi.stubGlobal('navigator', { platform: 'MacIntel' });
    vi.stubGlobal('window', { __TAURI__: {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('adds overlay class and rail width, then clears them on teardown', async () => {
    const doc = makeHtmlDoc();
    const teardown = await initMacOverlayTitleBar(doc);
    expect(doc.documentElement.classList.contains(MAC_OVERLAY_TITLEBAR_CLASS)).toBe(true);
    expect(doc.documentElement.style.getPropertyValue(SHELL_RAIL_WIDTH_VAR)).toBe(
      `${MAC_OVERLAY_RAIL_WIDTH_PX}px`,
    );
    teardown();
    expect(doc.documentElement.classList.contains(MAC_OVERLAY_TITLEBAR_CLASS)).toBe(false);
    expect(doc.documentElement.style.getPropertyValue(SHELL_RAIL_WIDTH_VAR)).toBe('');
  });

  it('sets fullscreen class when window reports fullscreen', async () => {
    mockIsFullscreen.mockResolvedValue(true);
    const doc = makeHtmlDoc();
    await initMacOverlayTitleBar(doc);
    expect(doc.documentElement.classList.contains(MAC_OVERLAY_TITLEBAR_FULLSCREEN_CLASS)).toBe(
      true,
    );
  });
});

describe('MAC_OVERLAY_RAIL_WIDTH_PX', () => {
  it('is the overlay rail and title-bar gutter width', () => {
    expect(MAC_OVERLAY_RAIL_WIDTH_PX).toBe(72);
  });
});
