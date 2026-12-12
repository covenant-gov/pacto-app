<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  import TopicChip from './TopicChip.svelte';
  import CommonsRegionPicker from './CommonsRegionPicker.svelte';
  import { setCommonsTagFollowed } from '../../lib/commons/commons-lists';
  import { dismissNewcomerPicker } from '../../lib/commons/newcomer-gate';
  import {
    TOPIC_GROUPS,
    filterVisibleTopicGroups,
    getLocalizedTopicGroup,
  } from '../../lib/topics/topics';
  import {
    commonsHiddenRevision,
    getHiddenCommonsCategoryIds,
  } from '../../lib/commons/commons-hidden';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import { showToast } from '../../stores/toast';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';

  const hiddenCategoryIds = $derived.by(() => {
    $commonsHiddenRevision;
    return new Set(getHiddenCommonsCategoryIds());
  });
  const topicGroups = $derived(filterVisibleTopicGroups(TOPIC_GROUPS, hiddenCategoryIds));

  let selected = $state<string[]>([]);
  let regionCode = $state<string | null>(null);
  let saving = $state(false);

  const canSave = $derived(selected.length >= 3 && selected.length <= 5 && !saving);

  function toggle(slug: string) {
    if (saving) return;
    if (selected.includes(slug)) {
      selected = selected.filter((s) => s !== slug);
      return;
    }
    if (selected.length >= 5) return;
    selected = [...selected, slug];
  }

  function skip() {
    if (saving) return;
    dismissNewcomerPicker();
  }

  async function save() {
    if (!canSave) return;
    saving = true;
    const tFn = get(t);
    try {
      for (const slug of selected) {
        await setCommonsTagFollowed(slug, true);
      }
      if (regionCode) commonsMyRegion.set(regionCode);
      dismissNewcomerPicker();
    } catch (e) {
      showToast(getInvokeErrorMessage(e, tFn('commons.newcomer.saveFailed')));
    } finally {
      saving = false;
    }
  }
</script>

<section class="newcomer-picker" aria-labelledby="newcomer-picker-title">
  <h2 id="newcomer-picker-title" class="newcomer-picker-title">{$t('commons.newcomer.pickerTitle')}</h2>
  <div class="newcomer-picker-topics" role="group" aria-label={$t('commons.newcomer.topicsAria')}>
    {#each topicGroups as group (group.slug)}
      {@const localized = getLocalizedTopicGroup($t, group.slug)}
      {@const on = selected.includes(group.slug)}
      <button
        type="button"
        class="newcomer-topic"
        class:on
        aria-pressed={on}
        disabled={saving || (!on && selected.length >= 5)}
        onclick={() => toggle(group.slug)}
      >
        <TopicChip slug={group.slug} label={localized?.title ?? group.slug} />
      </button>
    {/each}
  </div>
  <span class="newcomer-region-label">{$t('commons.newcomer.regionLabel')}</span>
  <CommonsRegionPicker bind:value={regionCode} disabled={saving} />
  <div class="newcomer-actions">
    <button type="button" class="newcomer-save" disabled={!canSave} onclick={() => void save()}>
      {$t('commons.newcomer.save')}
    </button>
    <button type="button" class="newcomer-skip" disabled={saving} onclick={skip}>
      {$t('commons.newcomer.skip')}
    </button>
  </div>
</section>

<style>
  .newcomer-picker {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .newcomer-picker-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .newcomer-picker-topics {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .newcomer-topic {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px 4px 4px;
    border-radius: 999px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-base, var(--bg-primary));
    color: var(--text-secondary);
    cursor: pointer;
  }

  .newcomer-topic.on {
    border-color: var(--brand);
    background: var(--brand-soft);
    color: var(--text-primary);
  }

  .newcomer-topic:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .newcomer-topic:focus-visible,
  .newcomer-save:focus-visible,
  .newcomer-skip:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .newcomer-topic:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .newcomer-region-label {
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .newcomer-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .newcomer-save,
  .newcomer-skip {
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .newcomer-save {
    border: 1px solid var(--brand);
    background: var(--brand);
    color: var(--on-brand);
  }

  .newcomer-save:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .newcomer-skip {
    border: 1px solid var(--border-subtle);
    background: transparent;
    color: var(--text-secondary);
  }

  .newcomer-skip:hover:not(:disabled) {
    background: var(--bg-hover);
  }
</style>
