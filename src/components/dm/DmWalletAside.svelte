<script lang="ts">
  import { tick } from 'svelte';
  import X from '@lucide/svelte/icons/x';
  import { t } from 'svelte-i18n';
  import WalletBar from '../wallet/WalletBar.svelte';
  import ResizableSidebar from '../ui/ResizableSidebar.svelte';
  import { closeWalletSidebar } from '../../stores/dm';
  import {
    SHELL_WIDE_QUERY,
    clampInlineWalletMaxWidth,
    overlayWalletWidthPx,
    subscribeShellWide,
    DM_WALLET_MAX_PX,
    DM_WALLET_MIN_PX,
  } from '$lib/shell';

  const FOCUSABLE_SELECTOR =
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  let {
    npub,
    postDmPlaintext = undefined,
  }: {
    npub: string;
    postDmPlaintext?: ((content: string) => Promise<boolean>) | undefined;
  } = $props();

  let wide = $state(
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(SHELL_WIDE_QUERY).matches
      : true,
  );
  let windowWidth = $state(typeof window === 'undefined' ? 1440 : window.innerWidth);
  let dmListWidth = $state(240);
  let panelEl: HTMLElement | null = $state(null);
  let dimEl: HTMLButtonElement | null = $state(null);

  let inlineMaxWidth = $derived(clampInlineWalletMaxWidth(windowWidth, dmListWidth));
  let overlay = $derived(!wide);

  function measureList(): void {
    if (typeof document === 'undefined') return;
    const list = document.querySelector('.messenger-navbar');
    if (list instanceof HTMLElement) dmListWidth = list.getBoundingClientRect().width;
  }

  function restoreOpenerFocus(): void {
    const opener = document.querySelector<HTMLElement>('[data-dm-wallet-toggle]');
    opener?.focus();
  }

  function closeDrawer(): void {
    closeWalletSidebar();
    void tick().then(restoreOpenerFocus);
  }

  $effect(() => {
    const unsubWide = subscribeShellWide((next) => {
      wide = next;
    });

    function onResize(): void {
      windowWidth = window.innerWidth;
      measureList();
    }

    window.addEventListener('resize', onResize);
    measureList();
    const list = document.querySelector('.messenger-navbar');
    const ro =
      list instanceof HTMLElement
        ? new ResizeObserver(() => {
            measureList();
          })
        : null;
    if (list instanceof HTMLElement) ro?.observe(list);

    return () => {
      unsubWide();
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  });

  $effect(() => {
    if (!overlay) return;

    const panel = panelEl;
    if (!panel) return;

    function focusables(): HTMLElement[] {
      if (!panel) return [];
      const inside = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute('disabled'),
      );
      if (dimEl && !dimEl.hasAttribute('disabled')) return [dimEl, ...inside];
      return inside;
    }

    void tick().then(() => {
      panel.focus();
    });

    function onKeydown(e: KeyboardEvent): void {
      if ((e.key === 'Escape' || e.key === 'Tab') && document.querySelector('.modal-overlay')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDrawer();
        return;
      }
      if (e.key !== 'Tab') return;
      const nodes = focusables();
      if (nodes.length === 0) return;
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (e.shiftKey) {
        if (active === first || active === panel) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', onKeydown, true);
    return () => document.removeEventListener('keydown', onKeydown, true);
  });
</script>

<div
  class="dm-wallet-aside"
  class:dm-wallet-aside--inline={wide}
  class:dm-wallet-aside--overlay={overlay}
>
  {#if overlay}
    <button
      type="button"
      class="dm-wallet-aside-dim"
      bind:this={dimEl}
      aria-label={$t('messaging.dm.wallet.dismissOverlay')}
      onclick={closeDrawer}
    ></button>
  {/if}
  <div
    bind:this={panelEl}
    class="dm-wallet-aside-panel"
    class:dm-wallet-aside-panel--overlay={overlay}
    tabindex="-1"
    role={overlay ? 'dialog' : undefined}
    aria-modal={overlay ? 'true' : undefined}
    aria-label={overlay ? $t('wallet.walletTitle') : undefined}
    style={overlay
      ? `width: ${overlayWalletWidthPx(windowWidth)}px`
      : undefined}
  >
    <ResizableSidebar
      edge="trailing"
      sidebarClass="dm-wallet-resizable"
      persistKey="pacto_dm_wallet_sidebar_width"
      minWidth={DM_WALLET_MIN_PX}
      maxWidth={wide ? inlineMaxWidth : DM_WALLET_MAX_PX}
      initialWidth={300}
    >
      {#if overlay}
        <button
          type="button"
          class="dm-wallet-aside-close"
          aria-label={$t('messaging.dm.wallet.closeDrawer')}
          onclick={closeDrawer}
        >
          <X class="size-4" aria-hidden="true" />
        </button>
      {/if}
      <WalletBar {npub} {postDmPlaintext} />
    </ResizableSidebar>
  </div>
</div>

<style>
  .dm-wallet-aside--inline,
  .dm-wallet-aside--inline .dm-wallet-aside-panel {
    display: contents;
  }

  .dm-wallet-aside--overlay {
    position: fixed;
    inset: 0;
    z-index: 800;
  }

  .dm-wallet-aside-dim {
    position: absolute;
    inset: 0;
    margin: 0;
    padding: 0;
    border: none;
    background: rgba(0, 0, 0, 0.45);
    cursor: pointer;
    opacity: 1;
    transition: opacity 200ms var(--ease-out);
  }

  .dm-wallet-aside-panel {
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .dm-wallet-aside-panel--overlay {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    z-index: 1;
    max-width: min(360px, calc(100vw - 3rem));
    overscroll-behavior: contain;
  }

  .dm-wallet-aside-panel--overlay :global(.resizable-sidebar) {
    height: 100%;
    width: 100% !important;
  }

  .dm-wallet-aside--overlay :global(.resize-handle) {
    display: none;
  }

  .dm-wallet-aside--overlay :global(.wallet-bar-header) {
    padding-right: 40px;
  }

  .dm-wallet-aside-panel:focus {
    outline: none;
  }

  .dm-wallet-aside-panel:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .dm-wallet-aside-close {
    position: absolute;
    top: 10px;
    right: 10px;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
  }

  .dm-wallet-aside-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dm-wallet-aside-close:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .dm-wallet-aside-dim {
      transition: none;
    }
  }
</style>
