<script lang="ts">
  import { t } from 'svelte-i18n';
  import { shortPublicKey } from '../../lib/governance/hats-tree-annotations';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { showToast } from '../../stores/toast';
  import CopyIconButton from './CopyIconButton.svelte';

  let {
    value,
    ariaLabel = undefined,
    disabled = false,
  }: {
    /** Full npub or 0x address. This is what copy writes. */
    value: string;
    ariaLabel?: string;
    disabled?: boolean;
  } = $props();

  let copied = $state(false);
  let showFull = $state(false);
  let hostEl: HTMLElement | null = $state(null);
  let measureEl: HTMLElement | null = $state(null);
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  const shown = $derived(shortPublicKey(value));
  const copyLabel = $derived(ariaLabel ?? $t('ui.copy'));

  /** Gap, horizontal padding, and border around the text plus the 28px copy button. */
  const PILL_CHROME_PX = 8 + 20 + 2 + 28;

  $effect(() => {
    const host = hostEl;
    const measure = measureEl;
    void value;
    if (!host || !measure) return;

    function update(): void {
      if (!host || !measure) return;
      showFull = host.clientWidth >= measure.scrollWidth + PILL_CHROME_PX;
    }

    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(host);
    return () => ro.disconnect();
  });

  async function copy() {
    const text = value.trim();
    if (!text || disabled) return;
    const ok = await copyTextToClipboard(text);
    if (!ok) {
      showToast($t('ui.couldNotCopy'));
      return;
    }
    copied = true;
    showToast($t('ui.copied'));
    clearTimeout(resetTimer);
    resetTimer = setTimeout(() => {
      copied = false;
    }, 2000);
  }
</script>

<span class="copyable-key-host" bind:this={hostEl}>
  <span class="copyable-key" title={value}>
    <code class="copyable-key-value">{showFull ? value : shown}</code>
    <CopyIconButton
      size={28}
      {disabled}
      ariaLabel={copyLabel}
      title={copied ? $t('ui.copied') : copyLabel}
      onclick={() => void copy()}
    />
  </span>
  <code class="copyable-key-value copyable-key-measure" bind:this={measureEl} aria-hidden="true">{value}</code>
</span>

<style>
  .copyable-key-host {
    position: relative;
    display: block;
    box-sizing: border-box;
    min-width: 0;
    max-width: 100%;
    flex: 1 1 auto;
    align-self: stretch;
  }

  .copyable-key {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    padding: 6px 10px;
    border-radius: 999px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
  }

  .copyable-key-value {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .copyable-key-measure {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    overflow: visible;
    text-overflow: clip;
    max-width: none;
  }
</style>
