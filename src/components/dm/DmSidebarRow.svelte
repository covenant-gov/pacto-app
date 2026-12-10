<script lang="ts">
  import { t } from 'svelte-i18n';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { formatUnreadBadgeCount } from '../../lib/dm/dm-unread';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { profiles } from '../../stores/profiles';
  import { unreadCountsByChat, type DmSidebarCategory } from '../../stores/app';
  import userPlaceholder from '../../icons/user-placeholder.svg';

  let {
    npub,
    active = false,
    category = null,
    onclick,
  }: {
    npub: string;
    active?: boolean;
    category?: DmSidebarCategory | null;
    onclick: () => void;
  } = $props();

  let avatarSrc = $derived(getProfileAvatarSrc($profiles[npub]));
  let unread = $derived($unreadCountsByChat[npub] ?? 0);
</script>

<button
  type="button"
  class="dm-row"
  class:active
  onclick={onclick}
  onkeydown={(ev) => ev.key === 'Enter' && onclick()}
>
  <span class="dm-avatar">
    {#if avatarSrc}
      <img src={avatarSrc} alt="" class="dm-avatar-img" />
    {:else}
      <img src={userPlaceholder} alt="" class="dm-avatar-placeholder" />
    {/if}
  </span>
  <span class="dm-name-block">
    <span class="dm-name"><VerifiedName {npub} /></span>
    {#if category}
      <span class="dm-category">{$t(`messaging.dm.navbar.${category}`)}</span>
    {/if}
  </span>
  {#if unread > 0}
    <span
      class="dm-unread-badge"
      aria-label={$t('messaging.dm.navbar.unreadAria', { values: { count: unread } })}
    >
      {formatUnreadBadgeCount(unread)}
    </span>
  {/if}
</button>

<style>
  .dm-row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    margin: 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.9375rem;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.15s;
    outline: none;
    box-sizing: border-box;
  }

  .dm-row:hover,
  .dm-row.active {
    background-color: var(--border-subtle);
    color: var(--text-primary);
  }

  .dm-row:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .dm-avatar {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    overflow: hidden;
    background-color: var(--border-subtle);
  }

  .dm-avatar-img,
  .dm-avatar-placeholder {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .dm-avatar-placeholder {
    opacity: 0.7;
  }

  .dm-name-block {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
  }

  .dm-name {
    width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dm-unread-badge {
    flex-shrink: 0;
    min-width: 20px;
    height: 20px;
    padding: 0 6px;
    border-radius: 999px;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.6875rem;
    font-weight: 700;
    line-height: 20px;
    text-align: center;
  }

  .dm-category {
    font-size: 0.6875rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--text-muted);
  }
</style>
