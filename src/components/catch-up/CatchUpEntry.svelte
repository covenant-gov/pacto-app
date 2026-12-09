<script lang="ts">
  import { t, locale } from 'svelte-i18n';
  import { eventTimeFormat } from '../../stores/event-time-format';
  import type { CatchUpEntry } from '../../lib/api/catch-up';
  import { closeCatchUpDrawer, resolveOneCatchUpEntry } from '../../stores/catch-up';
  import {
    classifyCatchUpInlineActions,
    type CatchUpInlineButton,
  } from '../../lib/catch-up/inline-action';
  import { runCatchUpInlineAction } from '../../lib/catch-up/run-inline-action';
  import {
    resolveCatchUpTarget,
    navigateToTarget,
    parseEventReminderSourceId,
  } from '../../lib/navigation/open-squad-governance';
  import { formatEventTimestampMs } from '../../lib/squad/squad-event-display';
  import { squads } from '../../stores/squads';
  import { profiles } from '../../stores/profiles';
  import { currentUser } from '../../stores/auth-session';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { peerUsernameClaims, ensureShownName } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import { showToast } from '../../stores/toast';
  import { backendDmMessages, activeDmTab } from '../../stores/dm';
  import { activeTopNavTab, activeView } from '../../stores/navigation';
  import { findWelcomeInviteSource } from '../../lib/invites/find-invite-source';
  import { pendingMlsWelcomes } from '../../stores/mls-chat';
  import { resolveWelcomeEntry } from './resolve-welcome-entry';
  import { SETTINGS_CHANNEL_ID, SETTINGS_CHANNEL_NAME } from '../../lib/squad/hub-channel-names';
  import { acceptStagedChannelWelcome, sameMlsGroupId } from '../../lib/invites/accept-invite';
  import { acceptOfferedWelcome, offeredWelcomeFromPendingMls } from '../../lib/invites/pending-welcomes';
  import { openChannelJoinTarget } from '../../lib/squad/open-channel-join';
  import { forgetPendingOpenChannelJoin } from '../../lib/squad/pending-open-channel-joins';

  let { entry }: { entry: CatchUpEntry } = $props();

  /**
   * `welcome` entries reference an MLS group the member hasn't joined yet,
   * so it never appears in `$squads` — `resolveCatchUpTarget` alone would
   * leave these permanently unopenable. Route them to the DM invite when
   * the invite DM is locally cached, else to DMs -> Requests where the
   * entry's own pending welcome renders a join card (the DM cache only
   * loads one message per chat at startup, so this fallback is common).
   */
  let welcomeSource = $derived(
    entry.kind === 'welcome' ? findWelcomeInviteSource(entry.chatId, $backendDmMessages) : null
  );
  let resolvedWelcome = $derived(
    entry.kind === 'welcome'
      ? resolveWelcomeEntry(entry.chatId, welcomeSource, $pendingMlsWelcomes, $t('notifications.catchup.welcomeUnavailable'))
      : null
  );
  let target = $derived(
    entry.kind === 'welcome' ? (resolvedWelcome?.target ?? null) : resolveCatchUpTarget(entry, $squads)
  );

  $effect(() => {
    if (target?.kind === 'dm') ensureShownName(target.npub);
  });

  /** Where this entry opens: a squad/channel name, or a DM peer's display name. Event reminders show only the fire time. */
  let locationLabel = $derived.by(() => {
    if (entry.kind === 'welcome') return resolvedWelcome?.locationLabel ?? '';
    if (entry.kind === 'event_reminder') {
      const parsed = parseEventReminderSourceId(entry.sourceEventId);
      return parsed ? formatEventTimestampMs(parsed.fireAtMs, { locale: $locale ?? undefined, clockFormat: $eventTimeFormat }) : '';
    }
    if (!target || target.kind === 'dm-requests') return '';
    if (target.kind === 'dm') {
      return resolveShownName({
        npub: target.npub,
        profile: $profiles[target.npub] ?? null,
        chain: {
          selfNpub: $currentUser?.npub,
          usernameState: $usernameState,
          peerClaims: $peerUsernameClaims,
        },
      }).name;
    }
    const squad = $squads.find((s) => s.id === target.squadId);
    if (target.kind === 'squad-governance') return squad?.name ?? '';
    if (target.kind === 'squad-channel' && target.channelId === SETTINGS_CHANNEL_ID) {
      return squad ? `${squad.name} · #${SETTINGS_CHANNEL_NAME}` : '';
    }
    const channel = squad?.channels.find((c) => c.groupId === target.channelId);
    return squad ? `${squad.name} · #${channel?.name ?? ''}` : '';
  });

  let resolving = $state(false);
  let accepting = $state(false);
  let actingKey = $state<string | null>(null);
  let inlineButtons = $derived(classifyCatchUpInlineActions(entry));

  let matchingWelcome = $derived(
    entry.kind === 'welcome'
      ? $pendingMlsWelcomes.find((w) => sameMlsGroupId(w.nostr_group_id, entry.chatId))
      : undefined
  );

  function open() {
    if (!target) return;
    closeCatchUpDrawer();
    if (target.kind === 'dm-requests') {
      activeTopNavTab.set('dms');
      activeDmTab.set('requests');
      activeView.set('hub');
      return;
    }
    navigateToTarget(target);
  }

  async function resolve(): Promise<boolean> {
    if (resolving) return false;
    resolving = true;
    try {
      await resolveOneCatchUpEntry(entry.sourceEventId);
      return true;
    } catch (e) {
      showToast(e instanceof Error ? e.message : $t('notifications.catchup.resolveError'));
      return false;
    } finally {
      resolving = false;
    }
  }

  function toastOutcome(toastKey?: string, toastValues?: Record<string, string | number>, message?: string) {
    if (message) {
      showToast(message);
      return;
    }
    if (toastKey) showToast($t(toastKey, { values: toastValues }));
  }

  async function accept() {
    if (accepting) return;
    if (!matchingWelcome) {
      open();
      return;
    }
    accepting = true;
    try {
      const channelTarget = openChannelJoinTarget(matchingWelcome.nostr_group_id);
      if (channelTarget) {
        await acceptStagedChannelWelcome({
          welcomeId: matchingWelcome.id,
          channelGroupId: matchingWelcome.nostr_group_id,
          parentId: channelTarget.parentId,
          channelName: channelTarget.name,
          access: channelTarget.access,
        });
        forgetPendingOpenChannelJoin(matchingWelcome.nostr_group_id);
      } else {
        await acceptOfferedWelcome(offeredWelcomeFromPendingMls(matchingWelcome));
      }
      const cleared = await resolve();
      if (cleared) showToast($t('messaging.inviteCard.acceptanceSentToast'));
    } catch (e) {
      showToast(e instanceof Error ? e.message : $t('messaging.inviteCard.acceptFailed'));
    } finally {
      accepting = false;
    }
  }

  function actionDisabled(button: CatchUpInlineButton): boolean {
    if (button.action.kind === 'accept-invite') return accepting || !matchingWelcome;
    return actingKey !== null;
  }

  async function runInline(button: CatchUpInlineButton) {
    if (button.action.kind === 'accept-invite') {
      await accept();
      return;
    }
    if (actingKey) return;
    actingKey = button.key;
    try {
      const result = await runCatchUpInlineAction(button.action, entry.sourceEventId);
      if (!result.ok) {
        toastOutcome(result.toastKey, result.toastValues, result.message);
        return;
      }
      if (result.deferred) return;
      toastOutcome(result.toastKey, result.toastValues, result.message);
      await resolve();
    } catch (e) {
      showToast(e instanceof Error ? e.message : $t('notifications.catchup.actionUnavailable'));
    } finally {
      actingKey = null;
    }
  }
</script>

<li class="catch-up-entry">
  {#each inlineButtons as button (button.key)}
    <button
      type="button"
      class="catch-up-entry-action"
      class:primary={button.primary}
      onclick={() => void runInline(button)}
      disabled={actionDisabled(button)}
      aria-busy={actingKey === button.key || (button.action.kind === 'accept-invite' && accepting)}
    >
      {#if button.action.kind === 'accept-invite' && accepting}
        {$t('messaging.inviteCard.accepting')}
      {:else}
        {$t(button.labelKey)}
      {/if}
    </button>
  {/each}
  <button type="button" class="catch-up-entry-open" onclick={open} disabled={!target}>
    <span class="catch-up-entry-kind catch-up-entry-kind-{entry.kind}">
      {$t(`notifications.catchup.entryKind.${entry.kind}`)}
    </span>
    <span class="catch-up-entry-location">{locationLabel || '…'}</span>
  </button>
  <button
    type="button"
    class="catch-up-entry-resolve"
    aria-label={$t('notifications.catchup.resolveAria')}
    title={$t('notifications.catchup.resolveAria')}
    onclick={resolve}
    disabled={resolving}
  >
    ✕
  </button>
</li>

<style>
  .catch-up-entry {
    display: flex;
    align-items: stretch;
    flex-wrap: wrap;
    gap: 4px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .catch-up-entry-action {
    flex-shrink: 0;
    margin: 8px 0 8px 8px;
    padding: 4px 10px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-panel);
    color: var(--text-secondary);
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
  }

  .catch-up-entry-action.primary {
    border: none;
    background: var(--brand);
    color: var(--on-brand);
  }

  .catch-up-entry-action:hover:not(:disabled):not(.primary) {
    background: var(--bg-hover);
  }

  .catch-up-entry-action.primary:hover:not(:disabled) {
    filter: brightness(1.05);
  }

  .catch-up-entry-action:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .catch-up-entry-action:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .catch-up-entry-open {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border: none;
    background: none;
    text-align: left;
    cursor: pointer;
  }

  .catch-up-entry-open:hover {
    background: var(--bg-hover);
  }

  .catch-up-entry-open:disabled {
    cursor: default;
    opacity: 0.6;
  }

  .catch-up-entry-kind {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--bg-panel);
    border: 1px solid var(--border);
    color: var(--text-muted);
    font-size: 0.6875rem;
    font-weight: 600;
    white-space: nowrap;
  }

  .catch-up-entry-kind-action_prompt {
    color: var(--brand);
    border-color: var(--brand);
  }

  .catch-up-entry-location {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 0.875rem;
    color: var(--text-primary);
  }

  .catch-up-entry-resolve {
    flex-shrink: 0;
    width: 36px;
    border: none;
    background: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: 0.875rem;
  }

  .catch-up-entry-resolve:hover:not(:disabled) {
    color: var(--text-secondary);
    background: var(--bg-hover);
  }

  .catch-up-entry-resolve:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
