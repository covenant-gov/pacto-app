<script lang="ts">
  import { tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import Bookmark from '@lucide/svelte/icons/bookmark';
  import TopicChip from './TopicChip.svelte';
  import { fetchCommonsTrendingTags } from '../../lib/api/commons';
  import { commonsBroadcasts } from '../../lib/commons/commons-prefetch';
  import { commonsLists } from '../../lib/commons/commons-lists';
  import { buildCommonsTagBar, type CommonsTagBarItem } from '../../lib/commons/commons-tag-bar';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import {
    commonsBroadcastModalClosedNonce,
    openCommonsBroadcastModalForTags,
  } from '../../stores/commons-ui';

  let trending = $state<string[]>([]);
  let expanded = $state(false);
  let overflows = $state(false);
  let fitCount = $state(0);
  let navEl = $state<HTMLElement | undefined>();
  let rowEl = $state<HTMLElement | undefined>();
  let measureToken = 0;

  const items = $derived(
    buildCommonsTagBar({
      followed: $commonsLists.followedTags,
      trending,
      broadcasts: $commonsBroadcasts,
      muted: $commonsLists.mutedTags,
      nowSecs: Math.floor(Date.now() / 1000),
    })
  );
  const itemKey = $derived(items.map((item) => `${item.slug}:${item.followed ? 1 : 0}`).join('\n'));
  const shown = $derived<CommonsTagBarItem[]>(
    expanded || !overflows ? items : items.slice(0, fitCount)
  );
  const showToggle = $derived(overflows);
  const hasFollowed = $derived(items.some((item) => item.followed));

  $effect(() => {
    const nonce = $commonsBroadcastModalClosedNonce;
    const broadcasts = $commonsBroadcasts;
    void nonce;
    void broadcasts;
    let cancelled = false;
    void fetchCommonsTrendingTags()
      .then((rows) => {
        if (!cancelled) trending = rows;
      })
      .catch(() => {
        if (!cancelled) trending = [];
      });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const key = itemKey;
    const el = navEl;
    void key;
    if (!el || items.length === 0) {
      overflows = false;
      fitCount = 0;
      return;
    }
    let cancelled = false;
    let width = el.clientWidth;
    const run = () => {
      if (!cancelled) void measure();
    };
    const observer = new ResizeObserver(() => {
      if (cancelled || el.clientWidth === width) return;
      width = el.clientWidth;
      run();
    });
    observer.observe(el);
    void document.fonts?.ready.then(run);
    run();
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  });

  async function measure() {
    const token = ++measureToken;
    if (expanded || items.length === 0) return;
    await tick();
    if (token !== measureToken || !rowEl || expanded) return;
    overflows = false;
    fitCount = items.length;
    await tick();
    if (token !== measureToken || !rowEl || expanded) return;
    if (distinctTops(rowEl) <= 2) {
      overflows = false;
      fitCount = items.length;
      return;
    }
    overflows = true;
    await tick();
    let lo = 0;
    let hi = items.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      fitCount = mid;
      await tick();
      if (token !== measureToken || !rowEl || expanded) return;
      if (distinctTops(rowEl) <= 2) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (token !== measureToken || expanded) return;
    fitCount = best;
  }

  function distinctTops(root: HTMLElement): number {
    const tops = new Set<number>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-bar-item]')) {
      tops.add(el.offsetTop);
    }
    return tops.size;
  }

  function toggleExpanded() {
    expanded = !expanded;
    if (!expanded) void measure();
  }

  function openTag(slug: string) {
    openCommonsArea('broadcasts', { tags: [slug] });
  }
</script>

<nav class="tag-bar" bind:this={navEl} aria-label={$t('commons.tagBar.aria')}>
  {#if items.length === 0}
    <div class="tag-bar-empty">
      <button
        type="button"
        class="tag-pill placeholder"
        title={$t('commons.tagBar.placeholderTip')}
        aria-describedby="commons-tag-bar-placeholder-hint"
        onclick={openCommonsBroadcastModalForTags}
      >
        {$t('commons.tagBar.placeholder')}
      </button>
      <p class="tag-bar-hint" id="commons-tag-bar-placeholder-hint">
        {$t('commons.tagBar.placeholderHint')}
        <button type="button" class="tag-bar-cta" onclick={openCommonsBroadcastModalForTags}>
          {$t('commons.tagBar.placeholderCta')}
        </button>
      </p>
    </div>
  {:else}
    <div class="tag-bar-row" bind:this={rowEl}>
      {#each shown as item (item.slug)}
        <button
          type="button"
          class="tag-pill"
          class:followed={item.followed}
          data-bar-item
          aria-label={item.followed
            ? $t('commons.tagBar.followedAria', { values: { tag: item.slug } })
            : undefined}
          onclick={() => openTag(item.slug)}
        >
          <TopicChip slug={item.slug} />
          {#if item.followed}
            <Bookmark size={11} fill="var(--brand)" color="var(--brand)" strokeWidth={0} />
          {/if}
        </button>
      {/each}
      {#if showToggle}
        <button type="button" class="tag-bar-toggle" data-bar-item onclick={toggleExpanded}>
          {expanded
            ? $t('commons.tagBar.showLess')
            : $t('commons.tagBar.showAll', { values: { n: items.length } })}
        </button>
      {/if}
    </div>
    {#if hasFollowed}
      <p class="tag-bar-legend">
        <span class="tag-bar-legend-followed">
          <span class="tag-bar-swatch" aria-hidden="true"></span>
          <Bookmark size={11} fill="var(--brand)" color="var(--brand)" strokeWidth={0} />
          {$t('commons.tagBar.legendFollowing')}
        </span>
        <span>{$t('commons.tagBar.legendRest')}</span>
      </p>
    {/if}
  {/if}
</nav>

<style>
  .tag-bar-row,
  .tag-bar-empty {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .tag-bar-empty {
    gap: 10px;
  }

  .tag-bar-row {
    position: relative;
    gap: 8px;
  }

  .tag-pill {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 30px;
    padding: 4px 12px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    cursor: pointer;
  }

  .tag-pill:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .tag-pill:focus-visible,
  .tag-bar-toggle:focus-visible,
  .tag-bar-cta:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .tag-pill.followed {
    border-color: var(--brand-line);
    background: var(--brand-soft);
    color: var(--text-primary);
  }

  .tag-pill.followed:hover {
    background: var(--bg-hover);
  }

  .tag-pill.followed :global(.topic-chip-label) {
    color: var(--text-primary);
  }

  .tag-pill.placeholder {
    border: 1.5px dashed var(--border);
    background: transparent;
    color: var(--text-muted);
    font-family: var(--font-mono-family);
    font-weight: 500;
    font-size: 0.8125rem;
    letter-spacing: 0;
  }

  .tag-pill.placeholder:hover {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--text-primary);
  }

  .tag-bar-toggle {
    border: none;
    background: transparent;
    color: var(--brand);
    font-size: 0.8125rem;
    font-weight: 700;
    padding: 4px 6px;
    border-radius: 6px;
    cursor: pointer;
  }

  .tag-bar-toggle:hover {
    background: var(--brand-soft);
  }

  .tag-bar-hint {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .tag-bar-cta {
    border: none;
    background: transparent;
    padding: 0;
    color: var(--brand);
    font-weight: 600;
    font-size: inherit;
    cursor: pointer;
  }

  .tag-bar-cta:hover {
    text-decoration: underline;
  }

  .tag-bar-legend {
    margin: 10px 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .tag-bar-legend-followed {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .tag-bar-swatch {
    width: 14px;
    height: 14px;
    border-radius: 999px;
    border: 1px solid var(--brand-line);
    background: var(--brand-soft);
  }
</style>
