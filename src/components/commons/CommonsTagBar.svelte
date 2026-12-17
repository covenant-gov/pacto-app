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
  let probeCount = $state(0);
  let hasMeasure = $state(false);
  let navEl = $state<HTMLElement | undefined>();
  let measureEl = $state<HTMLElement | undefined>();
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
  const hiddenCount = $derived(Math.max(0, items.length - fitCount));
  const probed = $derived(items.slice(0, probeCount));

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
        // Keep the last successful list.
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
      hasMeasure = true;
      return;
    }
    hasMeasure = false;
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
    if (expanded || items.length === 0 || !navEl || navEl.clientWidth === 0) return;
    const fits = async (count: number): Promise<boolean | null> => {
      probeCount = count;
      await tick();
      if (token !== measureToken || !measureEl || expanded) return null;
      return lineCount(measureEl) <= 2;
    };
    const allFit = await fits(items.length);
    if (allFit === null) return;
    if (allFit) {
      overflows = false;
      fitCount = items.length;
      hasMeasure = true;
      return;
    }
    let lo = 0;
    let hi = items.length - 1;
    let best = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const ok = await fits(mid);
      if (ok === null) return;
      if (ok) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (token !== measureToken || expanded) return;
    overflows = true;
    fitCount = best;
    hasMeasure = true;
  }

  function lineCount(root: HTMLElement): number {
    const tops = new Set<number>();
    for (const el of root.querySelectorAll<HTMLElement>('[data-measure-item]')) {
      tops.add(Math.round(el.offsetTop));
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
        aria-label={`#${$t('commons.tagBar.placeholder')}`}
        onclick={openCommonsBroadcastModalForTags}
      >
        <TopicChip slug={$t('commons.tagBar.placeholder')} />
      </button>
      <button type="button" class="tag-bar-cta" onclick={openCommonsBroadcastModalForTags}>
        {$t('commons.tagBar.placeholderCta')}
      </button>
    </div>
  {:else}
    <div class="tag-bar-row" class:is-measuring={!hasMeasure && !expanded}>
      {#each shown as item (item.slug)}
        <button
          type="button"
          class="tag-pill"
          class:followed={item.followed}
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
        <button type="button" class="tag-bar-toggle" aria-expanded={expanded} onclick={toggleExpanded}>
          {expanded
            ? $t('commons.tagBar.showLess')
            : $t('commons.tagBar.showAll', { values: { n: hiddenCount } })}
        </button>
      {/if}
    </div>
    <div class="tag-bar-measure" bind:this={measureEl} aria-hidden="true">
      {#each probed as item (item.slug)}
        <button type="button" tabindex={-1} class="tag-pill" class:followed={item.followed} data-measure-item>
          <TopicChip slug={item.slug} />
          {#if item.followed}
            <Bookmark size={11} fill="var(--brand)" color="var(--brand)" strokeWidth={0} />
          {/if}
        </button>
      {/each}
      <button type="button" tabindex={-1} class="tag-bar-toggle" data-measure-item>
        {$t('commons.tagBar.showAll', { values: { n: items.length } })}
      </button>
    </div>
  {/if}
</nav>

<style>
  .tag-bar {
    position: relative;
  }

  .tag-bar-row,
  .tag-bar-empty,
  .tag-bar-measure {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .tag-bar-measure {
    position: absolute;
    visibility: hidden;
    pointer-events: none;
    left: 0;
    right: 0;
    top: 0;
    height: 0;
    overflow: hidden;
    align-items: flex-start;
  }

  .tag-bar-row.is-measuring {
    max-height: calc((30px + 8px + 2px) * 2 + 8px);
    overflow: hidden;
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
  }

  .tag-pill.placeholder:hover {
    border-color: var(--brand);
    background: var(--brand-soft);
  }

  .tag-bar-toggle {
    border: none;
    background: transparent;
    color: var(--brand);
    font-family: inherit;
    font-size: 0.8125rem;
    font-weight: 700;
    line-height: 1.25;
    padding: 4px 6px;
    border-radius: 6px;
    cursor: pointer;
  }

  .tag-bar-toggle:hover {
    background: var(--brand-soft);
  }

  .tag-bar-cta {
    border: none;
    background: transparent;
    padding: 0;
    color: var(--brand);
    font-weight: 600;
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .tag-bar-cta:hover {
    text-decoration: underline;
  }
</style>
