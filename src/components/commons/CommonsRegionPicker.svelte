<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import {
    REGION_ENTRIES,
    ancestry,
    children,
    countryHasSubdivisions,
    displayName,
    resolveRegion,
    type RegionEntry,
  } from '../../lib/commons/regions';

  interface Props {
    value?: string | null;
    disabled?: boolean;
    /** When true, a country with subdivisions cannot be the committed value. */
    strictLevels?: boolean;
    placeholder?: string;
    onCommit?: (code: string | null) => void;
  }

  let {
    value = $bindable(null),
    disabled = false,
    strictLevels = true,
    placeholder = $t('commons.region.searchPlaceholder'),
    onCommit = undefined,
  }: Props = $props();

  let query = $state('');
  let listOpen = $state(false);
  let drillCountry = $state<string | null>(null);
  let blurCloseTimer: ReturnType<typeof setTimeout> | null = null;

  const lang = $derived(($locale ?? 'en').toString());
  const liveCountries = $derived(
    REGION_ENTRIES.filter((r) => r.level === 'country' && !r.deprecated)
  );

  const selected = $derived(value ? resolveRegion(value) : undefined);
  const chain = $derived(selected ? ancestry(selected.code) : []);
  const country = $derived(
    chain.find((r) => r.level === 'country') ??
      (drillCountry ? resolveRegion(drillCountry) ?? null : null)
  );
  const subdivision = $derived(chain.find((r) => r.level === 'subdivision') ?? null);

  const subdivisionOptions = $derived(country ? children(country.code).filter((r) => r.level === 'subdivision') : []);
  const metroOptions = $derived(
    subdivision
      ? children(subdivision.code).filter((r) => r.level === 'metro')
      : country && !countryHasSubdivisions(country.code)
        ? children(country.code).filter((r) => r.level === 'metro')
        : []
  );

  const q = $derived(query.trim().toLowerCase());
  const searchHits = $derived.by(() => {
    if (!q) return [] as RegionEntry[];
    return REGION_ENTRIES.filter((r) => {
      if (r.deprecated) return false;
      const name = displayName(r.code, lang).toLowerCase();
      return name.includes(q) || r.code.includes(q);
    }).slice(0, 40);
  });

  function commit(code: string | null) {
    const live = code ? resolveRegion(code) : undefined;
    if (!live) {
      value = null;
      onCommit?.(null);
      return;
    }
    if (strictLevels && live.level === 'country' && countryHasSubdivisions(live.code)) {
      value = null;
      return;
    }
    value = live.code;
    onCommit?.(live.code);
  }

  function pick(row: RegionEntry) {
    if (row.level === 'country' && countryHasSubdivisions(row.code) && strictLevels) {
      drillCountry = row.code;
      value = null;
      query = '';
      listOpen = true;
      return;
    }
    if (row.level === 'country') drillCountry = row.code;
    commit(row.code);
    query = '';
    listOpen = row.level !== 'metro';
  }

  function clear() {
    value = null;
    drillCountry = null;
    query = '';
    onCommit?.(null);
  }

  function openList() {
    listOpen = true;
  }

  function scheduleClose() {
    blurCloseTimer = setTimeout(() => {
      listOpen = false;
    }, 120);
  }

  function cancelClose() {
    if (blurCloseTimer) {
      clearTimeout(blurCloseTimer);
      blurCloseTimer = null;
    }
  }
</script>

<div class="region-picker">
  <div class="region-picker-row">
    <input
      type="text"
      class="region-picker-input"
      {placeholder}
      bind:value={query}
      onfocus={openList}
      onblur={scheduleClose}
      oninput={openList}
      {disabled}
      role="combobox"
      aria-expanded={listOpen}
      aria-autocomplete="list"
      aria-controls="commons-region-picker-list"
    />
    {#if value}
      <button type="button" class="region-picker-clear" onclick={clear} {disabled} aria-label={$t('commons.region.clearAria')}>
        ×
      </button>
    {/if}
  </div>

  {#if selected}
    <p class="region-picker-selected">{displayName(selected.code, lang)}</p>
  {/if}

  {#if listOpen && !disabled}
    <div
      class="region-picker-menu"
      id="commons-region-picker-list"
      role="listbox"
      tabindex="-1"
      onmousedown={(e) => e.preventDefault()}
      onfocusin={cancelClose}
    >
      {#if q}
        {#if searchHits.length === 0}
          <p class="region-picker-empty">{$t('commons.region.noMatches', { values: { query } })}</p>
        {:else}
          <ul class="region-picker-flat" role="list">
            {#each searchHits as row (row.code)}
              <li>
                <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === row.code} onclick={() => pick(row)}>
                  {displayName(row.code, lang)}
                </button>
              </li>
            {/each}
          </ul>
        {/if}
      {:else if !country}
        <ul class="region-picker-flat" role="list">
          {#each liveCountries as row (row.code)}
            <li>
              <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === row.code} onclick={() => pick(row)}>
                {displayName(row.code, lang)}
              </button>
            </li>
          {/each}
        </ul>
      {:else if countryHasSubdivisions(country.code) && !subdivision}
        <ul class="region-picker-flat" role="list">
          {#each subdivisionOptions as row (row.code)}
            <li>
              <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === row.code} onclick={() => pick(row)}>
                {displayName(row.code, lang)}
              </button>
            </li>
          {/each}
        </ul>
      {:else if country}
        {#if !strictLevels || !countryHasSubdivisions(country.code)}
          <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === country.code} onclick={() => commit(country.code)}>
            {displayName(country.code, lang)}
          </button>
        {/if}
        {#if subdivision}
          <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === subdivision.code} onclick={() => commit(subdivision.code)}>
            {displayName(subdivision.code, lang)}
          </button>
        {/if}
        {#each metroOptions as row (row.code)}
          <button type="button" class="region-picker-item" role="option" aria-selected={selected?.code === row.code} onclick={() => pick(row)}>
            {displayName(row.code, lang)}
          </button>
        {/each}
      {/if}
    </div>
  {/if}
</div>

<style>
  .region-picker {
    position: relative;
  }

  .region-picker-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .region-picker-input {
    flex: 1;
    min-width: 0;
    background: var(--bg-input);
    color: var(--text-primary);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    padding: 8px 10px;
    font-size: 0.9375rem;
  }

  .region-picker-clear {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    cursor: pointer;
    font-size: 1.1rem;
    line-height: 1;
    padding: 4px 8px;
  }

  .region-picker-selected {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .region-picker-menu {
    position: absolute;
    z-index: 20;
    left: 0;
    right: 0;
    margin-top: 4px;
    max-height: 240px;
    overflow: auto;
    background: var(--bg-elevated);
    border: 1px solid var(--border);
    border-radius: var(--radius);
  }

  .region-picker-flat {
    list-style: none;
    margin: 0;
    padding: 4px 0;
  }

  .region-picker-item {
    display: block;
    width: 100%;
    text-align: left;
    border: none;
    background: transparent;
    color: var(--text-primary);
    padding: 8px 12px;
    font-size: 0.875rem;
    cursor: pointer;
  }

  .region-picker-item:hover {
    background: var(--bg-hover);
  }

  .region-picker-empty {
    margin: 0;
    padding: 10px 12px;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }
</style>
