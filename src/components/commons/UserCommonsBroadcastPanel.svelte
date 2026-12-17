<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import { showToast } from '../../stores/toast';
  import CommonsTagPicker from './CommonsTagPicker.svelte';
  import CommonsRegionPicker from './CommonsRegionPicker.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import { commonsMyRegion } from '../../stores/commons-my-region';
  import {
    fetchActiveUserCommonsBroadcast,
    publishUserCommonsBroadcast,
  } from '../../lib/commons/user-broadcast';
  import { formatBroadcastCooldownRemaining } from '../../lib/commons/squad-broadcast';
  import {
    COMMONS_BROADCAST_DURATION_ROWS,
    formatCommonsBroadcastDuration,
    type CommonsBroadcastDurationHours,
  } from '../../lib/commons/broadcast-duration';
  import type { CommonsBroadcastLocalState } from '../../lib/commons/types';
  import {
    commonsUserHasActiveBroadcast,
    takeCommonsBroadcastModalEditRequest,
    takeCommonsBroadcastModalFocusTagsRequest,
  } from '../../stores/commons-ui';
  import { confirmKeyedLinkWarning, needsKeyedLinkWarning } from '../../lib/docs/keyed-link-warning';
  import CommonsPublicWarning from './CommonsPublicWarning.svelte';
  import EditIconButton from '../ui/EditIconButton.svelte';

  interface Props {
    userNpub: string;
    /** Called after a successful publish (e.g. close modal). */
    onPublished?: () => void;
    publishing?: boolean;
  }

  let { userNpub, onPublished = () => {}, publishing = $bindable(false) }: Props = $props();

  let tags: string[] = $state([]);
  let regionCode: string | null = $state($commonsMyRegion);
  let message = $state('');
  let durationHours: CommonsBroadcastDurationHours = $state(24);
  let submitError = $state('');
  let loadingActive = $state(true);
  let activeBroadcast: CommonsBroadcastLocalState | null = $state(null);
  let cooldownLabel = $state('');
  let keyedLinkWarningOpen = $state(false);
  let editing = $state(false);
  let cooldownTimer: ReturnType<typeof setInterval> | null = null;
  let tagPicker = $state<{ focusInput: () => void } | undefined>();

  const tFn = get(t);

  const onCooldown = $derived(!!activeBroadcast && !editing);
  const canSubmit = $derived(
    message.trim().length > 0 &&
    tags.length >= 1 &&
    !publishing &&
    (!activeBroadcast || editing)
  );

  function startEdit() {
    if (!activeBroadcast) return;
    tags = activeBroadcast.tags.filter((tag) => tag !== 'new');
    regionCode = activeBroadcast.regionCode ?? $commonsMyRegion;
    message = activeBroadcast.message;
    durationHours = activeBroadcast.durationHours;
    editing = true;
  }

  function updateCooldownLabel() {
    if (!activeBroadcast) {
      cooldownLabel = '';
      return;
    }
    cooldownLabel = formatBroadcastCooldownRemaining(activeBroadcast.expiresAt);
    if (!cooldownLabel) {
      activeBroadcast = null;
    }
  }

  async function loadActiveBroadcast(startEditing = false) {
    if (!userNpub) return;
    loadingActive = true;
    try {
      activeBroadcast = await fetchActiveUserCommonsBroadcast(userNpub);
      updateCooldownLabel();
      if (startEditing && activeBroadcast) startEdit();
    } finally {
      loadingActive = false;
    }
  }

  onMount(() => {
    const focusTags = takeCommonsBroadcastModalFocusTagsRequest();
    const startEditing = takeCommonsBroadcastModalEditRequest();
    void (async () => {
      await loadActiveBroadcast(startEditing);
      if (!focusTags) return;
      if (activeBroadcast) startEdit();
      await tick();
      tagPicker?.focusInput();
    })();
    cooldownTimer = setInterval(updateCooldownLabel, 30_000);
  });

  onDestroy(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });

  function confirmKeyedLink() {
    confirmKeyedLinkWarning();
    keyedLinkWarningOpen = false;
    void handleSubmit(true);
  }

  async function handleSubmit(keyedLinkConfirmed = false) {
    submitError = '';
    if (!canSubmit || !userNpub) return;
    const text = message.trim();
    if (!keyedLinkConfirmed && needsKeyedLinkWarning(text)) {
      keyedLinkWarningOpen = true;
      return;
    }
    publishing = true;
    try {
      const result = await publishUserCommonsBroadcast({
        npub: userNpub,
        message: text,
        durationHours,
        tags,
        regionCode,
      });
      if (!result.ok) {
        submitError = result.error;
        return;
      }
      showToast(tFn('commons.broadcast.publishToast'));
      message = '';
      tags = [];
      editing = false;
      commonsUserHasActiveBroadcast.set(true);
      await loadActiveBroadcast();
      onPublished();
    } finally {
      publishing = false;
    }
  }
</script>

<form class="user-broadcast-panel" onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
  <CommonsPublicWarning region={!!regionCode} />
  <span class="broadcast-label">
    {$t('commons.broadcast.tagsLabelPersonal')}
    <InfoTip text={$t('commons.tagPicker.hint')} ariaLabel={$t('commons.tagPicker.hintAria')} />
  </span>
  <CommonsTagPicker bind:this={tagPicker} bind:selected={tags} disabled={onCooldown || publishing} />
  <span class="broadcast-label">
    {$t('commons.region.optional')}
    <InfoTip text={$t('commons.region.publicTip')} ariaLabel={$t('commons.region.publicTipAria')} />
  </span>
  <CommonsRegionPicker bind:value={regionCode} disabled={onCooldown || publishing} />

  {#if loadingActive}
    <p class="broadcast-muted">{$t('commons.broadcast.checkingActive')}</p>
  {:else if activeBroadcast && !editing}
    <div class="broadcast-live-head">
      <p class="broadcast-cooldown" role="status">
        {$t('commons.broadcast.cooldownStatus', { values: { cooldownLabel } })}
      </p>
      <EditIconButton
        ariaLabel={$t('commons.broadcast.editAria')}
        title={$t('commons.broadcast.editAria')}
        onclick={startEdit}
      />
    </div>
    <p class="broadcast-muted broadcast-cooldown-detail">
      “{activeBroadcast.message}” · {formatCommonsBroadcastDuration(activeBroadcast.durationHours)}
      {#if activeBroadcast.audience}
        · {activeBroadcast.audience === 'new_user' ? $t('commons.broadcast.audienceNew') : $t('commons.broadcast.audienceActive')}
      {/if}
    </p>
  {/if}

  <label class="broadcast-label" for="user-commons-broadcast-message">{$t('commons.broadcast.messageLabel')}</label>
  <textarea
    id="user-commons-broadcast-message"
    class="broadcast-textarea"
    rows="4"
    placeholder={$t('commons.broadcast.personalPlaceholder')}
    bind:value={message}
    disabled={onCooldown || publishing || keyedLinkWarningOpen}
    required
  ></textarea>

  <span class="broadcast-label">{$t('commons.broadcast.durationLabel')}</span>
  <div class="broadcast-duration" role="radiogroup" aria-label={$t('commons.broadcast.durationAriaLabel')}>
    {#each COMMONS_BROADCAST_DURATION_ROWS as row, rowIndex (rowIndex)}
      <div class="broadcast-duration-row">
        {#each row as opt (opt.hours)}
          <label class="broadcast-duration-option">
            <input
              type="radio"
              name="user-commons-duration"
              value={opt.hours}
              bind:group={durationHours}
              disabled={onCooldown || publishing || editing}
            />
            <span>{$t(opt.label, { values: { hours: opt.hours } })}</span>
          </label>
        {/each}
      </div>
    {/each}
  </div>

  {#if submitError}
    <p class="broadcast-error" role="alert">{submitError}</p>
  {/if}

  {#if keyedLinkWarningOpen}
    <div class="broadcast-keyed-warning" role="alertdialog" aria-labelledby="user-commons-keyed-title" aria-describedby="user-commons-keyed-body">
      <p id="user-commons-keyed-title" class="broadcast-keyed-title">{$t('commons.broadcast.keyedLinkTitle')}</p>
      <p id="user-commons-keyed-body" class="broadcast-keyed-body">{$t('commons.broadcast.keyedLinkBody')}</p>
      <div class="broadcast-actions">
        <button type="button" class="broadcast-btn-cancel" onclick={() => (keyedLinkWarningOpen = false)}>{$t('commons.broadcast.cancel')}</button>
        <button type="button" class="broadcast-btn-submit" onclick={confirmKeyedLink}>{$t('commons.broadcast.keyedLinkConfirm')}</button>
      </div>
    </div>
  {:else}
    <div class="broadcast-actions">
      <button type="submit" class="broadcast-btn-submit" disabled={!canSubmit}>
        {publishing ? $t('commons.broadcast.publishing') : editing ? $t('commons.broadcast.save') : onCooldown ? $t('commons.broadcast.onCooldown') : $t('commons.broadcast.broadcast')}
      </button>
    </div>
  {/if}
</form>

<style>
  .user-broadcast-panel {
    margin: 0;
  }

  .broadcast-live-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  .broadcast-keyed-warning {
    border: 1px solid var(--border-subtle);
    border-radius: 10px;
    background: var(--bg-panel);
    padding: 12px 14px;
    margin-top: 8px;
  }

  .broadcast-keyed-title {
    margin: 0 0 6px;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .broadcast-keyed-body {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .broadcast-btn-cancel {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 0.875rem;
    cursor: pointer;
    background: transparent;
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
  }

  .broadcast-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-secondary);
    margin-bottom: 6px;
  }

  .broadcast-textarea {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.9375rem;
    margin-bottom: 12px;
    resize: vertical;
    min-height: 96px;
  }

  .broadcast-muted {
    color: var(--text-muted);
    font-size: 0.8125rem;
    margin: 0 0 12px;
  }

  .broadcast-cooldown {
    color: var(--text-secondary);
    font-size: 0.875rem;
    margin: 0 0 4px;
  }

  .broadcast-cooldown-detail {
    margin-bottom: 16px;
  }

  .broadcast-duration {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 16px;
  }

  .broadcast-duration-row {
    display: flex;
    gap: 8px;
  }

  .broadcast-duration-option {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    font-size: 0.875rem;
    cursor: pointer;
    color: var(--text-secondary);
  }

  .broadcast-duration-option:has(input:checked) {
    border-color: var(--brand);
    color: var(--text-primary);
    background: var(--bg-panel);
  }

  .broadcast-error {
    color: var(--danger, #e55);
    font-size: 0.8125rem;
    margin: 0 0 12px;
  }

  .broadcast-actions {
    display: flex;
    justify-content: flex-start;
    margin-top: 8px;
  }

  .broadcast-btn-submit {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 0.875rem;
    cursor: pointer;
    background: var(--brand);
    border: none;
    color: var(--on-brand);
  }

  .broadcast-btn-submit:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
