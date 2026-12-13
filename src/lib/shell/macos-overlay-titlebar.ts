import { applePlatform } from './shell-shortcuts';

export const MAC_OVERLAY_TITLEBAR_CLASS = 'mac-overlay-titlebar';
export const MAC_OVERLAY_TITLEBAR_FULLSCREEN_CLASS = 'mac-overlay-titlebar--fullscreen';
export const SHELL_RAIL_WIDTH_VAR = '--shell-rail-width';
/** Rail + title-bar gutter width; pairs with tauri.macos.conf.json trafficLightPosition. */
export const MAC_OVERLAY_RAIL_WIDTH_PX = 72;

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && !!(window as { __TAURI__?: unknown }).__TAURI__;
}

export function macOverlayTitleBarActive(): boolean {
  if (typeof navigator === 'undefined') return false;
  return isTauriRuntime() && applePlatform(navigator.platform);
}

async function syncFullscreenClass(doc: Document): Promise<void> {
  const root = doc.documentElement;
  if (!root.classList.contains(MAC_OVERLAY_TITLEBAR_CLASS)) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const fullscreen = await getCurrentWindow().isFullscreen();
    root.classList.toggle(MAC_OVERLAY_TITLEBAR_FULLSCREEN_CLASS, fullscreen);
  } catch {
    // Browser, missing capability, or pre-API runtime.
  }
}

/**
 * Enables macOS overlay title bar layout classes and keeps fullscreen inset in sync.
 * No-op outside Tauri on Apple platforms.
 */
export async function initMacOverlayTitleBar(doc: Document): Promise<() => void> {
  if (!macOverlayTitleBarActive()) {
    return () => {};
  }

  const root = doc.documentElement;
  root.classList.add(MAC_OVERLAY_TITLEBAR_CLASS);
  root.style.setProperty(SHELL_RAIL_WIDTH_VAR, `${MAC_OVERLAY_RAIL_WIDTH_PX}px`);

  let unlistenResized: (() => void) | undefined;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await syncFullscreenClass(doc);
    unlistenResized = await win.onResized(() => {
      void syncFullscreenClass(doc);
    });
  } catch {
    // Browser, missing capability, or pre-API runtime.
  }

  return () => {
    unlistenResized?.();
    root.classList.remove(MAC_OVERLAY_TITLEBAR_CLASS, MAC_OVERLAY_TITLEBAR_FULLSCREEN_CLASS);
    root.style.removeProperty(SHELL_RAIL_WIDTH_VAR);
  };
}
