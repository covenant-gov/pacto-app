<script lang="ts">
  import { onMount } from 'svelte';
  import { t } from 'svelte-i18n';
  import Modal from '../ui/Modal.svelte';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { profiles } from '../../stores/profiles';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { queueProfileSync } from '../../lib/api/nostr';
  import { showToast } from '../../stores/toast';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { currentUser } from '../../stores/auth-session';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';

  let {
    npub,
    onClose,
  }: {
    npub: string;
    onClose: () => void;
  } = $props();

  let profile = $derived($profiles[npub]);
  let avatarSrc = $derived(getProfileAvatarSrc(profile));
  let about = $derived(profile?.about?.trim() ?? '');
  let displayName = $derived(
    resolveShownName({
      npub,
      profile,
      chain: {
        selfNpub: $currentUser?.npub,
        usernameState: $usernameState,
        peerClaims: $peerUsernameClaims,
      },
    }).name,
  );

  onMount(() => {
    void queueProfileSync(npub, 'medium', false).catch(() => {});
  });

  async function copyNpub() {
    const ok = await copyTextToClipboard(npub);
    showToast(ok ? $t('messaging.message.copied') : $t('messaging.dm.thread.copyNpubFailed'));
  }

  function truncateNpub(n: string): string {
    if (n.length <= 16) return n;
    return n.slice(0, 8) + '…' + n.slice(-4);
  }
</script>

<Modal titleId="dm-peer-profile-title" onClose={onClose} contentClass="dm-peer-profile-modal">
  <div class="dm-peer-profile">
    <div class="dm-peer-profile-avatar" aria-hidden="true">
      {#if avatarSrc}
        <img src={avatarSrc} alt="" class="dm-peer-profile-avatar-img" />
      {:else}
        <span class="dm-peer-profile-avatar-placeholder">{displayName.charAt(0).toUpperCase()}</span>
      {/if}
    </div>
    <h2 id="dm-peer-profile-title" class="dm-peer-profile-name">
      <VerifiedName {npub} />
    </h2>
    {#if about}
      <p class="dm-peer-profile-about">{about}</p>
    {/if}
    <div class="dm-peer-profile-npub-row">
      <span class="dm-peer-profile-npub" title={npub}>{truncateNpub(npub)}</span>
      <button
        type="button"
        class="dm-peer-profile-copy"
        onclick={copyNpub}
        aria-label={$t('messaging.dm.thread.copyNpub')}
        title={$t('messaging.dm.thread.copyNpub')}
      >
        {$t('messaging.dm.thread.copyNpub')}
      </button>
    </div>
    <div class="dm-peer-profile-actions">
      <button type="button" class="dm-peer-profile-close" onclick={onClose}>
        {$t('messaging.dm.thread.cancel')}
      </button>
    </div>
  </div>
</Modal>

<style>
  .dm-peer-profile {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
    min-width: min(320px, 80vw);
  }

  .dm-peer-profile-avatar {
    width: 72px;
    height: 72px;
    border-radius: 50%;
    overflow: hidden;
    background: var(--bg-hover);
    flex-shrink: 0;
  }

  .dm-peer-profile-avatar-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .dm-peer-profile-avatar-placeholder {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 1.75rem;
    font-weight: 600;
  }

  .dm-peer-profile-name {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .dm-peer-profile-about {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.45;
    color: var(--text-secondary);
    max-width: 36ch;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .dm-peer-profile-npub-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .dm-peer-profile-npub {
    font-size: 0.8125rem;
    color: var(--text-muted);
    font-family: var(--font-mono, ui-monospace, monospace);
  }

  .dm-peer-profile-copy {
    padding: 4px 8px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-secondary);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .dm-peer-profile-copy:hover {
    color: var(--text-primary);
    border-color: var(--brand);
  }

  .dm-peer-profile-actions {
    display: flex;
    justify-content: center;
    width: 100%;
    margin-top: 4px;
  }

  .dm-peer-profile-close {
    padding: 8px 16px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: transparent;
    color: var(--text-secondary);
    font-size: 0.875rem;
    cursor: pointer;
  }

  .dm-peer-profile-close:hover {
    color: var(--text-primary);
  }
</style>
