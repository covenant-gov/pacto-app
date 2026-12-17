<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import CommonsTagMenu from './CommonsTagMenu.svelte';
  import TopicChip from './TopicChip.svelte';
  import MoreActionsMenu from '../ui/MoreActionsMenu.svelte';
  import { isReservedCommonsTag, normalizeCommonsTag } from '../../lib/commons/tags';
  import { appConfig } from '../../stores/app-config';
  import { fetchCommonsTrendingTags } from '../../lib/api/commons';
  import { commonsLists, setCommonsTagFollowed, setCommonsTagMuted } from '../../lib/commons/commons-lists';

  interface Props {
    selected?: string[];
    maxTags?: number;
    disabled?: boolean;
    placeholder?: string;
  }

  let {
    selected = $bindable([]),
    maxTags = undefined,
    disabled = false,
    placeholder = $t('commons.tagPicker.searchPlaceholder'),
  }: Props = $props();

  let query = $state('');
  let listOpen = $state(false);
  let categoryBrowse = $state(false);
  let container: HTMLDivElement;
  let tagInput = $state<HTMLInputElement | undefined>();
  let blurCloseTimer: ReturnType<typeof setTimeout> | null = null;
  let trending: string[] = $state([]);

  const resolvedMaxTags = $derived(maxTags ?? $appConfig.commonsMaxTags);
  const atMax = $derived(selected.length >= resolvedMaxTags);
  const q = $derived(query.trim().toLowerCase());
  const activeSet = $derived(new Set(selected));
  const muted = $derived(new Set($commonsLists.mutedTags));
  const followed = $derived($commonsLists.followedTags);

  const suggestions = $derived.by(() => {
    const seen = new Set<string>();
    const out: { slug: string; title: string }[] = [];
    for (const slug of [...followed, ...trending]) {
      if (seen.has(slug) || muted.has(slug) || isReservedCommonsTag(slug)) continue;
      seen.add(slug);
      out.push({ slug, title: slug });
    }
    return out;
  });
  const flatMatches = $derived(
    suggestions.filter((leaf) => {
      if (!q) return true;
      return leaf.title.toLowerCase().includes(q) || leaf.slug.includes(q);
    })
  );

  const customSlug = $derived.by(() => {
    const normalized = normalizeCommonsTag(query);
    if (!normalized || isReservedCommonsTag(normalized)) return null;
    if (selected.includes(normalized)) return null;
    if (suggestions.some((leaf) => leaf.slug === normalized)) return null;
    return normalized;
  });

  function selectTag(tag: string) {
    const normalized = normalizeCommonsTag(tag);
    if (!normalized || isReservedCommonsTag(normalized)) return;
    if (selected.includes(normalized)) {
      selected = selected.filter((item) => item !== normalized);
      return;
    }
    if (atMax) return;
    selected = [...selected, normalized];
    query = '';
  }

  function removeTag(tag: string) {
    selected = selected.filter((item) => item !== tag);
  }

  function openCategoryBrowse() {
    categoryBrowse = true;
    listOpen = false;
    query = '';
  }

  function closeCategoryBrowse() {
    categoryBrowse = false;
  }

  function openFlatList() {
    if (blurCloseTimer) {
      clearTimeout(blurCloseTimer);
      blurCloseTimer = null;
    }
    listOpen = true;
  }

  function scheduleCloseFlatList() {
    if (blurCloseTimer) clearTimeout(blurCloseTimer);
    blurCloseTimer = setTimeout(() => {
      listOpen = false;
      blurCloseTimer = null;
    }, 150);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (categoryBrowse) {
        closeCategoryBrowse();
        return;
      }
      if (listOpen) {
        listOpen = false;
        return;
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (customSlug) {
        selectTag(customSlug);
        return;
      }
      const unselected = flatMatches.filter((m) => !selected.includes(m.slug));
      if (unselected.length === 1) selectTag(unselected[0].slug);
    }
  }

  onMount(() => {
    void fetchCommonsTrendingTags()
      .then((rows) => {
        trending = rows.filter((slug) => !isReservedCommonsTag(slug));
      })
      .catch(() => {
        trending = [];
      });
    function onDocMouseDown(e: MouseEvent) {
      if (categoryBrowse) return;
      if (container && !container.contains(e.target as Node)) {
        listOpen = false;
      }
    }
    document.addEventListener('mousedown', onDocMouseDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      if (blurCloseTimer) clearTimeout(blurCloseTimer);
    };
  });

  const showFlatList = $derived(!categoryBrowse && listOpen);

  export function focusInput(): void {
    categoryBrowse = false;
    void tick().then(() => {
      listOpen = true;
      tagInput?.focus();
    });
  }
</script>

<div class="tag-picker" bind:this={container}>
  {#if selected.length > 0}
    <ul class="tag-picker-chips" role="list">
      {#each selected as tag (tag)}
        <li class:followed={followed.includes(tag)}>
          <TopicChip slug={tag} />
          <MoreActionsMenu
            ariaLabel={$t('commons.lists.tagActionsAria', { values: { tag } })}
            disabled={disabled}
            items={[
              {
                id: followed.includes(tag) ? 'unfollow' : 'follow',
                label: followed.includes(tag) ? $t('commons.lists.unfollow') : $t('commons.lists.follow'),
                onSelect: () => void setCommonsTagFollowed(tag, !followed.includes(tag)),
              },
              {
                id: 'mute',
                label: $t('commons.lists.mute'),
                onSelect: () => void setCommonsTagMuted(tag, true),
              },
            ]}
          />
          <button
            type="button"
            class="tag-picker-chip-remove"
            aria-label={$t('commons.tagPicker.removeTagAria', { values: { tag } })}
            onclick={() => removeTag(tag)}
            {disabled}
          >
            ×
          </button>
        </li>
      {/each}
    </ul>
  {/if}

  <div class="tag-picker-field" class:tag-picker-field-category={categoryBrowse}>
    {#if !categoryBrowse}
      <input
        type="text"
        class="tag-picker-input"
        {placeholder}
        bind:this={tagInput}
        bind:value={query}
        onfocus={openFlatList}
        onblur={scheduleCloseFlatList}
        oninput={openFlatList}
        onkeydown={handleKeydown}
        {disabled}
        role="combobox"
        aria-controls="commons-tag-picker-flat-list"
        aria-autocomplete="list"
        aria-expanded={listOpen}
      />
    {/if}
    <button
      type="button"
      class="tag-picker-toggle"
      aria-label={categoryBrowse ? $t('commons.tagPicker.backToSearch') : $t('commons.tagPicker.browseByCategory')}
      aria-expanded={categoryBrowse}
      onclick={() => (categoryBrowse ? closeCategoryBrowse() : openCategoryBrowse())}
      {disabled}
    >
      {categoryBrowse ? '–' : '+'}
    </button>
  </div>

  {#if atMax}
    <p class="tag-picker-hint">{$t('commons.tagPicker.maxTagsHint', { values: { maxTags: resolvedMaxTags } })}</p>
  {/if}

  {#if categoryBrowse}
    <div class="tag-picker-menu" id="commons-tag-picker-category-menu">
      <CommonsTagMenu compact activeTags={selected} onToggleTag={selectTag} />
    </div>
  {:else if showFlatList}
    <div
      class="tag-picker-menu"
      id="commons-tag-picker-flat-list"
      role="listbox"
      tabindex="-1"
      onmousedown={(e) => e.preventDefault()}
    >
      {#if customSlug && !atMax}
        <button
          type="button"
          class="tag-picker-custom"
          role="option"
          aria-selected="false"
          onmousedown={(e) => { e.preventDefault(); selectTag(customSlug); }}
        >
          {$t('commons.tagPicker.useCustom', { values: { tag: customSlug } })}
        </button>
      {/if}
      {#if flatMatches.length === 0 && !customSlug}
        <p class="tag-picker-empty">{$t('commons.tagPicker.noMatches', { values: { query } })}</p>
      {:else if flatMatches.length > 0}
        <ul class="tag-picker-flat" role="list">
          {#each flatMatches as leaf (leaf.slug)}
            <li>
              <button
                type="button"
                class="tag-picker-flat-item"
                class:is-selected={activeSet.has(leaf.slug)}
                role="option"
                aria-selected={activeSet.has(leaf.slug)}
                disabled={atMax && !activeSet.has(leaf.slug)}
                onmousedown={(e) => { e.preventDefault(); selectTag(leaf.slug); }}
              >
                <span class="tag-picker-flat-title">{leaf.title}</span>
                <span class="tag-picker-flat-tag">#{leaf.slug}</span>
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}
</div>

<style>
  .tag-picker {
    position: relative;
    margin-bottom: 12px;
  }

  .tag-picker-chips {
    list-style: none;
    margin: 0 0 8px;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .tag-picker-chips li {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 12px;
    min-height: 30px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
  }

  .tag-picker-chips li:hover {
    background: var(--bg-hover);
  }

  .tag-picker-chips li.followed {
    border-color: var(--brand-line);
    background: var(--brand-soft);
  }

  .tag-picker-chips li.followed:hover {
    background: var(--bg-hover);
  }

  .tag-picker-chips li.followed :global(.topic-chip-label) {
    color: var(--text-primary);
  }

  .tag-picker-chip-remove {
    border: none;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 1rem;
    line-height: 1;
    padding: 0 2px;
  }

  .tag-picker-field {
    display: flex;
    gap: 8px;
  }

  .tag-picker-field-category {
    justify-content: flex-end;
    min-height: 36px;
  }

  .tag-picker-input {
    flex: 1;
    box-sizing: border-box;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.875rem;
    line-height: 1.35;
  }

  .tag-picker-toggle {
    flex-shrink: 0;
    width: 36px;
    height: 36px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-panel);
    color: var(--text-secondary);
    font-size: 1rem;
    line-height: 1;
    cursor: pointer;
  }

  .tag-picker-toggle:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .tag-picker-hint {
    margin: 6px 0 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .tag-picker-menu {
    margin-top: 6px;
    max-height: 220px;
    overflow-y: auto;
    border-radius: 8px;
    font-size: 0.875rem;
  }

  .tag-picker-empty,
  .tag-picker-custom {
    margin: 0;
    padding: 10px 12px;
    font-size: 0.8125rem;
    width: 100%;
    text-align: left;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
    color: var(--text-primary);
  }

  .tag-picker-empty {
    color: var(--text-muted);
  }

  .tag-picker-custom {
    cursor: pointer;
    color: var(--text-primary);
    margin-bottom: 4px;
  }

  .tag-picker-custom:hover {
    background: var(--bg-hover);
  }

  .tag-picker-flat {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
  }

  .tag-picker-flat-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    padding: 8px 12px;
    border: none;
    border-bottom: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--text-primary);
    font-size: 0.8125rem;
    text-align: left;
    cursor: pointer;
  }

  .tag-picker-flat li:last-child .tag-picker-flat-item {
    border-bottom: none;
  }

  .tag-picker-flat-item:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .tag-picker-flat-item.is-selected {
    background: color-mix(in srgb, var(--brand) 12%, transparent);
  }

  .tag-picker-flat-item:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .tag-picker-flat-title {
    font-weight: 500;
  }

  .tag-picker-flat-tag {
    font-size: 0.6875rem;
    color: var(--text-muted);
    text-transform: lowercase;
  }
</style>
