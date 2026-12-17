<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import Modal from '../ui/Modal.svelte';
  import { showToast } from '../../stores/toast';
  import type { CommonsBroadcastLocalState } from '../../lib/commons/types';
  import type { PublicSquadBroadcastTarget } from '../../lib/commons/squad-create-broadcast';
  import {
    cancelSquadCommonsBroadcast,
    fetchActiveSquadCommonsBroadcast,
    formatBroadcastCooldownRemaining,
    publishSquadCommonsBroadcast,
  } from '../../lib/commons/squad-broadcast';
  import { canBroadcastSquad } from '../../lib/commons/permissions';
  import {
    COMMONS_BROADCAST_DURATION_ROWS,
    formatCommonsBroadcastDuration,
    type CommonsBroadcastDurationHours,
  } from '../../lib/commons/broadcast-duration';
  import {
    COMMONS_SQUAD_SLOT_GENERAL,
    COMMONS_SQUAD_SLOT_RECRUITING,
    type CommonsSquadManagedSlot,
  } from '../../lib/commons/commons-live-square';
  import { currentUser } from '../../stores/auth-session';
  import CommonsTagPicker from './CommonsTagPicker.svelte';
  import CommonsRegionPicker from './CommonsRegionPicker.svelte';
  import CommonsPublicWarning from './CommonsPublicWarning.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import EditIconButton from '../ui/EditIconButton.svelte';
  import { confirmKeyedLinkWarning, needsKeyedLinkWarning } from '../../lib/docs/keyed-link-warning';
  import { appConfig } from '../../stores/app-config';

  interface Props {
    squad: PublicSquadBroadcastTarget;
    onClose: () => void;
    broadcastAllowed?: boolean;
    broadcastDeniedReason?: string;
  }

  let {
    squad,
    onClose,
    broadcastAllowed = true,
    broadcastDeniedReason = get(t)('commons.broadcast.deniedReason'),
  }: Props = $props();

  const tFn = get(t);

  let selectedSlot = $state<CommonsSquadManagedSlot>(COMMONS_SQUAD_SLOT_GENERAL);
  let tags: string[] = $state([]);
  let regionCode: string | null = $state(squad.regionCode ?? null);
  let message = $state('');
  let durationHours: CommonsBroadcastDurationHours = $state(24);
  let submitError = $state('');
  let publishing = $state(false);
  let cancelling = $state(false);
  let loadingActive = $state(true);
  let generalBroadcast: CommonsBroadcastLocalState | null = $state(null);
  let recruitingBroadcast: CommonsBroadcastLocalState | null = $state(null);
  let cooldownLabel = $state('');
  let keyedLinkWarningOpen = $state(false);
  let editing = $state(false);
  let cooldownTimer: ReturnType<typeof setInterval> | null = null;

  function slotBroadcast(slot: CommonsSquadManagedSlot): CommonsBroadcastLocalState | null {
    return slot === COMMONS_SQUAD_SLOT_RECRUITING ? recruitingBroadcast : generalBroadcast;
  }

  const activeBroadcast = $derived.by((): CommonsBroadcastLocalState | null =>
    slotBroadcast(selectedSlot)
  );
  const roleAllowed = $derived(broadcastAllowed && canBroadcastSquad({ userNpub: $currentUser?.npub, squad }));
  const canSubmit = $derived(
    roleAllowed &&
    message.trim().length > 0 &&
    tags.length >= 1 &&
    tags.length <= $appConfig.commonsMaxTags &&
    !publishing &&
    !cancelling &&
    (!activeBroadcast || editing)
  );
  const busy = $derived(publishing || cancelling);
  const isRecruitingSlot = $derived(selectedSlot === COMMONS_SQUAD_SLOT_RECRUITING);
  const tagsLabelKey = $derived(
    isRecruitingSlot ? 'commons.broadcast.recruitingTagsLabel' : 'commons.broadcast.tagsLabel'
  );
  const placeholderKey = $derived(
    isRecruitingSlot ? 'commons.broadcast.recruitingPlaceholder' : 'commons.broadcast.squadPlaceholder'
  );

  function startEdit() {
    const live = slotBroadcast(selectedSlot);
    if (!live) return;
    tags = live.tags.filter((tag: string) => tag !== 'new');
    regionCode = live.regionCode ?? squad.regionCode ?? null;
    message = live.message;
    durationHours = live.durationHours;
    editing = true;
  }

  function resetFormForSlot() {
    editing = false;
    submitError = '';
    tags = [];
    message = '';
    durationHours = 24;
    regionCode = squad.regionCode ?? null;
    updateCooldownLabel();
  }

  function selectSlot(slot: CommonsSquadManagedSlot) {
    if (slot === selectedSlot) return;
    selectedSlot = slot;
    resetFormForSlot();
  }

  function updateCooldownLabel() {
    const live = slotBroadcast(selectedSlot);
    if (!live) {
      cooldownLabel = '';
      return;
    }
    cooldownLabel = formatBroadcastCooldownRemaining(live.expiresAt);
    if (!cooldownLabel) {
      if (selectedSlot === COMMONS_SQUAD_SLOT_RECRUITING) {
        recruitingBroadcast = null;
      } else {
        generalBroadcast = null;
      }
    }
  }

  async function loadActiveBroadcasts() {
    loadingActive = true;
    submitError = '';
    try {
      const [general, recruiting] = await Promise.all([
        fetchActiveSquadCommonsBroadcast(squad.id, COMMONS_SQUAD_SLOT_GENERAL),
        fetchActiveSquadCommonsBroadcast(squad.id, COMMONS_SQUAD_SLOT_RECRUITING),
      ]);
      generalBroadcast = general;
      recruitingBroadcast = recruiting;
      updateCooldownLabel();
    } finally {
      loadingActive = false;
    }
  }

  function startCooldownTimer() {
    if (cooldownTimer) clearInterval(cooldownTimer);
    cooldownTimer = setInterval(updateCooldownLabel, 30_000);
  }

  onMount(() => {
    void loadActiveBroadcasts();
    startCooldownTimer();
  });

  onDestroy(() => {
    if (cooldownTimer) clearInterval(cooldownTimer);
  });

  async function handleTerminate() {
    submitError = '';
    if (!activeBroadcast || cancelling) return;
    cancelling = true;
    try {
      const result = await cancelSquadCommonsBroadcast(squad.id, selectedSlot);
      if (!result.ok) {
        submitError = result.error;
        return;
      }
      if (selectedSlot === COMMONS_SQUAD_SLOT_RECRUITING) {
        recruitingBroadcast = null;
      } else {
        generalBroadcast = null;
      }
      cooldownLabel = '';
      editing = false;
      showToast(tFn('commons.broadcast.terminatedToast'));
    } finally {
      cancelling = false;
    }
  }

  function confirmKeyedLink() {
    confirmKeyedLinkWarning();
    keyedLinkWarningOpen = false;
    void handleSubmit(true);
  }

  async function handleSubmit(keyedLinkConfirmed = false) {
    submitError = '';
    if (!canSubmit || publishing) return;
    if (!roleAllowed) {
      submitError = broadcastDeniedReason;
      return;
    }
    const text = message.trim();
    if (!keyedLinkConfirmed && needsKeyedLinkWarning(text)) {
      keyedLinkWarningOpen = true;
      return;
    }
    publishing = true;
    try {
      const result = await publishSquadCommonsBroadcast(squad, {
        message: text,
        durationHours,
        tags,
        regionCode,
        slot: selectedSlot,
      });
      if (!result.ok) {
        submitError = result.error;
        return;
      }
      showToast(tFn('commons.broadcast.squadPublishToast', { values: { squadName: squad.name } }));
      onClose();
    } finally {
      publishing = false;
    }
  }
</script>

<Modal
  titleId="broadcast-squad-title"
  descriptionId="broadcast-squad-description"
  onClose={onClose}
  dismissible={!busy}
>
  <h2 id="broadcast-squad-title">{$t('commons.broadcast.squadTitle')}</h2>
  <CommonsPublicWarning squad region={!!regionCode} />

  <div class="broadcast-slot-tabs" role="tablist" aria-label={$t('commons.broadcast.slotTabsAria')}>
    <button
      type="button"
      role="tab"
      class="broadcast-slot-tab"
      class:active={selectedSlot === COMMONS_SQUAD_SLOT_GENERAL}
      aria-selected={selectedSlot === COMMONS_SQUAD_SLOT_GENERAL}
      disabled={busy}
      onclick={() => selectSlot(COMMONS_SQUAD_SLOT_GENERAL)}
    >
      {$t('commons.broadcast.slotGeneral')}
      {#if generalBroadcast}
        <span class="broadcast-slot-live">{$t('commons.broadcast.slotLive')}</span>
      {/if}
    </button>
    <button
      type="button"
      role="tab"
      class="broadcast-slot-tab"
      class:active={selectedSlot === COMMONS_SQUAD_SLOT_RECRUITING}
      aria-selected={selectedSlot === COMMONS_SQUAD_SLOT_RECRUITING}
      disabled={busy}
      onclick={() => selectSlot(COMMONS_SQUAD_SLOT_RECRUITING)}
    >
      {$t('commons.broadcast.slotRecruiting')}
      {#if recruitingBroadcast}
        <span class="broadcast-slot-live">{$t('commons.broadcast.slotLive')}</span>
      {/if}
    </button>
  </div>

  {#if loadingActive}
    <p class="broadcast-muted">{$t('commons.broadcast.checkingActive')}</p>
  {:else if !editing && activeBroadcast}
    {@const live = activeBroadcast}
    <p id="broadcast-squad-description" class="broadcast-modal-lead">
      {isRecruitingSlot
        ? $t('commons.broadcast.recruitingLiveLead', { values: { squadName: squad.name } })
        : $t('commons.broadcast.liveLead', { values: { squadName: squad.name } })}
    </p>
    <div class="broadcast-live-card" role="status">
      <div class="broadcast-live-head">
        <p class="broadcast-live-duration">
          {formatCommonsBroadcastDuration(live.durationHours)}
          {#if cooldownLabel}
            · {cooldownLabel} {$t('commons.broadcast.remaining')}
          {/if}
        </p>
        <EditIconButton
          ariaLabel={$t('commons.broadcast.editAria')}
          title={$t('commons.broadcast.editAria')}
          onclick={startEdit}
        />
      </div>
      <p class="broadcast-live-message">“{live.message}”</p>
      {#if live.tags.length > 0}
        <ul class="broadcast-live-tags" role="list">
          {#each live.tags as tag (tag)}
            <li>#{tag}</li>
          {/each}
        </ul>
      {/if}
    </div>

    {#if submitError}
      <p class="broadcast-error" role="alert">{submitError}</p>
    {/if}

    <div class="broadcast-actions">
      <button
        type="button"
        class="broadcast-btn-terminate"
        onclick={handleTerminate}
        disabled={busy}
      >
        {cancelling ? $t('commons.broadcast.terminating') : $t('commons.broadcast.terminate')}
      </button>
    </div>
  {:else}
    <p id="broadcast-squad-description" class="broadcast-modal-lead">
      {isRecruitingSlot
        ? $t('commons.broadcast.recruitingPublishLead', { values: { squadName: squad.name } })
        : $t('commons.broadcast.publishLead', { values: { squadName: squad.name } })}
    </p>
    {#if !roleAllowed}
      <p class="broadcast-role-denied" role="status">{broadcastDeniedReason}</p>
    {/if}
    <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
      <span class="broadcast-label">
        {$t(tagsLabelKey)}
        <InfoTip text={$t('commons.tagPicker.hint')} ariaLabel={$t('commons.tagPicker.hintAria')} />
      </span>
      <CommonsTagPicker
        bind:selected={tags}
        disabled={busy || !roleAllowed}
        placeholder={$t('commons.broadcast.searchTags')}
      />
      <span class="broadcast-label">
        {$t('commons.region.optional')}
        <InfoTip text={$t('commons.region.publicTip')} ariaLabel={$t('commons.region.publicTipAria')} />
      </span>
      <CommonsRegionPicker bind:value={regionCode} disabled={busy || !roleAllowed} />

      <label class="broadcast-label" for="broadcast-squad-message">{$t('commons.broadcast.messageLabel')}</label>
      <textarea
        id="broadcast-squad-message"
        class="broadcast-textarea"
        rows="4"
        placeholder={$t(placeholderKey)}
        bind:value={message}
        disabled={busy || keyedLinkWarningOpen}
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
                  name="squad-broadcast-duration"
                  value={opt.hours}
                  bind:group={durationHours}
                  disabled={busy || editing}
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
        <div class="broadcast-keyed-warning" role="alertdialog" aria-labelledby="broadcast-squad-keyed-title" aria-describedby="broadcast-squad-keyed-body">
          <p id="broadcast-squad-keyed-title" class="broadcast-keyed-title">{$t('commons.broadcast.keyedLinkTitle')}</p>
          <p id="broadcast-squad-keyed-body" class="broadcast-keyed-body">{$t('commons.broadcast.keyedLinkBody')}</p>
          <div class="broadcast-actions">
            <button type="button" class="broadcast-btn-cancel" onclick={() => (keyedLinkWarningOpen = false)}>{$t('commons.broadcast.cancel')}</button>
            <button type="button" class="broadcast-btn-submit" onclick={confirmKeyedLink}>{$t('commons.broadcast.keyedLinkConfirm')}</button>
          </div>
        </div>
      {:else}
        <div class="broadcast-actions">
          <button type="button" class="broadcast-btn-cancel" onclick={onClose} disabled={busy}>{$t('commons.broadcast.cancel')}</button>
          <button type="submit" class="broadcast-btn-submit" disabled={!canSubmit}>
            {publishing ? $t('commons.broadcast.publishing') : editing ? $t('commons.broadcast.save') : $t('commons.broadcast.broadcast')}
          </button>
        </div>
      {/if}
    </form>
  {/if}
</Modal>

<style>
  .broadcast-slot-tabs {
    display: flex;
    gap: 6px;
    margin: 0 0 16px;
  }

  .broadcast-slot-tab {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
  }

  .broadcast-slot-tab.active {
    border-color: var(--brand);
    color: var(--text-primary);
    background: var(--bg-elevated);
  }

  .broadcast-slot-tab:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .broadcast-slot-live {
    font-size: 0.625rem;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--brand);
  }

  .broadcast-modal-lead {
    color: var(--text-muted);
    font-size: 0.9375rem;
    margin: 0 0 20px;
    line-height: 1.45;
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

  .broadcast-live-card {
    border: 1px solid var(--border-subtle);
    border-radius: 10px;
    background: var(--bg-panel);
    padding: 14px 16px;
    margin-bottom: 20px;
  }

  .broadcast-live-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
  }

  .broadcast-live-duration {
    margin: 0 0 8px;
    font-size: 0.875rem;
    font-weight: 500;
    color: var(--text-primary);
  }

  .broadcast-live-message {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .broadcast-live-tags {
    list-style: none;
    margin: 10px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .broadcast-live-tags li {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    padding: 2px 8px;
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
    text-transform: uppercase;
  }

  .broadcast-role-denied {
    color: var(--text-secondary);
    font-size: 0.875rem;
    margin: 0 0 12px;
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

  .broadcast-duration-option:has(input:disabled) {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .broadcast-error {
    color: var(--danger, #e55);
    font-size: 0.8125rem;
    margin: 0 0 12px;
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

  .broadcast-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 8px;
  }

  .broadcast-btn-cancel,
  .broadcast-btn-submit,
  .broadcast-btn-terminate {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 0.875rem;
    cursor: pointer;
  }

  .broadcast-btn-cancel {
    background: transparent;
    border: 1px solid var(--border-subtle);
    color: var(--text-secondary);
  }

  .broadcast-btn-submit {
    background: var(--brand);
    border: none;
    color: var(--on-brand);
  }

  .broadcast-btn-terminate {
    background: transparent;
    border: 1px solid var(--danger, #e55);
    color: var(--danger, #e55);
  }

  .broadcast-btn-terminate:hover:not(:disabled) {
    background: color-mix(in srgb, var(--danger, #e55) 10%, transparent);
  }

  .broadcast-btn-submit:disabled,
  .broadcast-btn-terminate:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
