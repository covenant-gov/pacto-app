<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import SettingsCollapsibleSection from './SettingsCollapsibleSection.svelte';
  import { showToast } from '../../stores/toast';
  import {
    commonsHiddenRevision,
    getHiddenCommonsBroadcasts,
    getHiddenCommonsCategoryIds,
    unhideCommonsBroadcast,
    unhideCommonsCategory,
  } from '../../lib/commons/commons-hidden';
  import { getLocalizedTopicGroup } from '../../lib/topics/topics';
  import CommonsTagPicker from '../commons/CommonsTagPicker.svelte';
  import CommonsRegionPicker from '../commons/CommonsRegionPicker.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import MoreActionsMenu from '../ui/MoreActionsMenu.svelte';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import {
    commonsLists,
    removeCommonsBundle,
    saveCommonsBundle,
    setCommonsRegionFollowed,
    setCommonsTagMuted,
  } from '../../lib/commons/commons-lists';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import { activeFollowedRegions } from '../../lib/commons/followed-regions';
  import { displayName } from '../../lib/commons/regions';

  const hiddenBroadcasts = $derived.by(() => {
    $commonsHiddenRevision;
    return getHiddenCommonsBroadcasts();
  });

  interface HiddenCategoryRow {
    id: string;
    title: string;
  }

  const followedRegions = $derived(activeFollowedRegions($commonsLists.followedRegions));

  const hiddenCategories = $derived.by(() => {
    $commonsHiddenRevision;
    const rows: HiddenCategoryRow[] = [];
    for (const id of getHiddenCommonsCategoryIds()) {
      const category = getLocalizedTopicGroup($t, id);
      if (category) rows.push({ id, title: category.title });
    }
    return rows;
  });

  function handleUnhideBroadcast(eventId: string, title: string) {
    unhideCommonsBroadcast(eventId);
    showToast($t('commons.hiddenSection.unhideToast', { values: { title } }));
  }

  function handleUnhideCategory(categoryId: string, title: string) {
    unhideCommonsCategory(categoryId);
    showToast($t('commons.hiddenSection.unhideToast', { values: { title } }));
  }

  function persistRegion(code: string | null) {
    commonsMyRegion.set(code);
  }

  let bundleTitle = $state('');
  let bundleTags: string[] = $state([]);
  let editingBundleId = $state<string | null>(null);

  function bundleIdFromTitle(title: string): string {
    return title
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32);
  }

  async function handleSaveBundle() {
    const title = bundleTitle.trim();
    const id = editingBundleId ?? bundleIdFromTitle(title);
    if (!title || !id) return;
    await saveCommonsBundle(id, title, bundleTags);
    bundleTitle = '';
    bundleTags = [];
    editingBundleId = null;
  }

  function startEditBundle(id: string, title: string, tags: string[]) {
    editingBundleId = id;
    bundleTitle = title;
    bundleTags = [...tags];
  }

  function openBundle(tags: string[]) {
    openCommonsArea('broadcasts', { tags, tagMatch: 'or' });
  }
</script>

<SettingsCollapsibleSection sectionId="settings-commons" title={$t('settings.commonsSettingsTitle')}>
  <div class="hidden-commons-settings">
    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.hiddenSection.regionTitle')}</h3>
      <span class="hidden-commons-region-label">
        {$t('commons.region.label')}
        <InfoTip text={$t('commons.region.publicTip')} ariaLabel={$t('commons.region.publicTipAria')} />
      </span>
      <CommonsRegionPicker value={$commonsMyRegion} onCommit={persistRegion} />
    </div>

    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.follow.settingsTitle')}</h3>
      {#if followedRegions.length === 0}
        <p class="hidden-commons-empty">{$t('commons.follow.settingsEmpty')}</p>
      {:else}
        <ul class="hidden-commons-list" role="list">
          {#each followedRegions as row (row.code)}
            {@const title = displayName(row.code, $locale ?? 'en')}
            <li class="hidden-commons-row">
              <span class="hidden-commons-title">{title}</span>
              <MoreActionsMenu
                ariaLabel={$t('commons.follow.actionsAria', { values: { region: title } })}
                items={[
                  {
                    id: 'open',
                    label: $t('commons.follow.openMap'),
                    onSelect: () => openCommonsArea('map', { regionCode: row.code }),
                  },
                  {
                    id: 'unfollow',
                    label: $t('commons.follow.unfollow'),
                    onSelect: () => void setCommonsRegionFollowed(row.code, false),
                  },
                ]}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.hiddenSection.categoriesTitle')}</h3>
      {#if hiddenCategories.length === 0}
        <p class="hidden-commons-empty">{$t('commons.hiddenSection.emptyCategories')}</p>
      {:else}
        <ul class="hidden-commons-list" role="list">
          {#each hiddenCategories as row (row.id)}
            <li class="hidden-commons-row">
              <span class="hidden-commons-title">{row.title}</span>
              <button
                type="button"
                class="hidden-commons-unhide"
                aria-label={$t('commons.hiddenSection.unhideAria', { values: { title: row.title } })}
                onclick={() => handleUnhideCategory(row.id, row.title)}
              >
                {$t('commons.hiddenSection.unhide')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.hiddenSection.mutedTitle')}</h3>
      {#if $commonsLists.mutedTags.length === 0}
        <p class="hidden-commons-empty">{$t('commons.hiddenSection.emptyMuted')}</p>
      {:else}
        <ul class="hidden-commons-list" role="list">
          {#each $commonsLists.mutedTags as tag (tag)}
            <li class="hidden-commons-row">
              <span class="hidden-commons-title">#{tag}</span>
              <button
                type="button"
                class="hidden-commons-unhide"
                aria-label={$t('commons.hiddenSection.unmuteAria', { values: { tag } })}
                onclick={() => void setCommonsTagMuted(tag, false)}
              >
                {$t('commons.hiddenSection.unmute')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.lists.bundlesTitle')}</h3>
      <label class="hidden-commons-bundle-label" for="commons-bundle-title">{$t('commons.lists.bundleName')}</label>
      <input
        id="commons-bundle-title"
        class="hidden-commons-bundle-input"
        type="text"
        bind:value={bundleTitle}
      />
      <CommonsTagPicker bind:selected={bundleTags} />
      <button
        type="button"
        class="hidden-commons-unhide"
        disabled={!bundleTitle.trim() || bundleTags.length === 0}
        onclick={() => void handleSaveBundle()}
      >
        {editingBundleId ? $t('commons.lists.saveBundle') : $t('commons.lists.createBundle')}
      </button>
      {#if $commonsLists.bundles.length === 0}
        <p class="hidden-commons-empty">{$t('commons.lists.emptyBundles')}</p>
      {:else}
        <ul class="hidden-commons-list" role="list">
          {#each $commonsLists.bundles as bundle (bundle.id)}
            <li class="hidden-commons-row">
              <button
                type="button"
                class="hidden-commons-bundle-open"
                aria-label={$t('commons.lists.openBundleAria', { values: { title: bundle.title } })}
                onclick={() => openBundle(bundle.tags)}
              >
                {bundle.title}
              </button>
              <MoreActionsMenu
                ariaLabel={$t('commons.lists.bundleActionsAria', { values: { title: bundle.title } })}
                items={[
                  {
                    id: 'rename',
                    label: $t('commons.lists.renameBundle'),
                    onSelect: () => startEditBundle(bundle.id, bundle.title, bundle.tags),
                  },
                  {
                    id: 'delete',
                    label: $t('commons.lists.deleteBundle'),
                    onSelect: () => void removeCommonsBundle(bundle.id),
                  },
                ]}
              />
            </li>
          {/each}
        </ul>
      {/if}
    </div>

    <div class="hidden-commons-group">
      <h3 class="hidden-commons-subheading">{$t('commons.hiddenSection.broadcastsTitle')}</h3>
      {#if hiddenBroadcasts.length === 0}
        <p class="hidden-commons-empty">{$t('commons.hiddenSection.emptyBroadcasts')}</p>
      {:else}
        <ul class="hidden-commons-list" role="list">
          {#each hiddenBroadcasts as record (record.eventId)}
            <li class="hidden-commons-row">
              <span class="hidden-commons-broadcast">
                <span class="hidden-commons-title">{record.title}</span>
                <span class="hidden-commons-subtitle">{record.subtitle}</span>
              </span>
              <button
                type="button"
                class="hidden-commons-unhide"
                aria-label={$t('commons.hiddenSection.unhideAria', { values: { title: record.title } })}
                onclick={() => handleUnhideBroadcast(record.eventId, record.title)}
              >
                {$t('commons.hiddenSection.unhide')}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </div>
</SettingsCollapsibleSection>

<style>
  .hidden-commons-settings {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .hidden-commons-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hidden-commons-subheading {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .hidden-commons-region-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .hidden-commons-empty {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .hidden-commons-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hidden-commons-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 8px 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-panel);
  }

  .hidden-commons-broadcast {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .hidden-commons-title {
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hidden-commons-subtitle {
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .hidden-commons-unhide {
    flex-shrink: 0;
    padding: 6px 12px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .hidden-commons-unhide:hover {
    color: var(--text-primary);
    border-color: var(--text-muted);
  }

  .hidden-commons-bundle-label {
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .hidden-commons-bundle-input {
    padding: 8px 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
  }

  .hidden-commons-bundle-open {
    border: none;
    background: transparent;
    padding: 0;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
    cursor: pointer;
    text-align: left;
  }
</style>
