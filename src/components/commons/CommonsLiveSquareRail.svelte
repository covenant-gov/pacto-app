<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import CommonsPersonalPanel from './CommonsPersonalPanel.svelte';
  import TopicChip from './TopicChip.svelte';
  import { fetchCommonsTrendingTags } from '../../lib/api/commons';
  import { commonsLists } from '../../lib/commons/commons-lists';

  interface Props {
    refreshKey?: number;
    onBroadcast?: () => void;
    onChanged?: () => void;
    onSelectTag?: (tag: string) => void;
    activeTags?: string[];
  }

  let {
    refreshKey = 0,
    onBroadcast = () => {},
    onChanged = () => {},
    onSelectTag = () => {},
    activeTags = [],
  }: Props = $props();

  let trending: string[] = $state([]);
  let loadingTrending = $state(true);

  const muted = $derived(new Set($commonsLists.mutedTags.map((t) => t.toLowerCase())));
  const followedTags = $derived($commonsLists.followedTags);

  const heatingTags = $derived(
    trending.filter((slug) => !muted.has(slug.toLowerCase()))
  );

  onMount(() => {
    void (async () => {
      loadingTrending = true;
      try {
        trending = await fetchCommonsTrendingTags();
      } catch {
        trending = [];
      } finally {
        loadingTrending = false;
      }
    })();
  });
</script>

<aside class="live-rail" aria-label={$t('commons.liveSquare.railAria')}>
  <section class="live-rail-section" aria-labelledby="live-your-broadcast">
    <h2 id="live-your-broadcast" class="live-rail-title">{$t('commons.liveSquare.yourBroadcast')}</h2>
    <CommonsPersonalPanel {refreshKey} {onBroadcast} {onChanged} />
  </section>

  <section class="live-rail-section" aria-labelledby="live-heating-up">
    <h2 id="live-heating-up" class="live-rail-title">{$t('commons.liveSquare.heatingUp')}</h2>
    {#if loadingTrending}
      <p class="live-rail-empty muted" role="status">{$t('commons.liveSquare.heatingLoading')}</p>
    {:else if heatingTags.length === 0}
      <p class="live-rail-empty muted" role="status">{$t('commons.liveSquare.heatingEmpty')}</p>
    {:else}
      <ul class="live-heating-list" role="list">
        {#each heatingTags as slug (slug)}
          <li>
            <button
              type="button"
              class="live-heating-chip"
              class:active={activeTags.includes(slug)}
              class:followed={followedTags.includes(slug)}
              aria-pressed={activeTags.includes(slug)}
              onclick={() => onSelectTag(slug)}
            >
              <TopicChip {slug} />
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</aside>

<style>
  .live-rail {
    display: flex;
    flex-direction: column;
    gap: 20px;
    min-width: 0;
  }

  .live-rail-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .live-rail-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .live-rail-empty {
    margin: 0;
    font-size: 0.8125rem;
  }

  .live-heating-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .live-heating-chip {
    display: inline-flex;
    align-items: center;
    padding: 4px 12px;
    min-height: 30px;
    border: 1px solid var(--border-subtle);
    border-radius: 999px;
    background: var(--bg-elevated);
    cursor: pointer;
  }

  .live-heating-chip:hover {
    background: var(--bg-hover);
  }

  .live-heating-chip.followed {
    border-color: var(--brand-line);
    background: var(--brand-soft);
  }

  .live-heating-chip.followed:hover {
    background: var(--bg-hover);
  }

  .live-heating-chip.followed :global(.topic-chip-label) {
    color: var(--text-primary);
  }

  .live-heating-chip.active {
    border-color: var(--brand);
    box-shadow: inset 0 0 0 1px var(--brand);
  }

  .muted {
    color: var(--text-muted);
  }
</style>
