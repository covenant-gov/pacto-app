<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { t } from 'svelte-i18n';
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
  let container: HTMLDivElement;
  let tagInput = $state<HTMLInputElement | undefined>();
  let blurCloseTimer: ReturnType<typeof setTimeout> | null = null;
  let trending: string[] = $state([]);

  const resolvedMaxTags = $derived(maxTags ?? $appConfig.commonsMaxTags);
  const atMax = $derived(selected.length >= resolvedMaxTags);
  const q = $derived(query.trim().toLowerCase().replace(/^#+/, ''));
  const muted = $derived(new Set($commonsLists.mutedTags));
  const followed = $derived($commonsLists.followedTags);
  const followedSet = $derived(new Set(followed.map((slug) => slug.toLowerCase())));
  const normalizedQuery = $derived(normalizeCommonsTag(query));

  function matchesQuery(slug: string): boolean {
    if (!q) return true;
    return slug.toLowerCase().includes(q);
  }

  const followedMatches = $derived(
    followed.filter((slug) => !muted.has(slug) && matchesQuery(slug))
  );
  const heatingMatches = $derived(
    trending.filter(
      (slug) =>
        !muted.has(slug) &&
        !followedSet.has(slug.toLowerCase()) &&
        !isReservedCommonsTag(slug) &&
        matchesQuery(slug)
    )
  );
  const suggestionSlugs = $derived(
    new Set([...followedMatches, ...heatingMatches].map((slug) => slug.toLowerCase()))
  );
  const customSlug = $derived.by(() => {
    if (!normalizedQuery || isReservedCommonsTag(normalizedQuery)) return null;
    if (selected.includes(normalizedQuery)) return null;
    if (suggestionSlugs.has(normalizedQuery)) return null;
    return normalizedQuery;
  });
  const queryInvalid = $derived(
    query.trim().length > 0 && (normalizedQuery === null || isReservedCommonsTag(normalizedQuery ?? ''))
  );
  const showEmptyNote = $derived(followed.length === 0 && trending.length === 0 && query.trim() === '');
  const unselectedMatches = $derived(
    [...followedMatches, ...heatingMatches].filter((slug) => !selected.includes(slug))
  );
  const showMenu = $derived(
    listOpen &&
      !atMax &&
      (customSlug !== null ||
        queryInvalid ||
        followedMatches.length > 0 ||
        heatingMatches.length > 0 ||
        showEmptyNote)
  );

  function addTag(tag: string) {
    const normalized = normalizeCommonsTag(tag);
    if (!normalized || isReservedCommonsTag(normalized) || selected.includes(normalized) || atMax) return;
    selected = [...selected, normalized];
    query = '';
  }

  function toggleTag(tag: string) {
    const normalized = normalizeCommonsTag(tag);
    if (!normalized || isReservedCommonsTag(normalized)) return;
    if (selected.includes(normalized)) {
      selected = selected.filter((item) => item !== normalized);
      return;
    }
    addTag(normalized);
  }

  function removeTag(tag: string) {
    selected = selected.filter((item) => item !== tag);
  }

  function openList() {
    if (atMax) {
      listOpen = false;
      return;
    }
    if (blurCloseTimer) {
      clearTimeout(blurCloseTimer);
      blurCloseTimer = null;
    }
    listOpen = true;
  }

  function scheduleCloseList() {
    if (blurCloseTimer) clearTimeout(blurCloseTimer);
    blurCloseTimer = setTimeout(() => {
      listOpen = false;
      blurCloseTimer = null;
    }, 150);
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (listOpen) listOpen = false;
      return;
    }
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (customSlug) {
        addTag(customSlug);
        return;
      }
      if (q && unselectedMatches.length === 1) addTag(unselectedMatches[0]);
      return;
    }
    if (e.key === 'Backspace' && query === '' && selected.length > 0) {
      e.preventDefault();
      selected = selected.slice(0, -1);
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

  export function focusInput(): void {
    void tick().then(() => {
      tagInput?.focus();
      if (!atMax) listOpen = true;
    });
  }
</script>

{#snippet tagGroup(title: string, slugs: string[])}
  {#if slugs.length > 0}
    <p class="tag-picker-group">{title}</p>
    <ul class="tag-picker-flat" role="presentation">
      {#each slugs as slug (slug)}
        <li>
          <button
            type="button"
            class="tag-picker-flat-item"
            class:is-selected={selected.includes(slug)}
            role="option"
            aria-selected={selected.includes(slug)}
            onmousedown={(e) => {
              e.preventDefault();
              toggleTag(slug);
            }}
          >
            #{slug}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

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

  <input
    type="text"
    class="tag-picker-input"
    {placeholder}
    bind:this={tagInput}
    bind:value={query}
    onfocus={openList}
    onblur={scheduleCloseList}
    oninput={openList}
    onkeydown={handleKeydown}
    {disabled}
    role="combobox"
    aria-controls="commons-tag-picker-list"
    aria-autocomplete="list"
    aria-expanded={showMenu}
  />

  <p class="tag-picker-hint">
    {#if atMax}
      {$t('commons.tagPicker.maxTagsHint', { values: { maxTags: resolvedMaxTags } })}
    {:else}
      {$t('commons.tagPicker.hint')}
    {/if}
  </p>

  {#if showMenu}
    <div
      class="tag-picker-menu"
      id="commons-tag-picker-list"
      role="listbox"
      tabindex="-1"
      onmousedown={(e) => e.preventDefault()}
    >
      {#if customSlug}
        <button
          type="button"
          class="tag-picker-custom"
          role="option"
          aria-selected="false"
          onmousedown={(e) => {
            e.preventDefault();
            addTag(customSlug);
          }}
        >
          <span>{$t('commons.tagPicker.useCustom', { values: { tag: customSlug } })}</span>
          <span class="tag-picker-new-label">{$t('commons.tagPicker.newTag')}</span>
        </button>
      {/if}
      {#if queryInvalid}
        <p class="tag-picker-invalid">{$t('commons.tagPicker.invalid')}</p>
      {/if}
      {@render tagGroup($t('commons.tagPicker.followedGroup'), followedMatches)}
      {@render tagGroup($t('commons.tagPicker.trendingGroup'), heatingMatches)}
      {#if showEmptyNote}
        <p class="tag-picker-empty">{$t('commons.tagPicker.emptySuggestions')}</p>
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

  .tag-picker-input {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.875rem;
    line-height: 1.35;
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
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-panel);
    font-size: 0.875rem;
  }

  .tag-picker-invalid,
  .tag-picker-empty,
  .tag-picker-custom {
    margin: 0;
    padding: 8px 10px;
    font-size: 0.8125rem;
  }

  .tag-picker-invalid {
    padding: 6px 10px;
    font-size: 0.75rem;
    color: var(--danger);
  }

  .tag-picker-empty {
    line-height: 1.25rem;
    color: var(--text-muted);
  }

  .tag-picker-custom {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    border: none;
    background: var(--bg-hover);
    color: var(--text-primary);
    font-size: 0.8125rem;
    font-weight: 700;
    text-align: left;
    cursor: pointer;
  }

  .tag-picker-new-label {
    margin-left: auto;
    font-weight: 500;
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .tag-picker-group {
    margin: 0;
    padding: 8px 10px 4px;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    line-height: 1rem;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .tag-picker-flat {
    list-style: none;
    margin: 0;
    padding: 0;
  }

  .tag-picker-flat-item {
    display: flex;
    align-items: center;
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

  .tag-picker-flat-item:hover {
    background: var(--bg-hover);
  }

  .tag-picker-flat-item.is-selected {
    background: color-mix(in srgb, var(--brand) 12%, transparent);
  }
</style>
