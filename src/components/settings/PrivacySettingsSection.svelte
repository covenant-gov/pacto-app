<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import { getTorStatus } from '../../lib/api/tor';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import { torRoutingEnabled, torAvailable, torStartupError, toggleTorRouting } from '../../stores/tor';
  import { sendTypingIndicatorsEnabled } from '../../stores/typing-indicators';
  import { stripTrackingMarkersEnabled } from '../../stores/strip-tracking-markers';
  import { webPreviewsEnabled } from '../../stores/web-previews';
  import InfoTip from '../ui/InfoTip.svelte';
  import SettingsSubheading from './SettingsSubheading.svelte';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { toggleDmBlock } from '../../lib/api/nostr';
  import type { DmMessagePolicy } from '../../lib/api/nostr';
  import {
    blockedDmNpubs,
    dmMessagePolicy,
    reportedDmNpubs,
    setDmMessagePolicyValue,
  } from '../../stores/dm';

  let loading = $state(true);
  let saving = $state(false);
  /** Direction of the in-flight toggle, so the status line while `saving`
   *  can say "connecting" vs "disconnecting" instead of always the former. */
  let pendingTarget = $state<boolean | null>(null);
  let error = $state<string | null>(null);

  onMount(() => {
    void loadStatus();
  });

  async function loadStatus(): Promise<void> {
    loading = true;
    error = null;
    try {
      const status = await getTorStatus();
      torRoutingEnabled.set(status.enabled);
      torAvailable.set(status.available);
      torStartupError.set(status.startup_error);
    } catch (e) {
      error = getInvokeErrorMessage(e, $t('settings.routeTrafficThroughTorLoadError'));
    } finally {
      loading = false;
    }
  }

  async function handleToggle(e: Event): Promise<void> {
    const next = (e.currentTarget as HTMLInputElement).checked;
    saving = true;
    pendingTarget = next;
    error = null;
    error = await toggleTorRouting(next, $t('settings.routeTrafficThroughTorSaveError'));
    saving = false;
    pendingTarget = null;
  }

  function handleToggleSendTypingIndicators(e: Event): void {
    const target = e.currentTarget as HTMLInputElement;
    sendTypingIndicatorsEnabled.set(target.checked);
  }

  function handleToggleStripTrackingMarkers(e: Event): void {
    const target = e.currentTarget as HTMLInputElement;
    stripTrackingMarkersEnabled.set(target.checked);
  }

  function handleToggleWebPreviews(e: Event): void {
    const target = e.currentTarget as HTMLInputElement;
    webPreviewsEnabled.set(target.checked);
  }

  const policyOptions: { value: DmMessagePolicy; key: string }[] = [
    { value: 'everyone', key: 'settings.whoCanMessageEveryone' },
    { value: 'squads', key: 'settings.whoCanMessageSquads' },
    { value: 'nobody', key: 'settings.whoCanMessageNobody' },
  ];

  function handlePolicyChange(e: Event): void {
    const value = (e.currentTarget as HTMLInputElement).value;
    if (value === 'everyone' || value === 'squads' || value === 'nobody') {
      void setDmMessagePolicyValue(value);
    }
  }

  let blockedOnly = $derived.by(() => {
    const reported = $reportedDmNpubs;
    return [...$blockedDmNpubs].filter((npub) => !reported.has(npub)).sort();
  });
  let reportedList = $derived([...$reportedDmNpubs].sort());

  async function unblock(npub: string): Promise<void> {
    const nowBlocked = await toggleDmBlock(npub);
    if (nowBlocked) return;
    blockedDmNpubs.update((s) => {
      const next = new Set(s);
      next.delete(npub);
      return next;
    });
    reportedDmNpubs.update((s) => {
      const next = new Set(s);
      next.delete(npub);
      return next;
    });
  }
</script>

<section class="privacy-section" aria-labelledby="privacy-heading">
  <SettingsSubheading id="privacy-heading">{$t('settings.privacyTitle')}</SettingsSubheading>

  <fieldset class="policy-fieldset">
    <legend class="policy-legend">{$t('settings.whoCanMessageMe')}</legend>
    {#each policyOptions as option (option.value)}
      <label class="privacy-toggle">
        <input
          type="radio"
          name="dm-message-policy"
          value={option.value}
          checked={$dmMessagePolicy === option.value}
          onchange={handlePolicyChange}
        />
        <span>{$t(option.key)}</span>
      </label>
    {/each}
  </fieldset>

  <div class="privacy-list-block">
    <SettingsSubheading id="blocked-heading">{$t('settings.blockedListTitle')}</SettingsSubheading>
    {#if blockedOnly.length === 0}
      <p class="privacy-list-empty">{$t('settings.blockedEmpty')}</p>
    {:else}
      <ul class="privacy-peer-list">
        {#each blockedOnly as npub (npub)}
          <li class="privacy-peer-row">
            <span class="privacy-peer-name"><VerifiedName {npub} /></span>
            <button type="button" class="unblock-btn" onclick={() => void unblock(npub)}>
              {$t('settings.unblock')}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <div class="privacy-list-block">
    <div class="privacy-heading-row">
      <SettingsSubheading id="reported-heading">{$t('settings.reportedListTitle')}</SettingsSubheading>
      <InfoTip
        text={$t('settings.reportedListTip')}
        ariaLabel={$t('settings.reportedListTipAria')}
      />
    </div>
    {#if reportedList.length === 0}
      <p class="privacy-list-empty">{$t('settings.reportedEmpty')}</p>
    {:else}
      <ul class="privacy-peer-list">
        {#each reportedList as npub (npub)}
          <li class="privacy-peer-row">
            <span class="privacy-peer-name"><VerifiedName {npub} /></span>
            <button type="button" class="unblock-btn" onclick={() => void unblock(npub)}>
              {$t('settings.unblock')}
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>

  <label class="privacy-toggle">
    <input
      type="checkbox"
      checked={$sendTypingIndicatorsEnabled}
      onchange={handleToggleSendTypingIndicators}
    />
    <span>{$t('settings.sendTypingIndicatorsLabel')}</span>
  </label>

  <label class="privacy-toggle">
    <input
      type="checkbox"
      checked={$stripTrackingMarkersEnabled}
      onchange={handleToggleStripTrackingMarkers}
    />
    <span>{$t('settings.stripTrackingMarkersLabel')}</span>
  </label>

  <label class="privacy-toggle">
    <input
      type="checkbox"
      checked={$webPreviewsEnabled}
      onchange={handleToggleWebPreviews}
    />
    <span>{$t('settings.webPreviewsLabel')}</span>
  </label>

  {#if !$torAvailable}
    <p class="tor-status">{$t('settings.routeTrafficThroughTorUnavailable')}</p>
  {/if}

  <div class="tor-toggle-row">
    <label class="tor-toggle">
      <input
        type="checkbox"
        checked={$torRoutingEnabled}
        disabled={loading || saving || !$torAvailable}
        onchange={handleToggle}
      />
      <span>{$t('settings.routeTrafficThroughTorLabel')}</span>
    </label>
    <InfoTip
      text={$t('settings.routeTrafficThroughTorDisclaimer')}
      ariaLabel={$t('settings.routeTrafficThroughTorDisclaimerAria')}
    />
  </div>

  {#if saving}
    <p class="tor-status">
      {pendingTarget
        ? $t('settings.routeTrafficThroughTorConnecting')
        : $t('settings.routeTrafficThroughTorDisconnecting')}
    </p>
  {/if}

  {#if $torStartupError}
    <p class="tor-error" role="alert">
      {$t('settings.routeTrafficThroughTorStartupWarning')} {$torStartupError}
    </p>
  {/if}

  {#if error}
    <p class="tor-error" role="alert">{error}</p>
  {/if}
</section>

<style>
  .privacy-section {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .privacy-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    cursor: pointer;
    user-select: none;
  }

  .privacy-toggle input {
    accent-color: var(--brand);
  }

  .tor-toggle-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    max-width: 100%;
  }

  .tor-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    cursor: pointer;
    user-select: none;
  }

  .tor-toggle input {
    accent-color: var(--brand);
  }

  .tor-toggle input:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .tor-status {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .tor-error {
    margin: 0;
    color: var(--danger);
    font-size: 0.8125rem;
  }

  .policy-fieldset {
    margin: 0;
    padding: 0;
    border: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .policy-legend {
    padding: 0;
    margin: 0 0 4px;
    font-size: 0.875rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .privacy-list-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }

  .privacy-heading-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .privacy-heading-row :global(.settings-subheading) {
    margin: 0;
  }

  .privacy-list-empty {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .privacy-peer-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 100%;
  }

  .privacy-peer-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .privacy-peer-name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.875rem;
    color: var(--text-primary);
  }

  .unblock-btn {
    flex-shrink: 0;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .unblock-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }
</style>
