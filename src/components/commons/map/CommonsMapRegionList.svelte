<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import type { RegionCountRow } from '../../../lib/commons/map/region-counts';
  import { displayName } from '../../../lib/commons/regions';

  interface Props {
    circles: RegionCountRow[];
    focusCode: string | null;
    onSelect: (code: string) => void;
  }

  let { circles, focusCode, onSelect }: Props = $props();
</script>

<section class="region-list" aria-labelledby="commons-map-region-list-heading">
  <h2 id="commons-map-region-list-heading" class="region-list-title">
    {$t(focusCode ? 'commons.map.regionsInFocus' : 'commons.map.regionsWorld')}
  </h2>

  {#if circles.length === 0}
    <p class="region-list-empty" role="status">{$t('commons.map.noRegions')}</p>
  {:else}
    <ul class="region-list-ul" role="list">
      {#each circles as row (row.region.code)}
        <li>
          <button
            type="button"
            class="region-list-item"
            aria-current={focusCode === row.region.code ? 'true' : undefined}
            onclick={() => onSelect(row.region.code)}
          >
            <span class="region-list-name">{displayName(row.region.code, $locale ?? 'en')}</span>
            <span class="region-list-count">{row.count}</span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .region-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .region-list-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .region-list-empty {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .region-list-ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .region-list-item {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid transparent;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }

  .region-list-item:hover {
    background: var(--bg-hover);
  }

  .region-list-item:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .region-list-item[aria-current='true'] {
    border-color: var(--brand-line, var(--brand));
    background: var(--brand-soft);
  }

  .region-list-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .region-list-count {
    flex-shrink: 0;
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
</style>
