<script lang="ts">
  import {
    activeDmTab,
    dmList,
    pendingList,
    requestsList,
    pinnedList,
    activeDmId,
    allDmEntriesUnified,
    dmChatsByNpub,
    pinnedDmNpubs,
    dmSidebarCategoryForNpub,
    unreadCountsByChat,
    type DmEntry,
    type DmTab,
    type DmSidebarCategory,
  } from '../../stores/app';
  import { formatUnreadBadgeCount } from '../../lib/dm/dm-unread';
  import { profiles } from '../../stores/profiles';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { resolveShownName } from '../../lib/username/shown-name';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { currentUser } from '../../stores/auth-session';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import userPlaceholder from '../../icons/user-placeholder.svg';
  import pinIcon from '../../icons/pin.svg';
  import friendsIcon from '../../icons/friends.svg';
  import requestsIcon from '../../icons/requests.svg';
  import pendingIcon from '../../icons/pending.svg';
  import searchIcon from '../../icons/search.svg';
  import plusCircleIcon from '../../icons/plus-circle.svg';
  import { activeView, composingNewChat, dmTabHasUnread } from '../../stores/app';
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import PendingWelcomeRequests from './PendingWelcomeRequests.svelte';
  import { offeredWelcomeList } from '../../lib/invites/pending-welcomes-store';

  let title = $derived($t(`messaging.dm.navbar.${$activeDmTab}`));

  function displayName(entry: DmEntry): string {
    return resolveShownName({
      npub: entry.npub,
      profile: $profiles[entry.npub] ?? null,
      chain: {
        selfNpub: $currentUser?.npub,
        usernameState: $usernameState,
        peerClaims: $peerUsernameClaims,
      },
    }).name;
  }

  /** Search tab: filter unified list by npub or display name (case-insensitive substring). */
  let dmSearchQuery = $state('');

  function matchesDmSearch(entry: DmEntry, rawQuery: string): boolean {
    const q = rawQuery.trim().toLowerCase();
    if (!q) return true;
    if (entry.npub.toLowerCase().includes(q)) return true;
    return displayName(entry).toLowerCase().includes(q);
  }

  function tabSourceList(tab: DmTab): DmEntry[] {
    if (tab === 'friends') return $dmList as DmEntry[];
    if (tab === 'requests') return $requestsList as DmEntry[];
    if (tab === 'pending') return $pendingList as DmEntry[];
    if (tab === 'pinned') return $pinnedList as DmEntry[];
    return $allDmEntriesUnified as DmEntry[];
  }

  let filteredEntries = $derived.by(() => {
    const tab = $activeDmTab;
    const list = tabSourceList(tab);
    if (tab === 'search' && dmSearchQuery.trim() !== '') {
      return list.filter((e) => matchesDmSearch(e, dmSearchQuery));
    }
    return list;
  });

  function categoryLabel(cat: DmSidebarCategory): string {
    const tFn = get(t);
    return tFn(`messaging.dm.navbar.${cat}`);
  }

  function selectDm(npub: string) {
    $activeDmId = npub;
  }

  const dmBuckets: { tab: DmTab; icon: string }[] = [
    { tab: 'pinned', icon: pinIcon },
    { tab: 'friends', icon: friendsIcon },
    { tab: 'requests', icon: requestsIcon },
    { tab: 'pending', icon: pendingIcon },
    { tab: 'search', icon: searchIcon },
  ];

  function selectDmTab(tab: DmTab) {
    $activeDmTab = tab;
    $activeView = 'hub';
    $composingNewChat = false;
  }

  function startNewChat() {
    $composingNewChat = true;
    $activeView = 'hub';
    $activeDmTab = 'pending';
    $activeDmId = null;
  }

  function bucketHasUnread(tab: DmTab): boolean {
    if (tab === 'search') return false;
    return $dmTabHasUnread[tab];
  }

  let width = $state(240);
  let isResizing = false;
  const minWidth = 180;
  const maxWidth = 400;

  function startResize() {
    isResizing = true;
  }

  function onMouseMove(event: MouseEvent) {
    if (!isResizing) return;
    const newWidth = event.clientX - 64;
    width = Math.max(minWidth, Math.min(maxWidth, newWidth));
  }

  function stopResize() {
    isResizing = false;
  }
</script>

<svelte:window
  onmousemove={onMouseMove}
  onmouseup={stopResize}
/>

<div class="messenger-navbar" style="width: {width}px;">
  <div class="messenger-header">
    <div class="messenger-header-row">
      <h2 class="messenger-title">{title}</h2>
      <button
        type="button"
        class="dm-compose"
        aria-label={$t('nav.navbar.addButton.dms')}
        onclick={startNewChat}
      >
        <img src={plusCircleIcon} alt="" />
      </button>
    </div>
    <div class="dm-buckets" role="tablist" aria-label={$t('nav.topNavbar.tabs.dms')}>
      {#each dmBuckets as bucket (bucket.tab)}
        <button
          type="button"
          class="dm-bucket"
          class:active={$activeDmTab === bucket.tab}
          role="tab"
          aria-selected={$activeDmTab === bucket.tab}
          aria-label={$t(`nav.navbar.dmTabs.${bucket.tab}`)}
          title={$t(`nav.navbar.dmTabs.${bucket.tab}`)}
          onclick={() => selectDmTab(bucket.tab)}
        >
          <img src={bucket.icon} alt="" />
          {#if bucketHasUnread(bucket.tab)}
            <span
              class="dm-bucket-dot"
              class:muted={bucket.tab === 'requests'}
              aria-hidden="true"
            ></span>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  {#if $activeDmTab === 'search'}
    <div class="messenger-search-wrap">
      <label class="messenger-search-label" for="messenger-dm-search">{$t('messaging.dm.navbar.searchLabel')}</label>
      <input
        id="messenger-dm-search"
        type="search"
        class="messenger-search-input"
        placeholder={$t('messaging.dm.navbar.searchPlaceholder')}
        bind:value={dmSearchQuery}
        autocomplete="off"
        spellcheck="false"
        aria-label={$t('messaging.dm.navbar.searchAria')}
      />
    </div>
  {/if}

  <div class="dm-list-container">
    {#if $activeDmTab === 'requests'}
      <PendingWelcomeRequests />
    {/if}
    {#if filteredEntries.length > 0}
      <ul class="dm-list" role="list">
        {#each filteredEntries as raw ((raw as DmEntry).npub)}
          {@const row = raw as DmEntry}
          {@const avatarSrc = getProfileAvatarSrc($profiles[row.npub])}
          {@const cat =
            $activeDmTab === 'search'
              ? dmSidebarCategoryForNpub(row.npub, $dmChatsByNpub, $pinnedDmNpubs)
              : null}
          {@const unread = $unreadCountsByChat[row.npub] ?? 0}
          <li>
            <button
              type="button"
              class="dm-row"
              class:active={$activeDmId === row.npub}
              onclick={() => selectDm(row.npub)}
              onkeydown={(ev) => ev.key === 'Enter' && selectDm(row.npub)}
            >
              <span class="dm-avatar">
                {#if avatarSrc}
                  <img src={avatarSrc} alt="" class="dm-avatar-img" />
                {:else}
                  <img src={userPlaceholder} alt="" class="dm-avatar-placeholder" />
                {/if}
              </span>
              <span class="dm-name-block">
                <span class="dm-name"><VerifiedName npub={row.npub} /></span>
                {#if cat}
                  <span class="dm-category">{categoryLabel(cat)}</span>
                {/if}
              </span>
              {#if unread > 0}
                <span class="dm-unread-badge" aria-label={$t('messaging.dm.navbar.unreadAria', { values: { count: unread } })}>
                  {formatUnreadBadgeCount(unread)}
                </span>
              {/if}
            </button>
          </li>
        {/each}
      </ul>
    {:else if $activeDmTab !== 'requests' || $offeredWelcomeList.length === 0}
      <div class="empty-state">
        <p>
          {$activeDmTab === 'search' && dmSearchQuery.trim() !== ''
            ? $t('messaging.dm.navbar.noMatches')
            : $activeDmTab === 'search'
              ? $t('messaging.dm.navbar.noDmsYet')
              : $activeDmTab === 'friends'
                ? $t('messaging.dm.navbar.noDmsYet')
                : $activeDmTab === 'requests'
                  ? $t('messaging.dm.navbar.noRequests')
                  : $activeDmTab === 'pending'
                    ? $t('messaging.dm.navbar.noPendingChats')
                    : $t('messaging.dm.navbar.noPinnedDms')}
        </p>
      </div>
    {/if}
  </div>

  <button
    class="resize-handle"
    onmousedown={startResize}
    aria-label={$t('messaging.dm.navbar.resizeSidebar')}
    type="button"
  ></button>
</div>

<style>
  .messenger-navbar {
    height: 100%;
    background-color: var(--bg-panel);
    display: flex;
    flex-direction: column;
    position: relative;
    flex-shrink: 0;
    border-left: 1px solid var(--border-subtle);
  }

  .messenger-header {
    padding: 8px 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-bottom: 1px solid var(--border-subtle);
    box-shadow: 0 1px 0 rgba(0, 0, 0, 0.2);
  }

  .messenger-header-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
  }

  .dm-compose,
  .dm-bucket {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    position: relative;
    flex-shrink: 0;
  }

  .dm-compose img,
  .dm-bucket img {
    width: 18px;
    height: 18px;
    filter: var(--icon-dropdown-filter);
  }

  .dm-compose:hover,
  .dm-bucket:hover,
  .dm-bucket.active {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dm-bucket.active img {
    filter: none;
  }

  .dm-compose:focus-visible,
  .dm-bucket:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .dm-buckets {
    display: flex;
    gap: 4px;
  }

  .dm-bucket-dot {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--brand);
  }

  .dm-bucket-dot.muted {
    background: var(--text-muted);
  }

  .messenger-title {
    flex: 1;
    min-width: 0;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
    margin: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .messenger-search-wrap {
    padding: 8px 12px 10px;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .messenger-search-label {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .messenger-search-input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    font-size: 0.875rem;
    font-family: inherit;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    outline: none;
  }

  .messenger-search-input::placeholder {
    color: var(--text-muted);
  }

  .messenger-search-input:focus {
    border-color: var(--brand);
    box-shadow: 0 0 0 1px var(--brand);
  }

  .dm-list-container {
    flex: 1;
    overflow-y: auto;
    padding: 8px 0;
  }

  .dm-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }

  .dm-row {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 12px;
    margin: 0 8px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--text-primary);
    font-size: 0.9375rem;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.15s;
    outline: none;
  }

  .dm-row:hover {
    background-color: var(--border-subtle);
  }

  .dm-row:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: -2px;
  }

  .dm-row.active {
    background-color: var(--border-subtle);
    color: var(--text-primary);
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

  .empty-state {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
    font-size: 0.875rem;
    padding: 16px;
  }

  .resize-handle {
    position: absolute;
    top: 0;
    right: 0;
    width: 4px;
    height: 100%;
    cursor: ew-resize;
    background-color: transparent;
    transition: background-color 0.15s;
    border: none;
    padding: 0;
    outline: none;
  }

  .resize-handle:hover,
  .resize-handle:focus {
    background-color: var(--brand);
  }
</style>
