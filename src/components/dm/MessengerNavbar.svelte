<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import Pin from '@lucide/svelte/icons/pin';
  import Users from '@lucide/svelte/icons/users';
  import {
    activeDmTab,
    activeDmId,
    activeView,
    composingNewChat,
    currentNpubForPersistence,
    dmList,
    dmRequestMetaByNpub,
    dmRequestsDot,
    dmSpaceUnreadCount,
    pendingList,
    pinnedList,
    requestsList,
    unreadCountsByChat,
    type DmEntry,
    type DmTab,
  } from '../../stores/app';
  import { formatUnreadBadgeCount, sumUnreadForChats } from '../../lib/dm/dm-unread';
  import { collectDmSearchHits } from '../../lib/dm/dm-sidebar-search';
  import { dmRequestSummary, partitionRequestsByTier } from '../../lib/dm/dm-request-summary';
  import {
    dmSidebarSectionsCollapsed,
    setDmSidebarSectionCollapsed,
  } from '../../lib/dm/dm-sidebar-sections';
  import { profiles } from '../../stores/profiles';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { currentUser } from '../../stores/auth-session';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import plusCircleIcon from '../../icons/plus-circle.svg';
  import { persistenceKey } from '../../stores/persistence-context';
  import { t } from 'svelte-i18n';
  import { acceptDmRequests, blockedDmNpubs } from '../../stores/dm';
  import { startDeleteDmChat } from '../../lib/dm/delete-dm-chat';
  import { toggleDmBlock } from '../../lib/api/nostr';
  import { allSelected, nextSelectedSet, toggleSelected } from '../../lib/dm/request-inbox';
  import PendingWelcomeRequests from './PendingWelcomeRequests.svelte';
  import { offeredWelcomeList } from '../../lib/invites/pending-welcomes-store';
  import { isEditableTarget } from '../../lib/command-palette/shortcuts';
  import ResizableSidebar from '../ui/ResizableSidebar.svelte';
  import DmSidebarRow from './DmSidebarRow.svelte';
  import DmSidebarSection from './DmSidebarSection.svelte';
  import DmMessageRequestsEntry from './DmMessageRequestsEntry.svelte';

  const tabs: DmTab[] = ['friends', 'requests', 'pending'];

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

  let dmSearchQuery = $state('');
  let searchInput: HTMLInputElement | undefined = $state();
  let spamCollapsed = $state(true);
  let selectedNpubs = $state(new Set<string>());
  let bulkBusy = $state(false);

  let searching = $derived(dmSearchQuery.trim() !== '');

  let searchHits = $derived.by(() => {
    if (!searching) return [];
    return collectDmSearchHits(
      [
        { category: 'pinned', entries: $pinnedList as DmEntry[] },
        { category: 'friends', entries: $dmList as DmEntry[] },
        { category: 'requests', entries: $requestsList as DmEntry[] },
        { category: 'pending', entries: $pendingList as DmEntry[] },
      ],
      dmSearchQuery,
      (entry) => ({
        npub: entry.npub,
        shownName: displayName(entry),
        nickname: $profiles[entry.npub]?.nickname,
      }),
    );
  });

  let requestBuckets = $derived(partitionRequestsByTier($requestsList as DmEntry[], $dmRequestMetaByNpub));
  let requestSummary = $derived(
    dmRequestSummary($offeredWelcomeList.length, $requestsList as DmEntry[], $dmRequestMetaByNpub),
  );

  let pinnedUnread = $derived(
    sumUnreadForChats($unreadCountsByChat, ($pinnedList as DmEntry[]).map((e) => e.npub)),
  );
  let friendsUnread = $derived(
    sumUnreadForChats($unreadCountsByChat, ($dmList as DmEntry[]).map((e) => e.npub)),
  );

  let widthPersistKey = $derived(
    $currentNpubForPersistence
      ? (persistenceKey('pacto_dm_sidebar_width') ?? undefined)
      : undefined,
  );

  function selectDm(npub: string) {
    $activeDmId = npub;
  }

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

  $effect(() => {
    if ($activeDmTab === 'requests') {
      spamCollapsed = true;
    } else {
      selectedNpubs = new Set();
    }
  });

  function knownNpubs(): string[] {
    return requestBuckets.known.map((e) => e.npub);
  }

  function unknownNpubs(): string[] {
    return requestBuckets.unknown.map((e) => e.npub);
  }

  function spamNpubs(): string[] {
    return requestBuckets.spam.map((e) => e.npub);
  }

  function toggleTier(npubs: string[], checked: boolean): void {
    selectedNpubs = nextSelectedSet(selectedNpubs, npubs, checked);
  }

  function toggleOne(npub: string): void {
    selectedNpubs = toggleSelected(selectedNpubs, npub);
  }

  function clearSelection(): void {
    selectedNpubs = new Set();
  }

  async function bulkAccept(): Promise<void> {
    const npubs = [...selectedNpubs];
    if (npubs.length === 0 || bulkBusy) return;
    bulkBusy = true;
    try {
      await acceptDmRequests(npubs);
      clearSelection();
    } finally {
      bulkBusy = false;
    }
  }

  function bulkDecline(): void {
    const npubs = [...selectedNpubs];
    if (npubs.length === 0 || bulkBusy) return;
    for (const npub of npubs) startDeleteDmChat(npub);
    clearSelection();
  }

  async function bulkBlock(): Promise<void> {
    const npubs = [...selectedNpubs];
    if (npubs.length === 0 || bulkBusy) return;
    bulkBusy = true;
    try {
      for (const npub of npubs) {
        const nowBlocked = await toggleDmBlock(npub);
        if (nowBlocked) {
          blockedDmNpubs.update((s) => new Set(s).add(npub));
        }
      }
      if (npubs.includes($activeDmId ?? '')) $activeDmId = null;
      clearSelection();
    } finally {
      bulkBusy = false;
    }
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (isEditableTarget(event.target)) return;
    event.preventDefault();
    searchInput?.focus();
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<ResizableSidebar
  sidebarClass="messenger-navbar"
  leftOffset={64}
  persistKey={widthPersistKey}
>
  <div class="messenger-header">
    <div class="messenger-header-row">
      <h2 class="messenger-title">{$t('messaging.dm.navbar.messages')}</h2>
      <button
        type="button"
        class="dm-compose"
        aria-label={$t('nav.navbar.addButton.dms')}
        onclick={startNewChat}
      >
        <img src={plusCircleIcon} alt="" />
      </button>
    </div>
    <div class="dm-tabs" role="tablist" aria-label={$t('nav.topNavbar.tabs.dms')}>
      {#each tabs as tab (tab)}
        <button
          type="button"
          class="dm-tab"
          class:active={$activeDmTab === tab}
          role="tab"
          aria-selected={$activeDmTab === tab}
          aria-label={$t(`nav.navbar.dmTabs.${tab}`)}
          onclick={() => selectDmTab(tab)}
        >
          <span class="dm-tab-label">{$t(`nav.navbar.dmTabs.${tab}`)}</span>
          {#if tab === 'friends' && $dmSpaceUnreadCount > 0}
            <span
              class="dm-tab-count"
              aria-label={$t('messaging.dm.navbar.friendsUnreadAria', {
                values: { count: $dmSpaceUnreadCount },
              })}
            >
              {formatUnreadBadgeCount($dmSpaceUnreadCount)}
            </span>
          {:else if tab === 'requests' && $dmRequestsDot}
            <span class="dm-tab-dot muted" aria-hidden="true"></span>
          {:else if tab === 'pending' && $pendingList.length > 0}
            <span
              class="dm-tab-count muted"
              aria-label={$t('messaging.dm.navbar.pendingCountAria', {
                values: { count: $pendingList.length },
              })}
            >
              {$pendingList.length}
            </span>
          {/if}
        </button>
      {/each}
    </div>
  </div>

  <div class="messenger-search-wrap">
    <label class="messenger-search-label" for="messenger-dm-search">{$t('messaging.dm.navbar.searchLabel')}</label>
    <span class="messenger-search-field">
      <Search size={14} aria-hidden="true" />
      <input
        id="messenger-dm-search"
        bind:this={searchInput}
        type="search"
        class="messenger-search-input"
        placeholder={$t('messaging.dm.navbar.searchPlaceholder')}
        bind:value={dmSearchQuery}
        autocomplete="off"
        spellcheck="false"
        aria-label={$t('messaging.dm.navbar.searchAria')}
      />
    </span>
  </div>

  <div class="dm-list-container">
    {#if searching}
      {#if searchHits.length > 0}
        <ul class="dm-list" role="list">
          {#each searchHits as hit (hit.entry.npub)}
            <li>
              <DmSidebarRow
                npub={hit.entry.npub}
                active={$activeDmId === hit.entry.npub}
                category={hit.category}
                onclick={() => selectDm(hit.entry.npub)}
              />
            </li>
          {/each}
        </ul>
      {:else}
        <div class="empty-state">
          <p>{$t('messaging.dm.navbar.noMatches')}</p>
        </div>
      {/if}
    {:else if $activeDmTab === 'friends'}
      <DmSidebarSection
        title={$t('messaging.dm.navbar.sectionPinned')}
        panelId="dm-section-pinned"
        icon={Pin}
        collapsed={$dmSidebarSectionsCollapsed.pinned}
        counts={pinnedUnread > 0
          ? `${formatUnreadBadgeCount(pinnedUnread)} ${$t('messaging.dm.navbar.pinnedSynced', { values: { count: $pinnedList.length } })}`
          : $t('messaging.dm.navbar.pinnedSynced', { values: { count: $pinnedList.length } })}
        ontoggle={() => setDmSidebarSectionCollapsed('pinned', !$dmSidebarSectionsCollapsed.pinned)}
      >
        {#if $pinnedList.length > 0}
          <ul class="dm-list" role="list">
            {#each $pinnedList as row (row.npub)}
              <li>
                <DmSidebarRow
                  npub={row.npub}
                  active={$activeDmId === row.npub}
                  showPinMark
                  onclick={() => selectDm(row.npub)}
                />
              </li>
            {/each}
          </ul>
        {:else}
          <div class="empty-state compact">
            <p>{$t('messaging.dm.navbar.noPinnedDms')}</p>
          </div>
        {/if}
      </DmSidebarSection>
      <DmSidebarSection
        title={$t('messaging.dm.navbar.sectionFriends')}
        panelId="dm-section-friends"
        icon={Users}
        collapsed={$dmSidebarSectionsCollapsed.friends}
        counts={friendsUnread > 0
          ? `${formatUnreadBadgeCount(friendsUnread)} ${$dmList.length}`
          : String($dmList.length)}
        ontoggle={() => setDmSidebarSectionCollapsed('friends', !$dmSidebarSectionsCollapsed.friends)}
      >
        {#if $dmList.length > 0}
          <ul class="dm-list" role="list">
            {#each $dmList as row (row.npub)}
              <li>
                <DmSidebarRow
                  npub={row.npub}
                  active={$activeDmId === row.npub}
                  onclick={() => selectDm(row.npub)}
                />
              </li>
            {/each}
          </ul>
        {:else}
          <div class="empty-state compact">
            <p>{$t('messaging.dm.navbar.noDmsYet')}</p>
          </div>
        {/if}
      </DmSidebarSection>
    {:else if $activeDmTab === 'requests'}
      <h3 class="dm-tier-heading">{$t('messaging.dm.navbar.tierInvites')}</h3>
      <PendingWelcomeRequests />
      <h3 class="dm-tier-heading">
        <label class="tier-select">
          <input
            type="checkbox"
            checked={allSelected(selectedNpubs, knownNpubs())}
            disabled={requestBuckets.known.length === 0}
            aria-label={$t('messaging.dm.navbar.selectAllInTierAria', {
              values: { tier: $t('messaging.dm.navbar.tierKnown') },
            })}
            onchange={(ev) => toggleTier(knownNpubs(), (ev.currentTarget as HTMLInputElement).checked)}
          />
        </label>
        {$t('messaging.dm.navbar.tierKnown')}
        {#if requestBuckets.known.length > 0}
          <span class="dm-tier-count muted">{requestBuckets.known.length}</span>
        {/if}
      </h3>
      {#if requestBuckets.known.length > 0}
        <ul class="dm-list" role="list">
          {#each requestBuckets.known as row (row.npub)}
            <li>
              <DmSidebarRow
                npub={row.npub}
                active={$activeDmId === row.npub}
                selectable
                selected={selectedNpubs.has(row.npub)}
                onclick={() => selectDm(row.npub)}
                ontoggleSelect={() => toggleOne(row.npub)}
              />
            </li>
          {/each}
        </ul>
      {/if}
      <h3 class="dm-tier-heading">
        <label class="tier-select">
          <input
            type="checkbox"
            checked={allSelected(selectedNpubs, unknownNpubs())}
            disabled={requestBuckets.unknown.length === 0}
            aria-label={$t('messaging.dm.navbar.selectAllInTierAria', {
              values: { tier: $t('messaging.dm.navbar.tierUnknown') },
            })}
            onchange={(ev) => toggleTier(unknownNpubs(), (ev.currentTarget as HTMLInputElement).checked)}
          />
        </label>
        {$t('messaging.dm.navbar.tierUnknown')}
        {#if requestBuckets.unknown.length > 0}
          <span class="dm-tier-count">{requestBuckets.unknown.length}</span>
        {/if}
      </h3>
      {#if requestBuckets.unknown.length > 0}
        <ul class="dm-list" role="list">
          {#each requestBuckets.unknown as row (row.npub)}
            <li>
              <DmSidebarRow
                npub={row.npub}
                active={$activeDmId === row.npub}
                selectable
                selected={selectedNpubs.has(row.npub)}
                hideUnread
                onclick={() => selectDm(row.npub)}
                ontoggleSelect={() => toggleOne(row.npub)}
              />
            </li>
          {/each}
        </ul>
      {/if}
      <div class="spam-heading-row">
        <label class="tier-select">
          <input
            type="checkbox"
            checked={allSelected(selectedNpubs, spamNpubs())}
            disabled={requestBuckets.spam.length === 0}
            aria-label={$t('messaging.dm.navbar.selectAllInTierAria', {
              values: { tier: $t('messaging.dm.navbar.tierSpam') },
            })}
            onchange={(ev) => toggleTier(spamNpubs(), (ev.currentTarget as HTMLInputElement).checked)}
          />
        </label>
        <div class="spam-section">
          <DmSidebarSection
            title={$t('messaging.dm.navbar.tierSpam')}
            panelId="dm-section-spam"
            collapsed={spamCollapsed}
            counts={$t('messaging.dm.navbar.spamCaption', {
              values: { count: requestBuckets.spam.length },
            })}
            ontoggle={() => (spamCollapsed = !spamCollapsed)}
          >
            {#if requestBuckets.spam.length > 0}
              <ul class="dm-list" role="list">
                {#each requestBuckets.spam as row (row.npub)}
                  <li>
                    <DmSidebarRow
                      npub={row.npub}
                      active={$activeDmId === row.npub}
                      selectable
                      selected={selectedNpubs.has(row.npub)}
                      hideUnread
                      onclick={() => selectDm(row.npub)}
                      ontoggleSelect={() => toggleOne(row.npub)}
                    />
                  </li>
                {/each}
              </ul>
            {/if}
          </DmSidebarSection>
        </div>
      </div>
      {#if $offeredWelcomeList.length === 0 && $requestsList.length === 0}
        <div class="empty-state">
          <p>{$t('messaging.dm.navbar.noRequests')}</p>
        </div>
      {/if}
    {:else if $pendingList.length > 0}
      <ul class="dm-list" role="list">
        {#each $pendingList as row (row.npub)}
          <li>
            <DmSidebarRow
              npub={row.npub}
              active={$activeDmId === row.npub}
              onclick={() => selectDm(row.npub)}
            />
          </li>
        {/each}
      </ul>
    {:else}
      <div class="empty-state">
        <p>{$t('messaging.dm.navbar.noPendingChats')}</p>
      </div>
    {/if}
  </div>

  {#if !searching && $activeDmTab === 'friends'}
    <DmMessageRequestsEntry summary={requestSummary} onclick={() => selectDmTab('requests')} />
  {/if}
  {#if $activeDmTab === 'requests' && selectedNpubs.size > 0}
    <div class="dm-bulk-bar" role="toolbar" aria-label={$t('messaging.dm.navbar.bulkBarAria')}>
      <button type="button" class="bulk-btn" disabled={bulkBusy} onclick={() => void bulkAccept()}>
        {$t('messaging.dm.navbar.bulkAccept')}
      </button>
      <button type="button" class="bulk-btn" disabled={bulkBusy} onclick={bulkDecline}>
        {$t('messaging.dm.navbar.bulkDecline')}
      </button>
      <button type="button" class="bulk-btn" disabled={bulkBusy} onclick={() => void bulkBlock()}>
        {$t('messaging.dm.navbar.bulkBlock')}
      </button>
    </div>
  {/if}
</ResizableSidebar>

<style>
  :global(.messenger-navbar) {
    height: 100%;
    background-color: var(--bg-panel);
    display: flex;
    flex-direction: column;
    position: relative;
    flex-shrink: 0;
    border-left: 1px solid var(--border-subtle);
    min-width: 0;
  }

  .messenger-header {
    padding: 8px 12px 10px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .messenger-header-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
  }

  .dm-compose {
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
    flex-shrink: 0;
  }

  .dm-compose img {
    width: 18px;
    height: 18px;
    filter: var(--icon-dropdown-filter);
  }

  .dm-compose:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dm-compose:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .dm-tabs {
    display: flex;
    gap: 2px;
    min-width: 0;
  }

  .dm-tab {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 0;
    flex: 1;
    height: 28px;
    padding: 0 6px;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
    position: relative;
    font: inherit;
    font-size: 0.75rem;
    font-weight: 600;
  }

  .dm-tab:hover,
  .dm-tab.active {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .dm-tab:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .dm-tab-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dm-tab-count {
    flex-shrink: 0;
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.625rem;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }

  .dm-tab-count.muted {
    background: var(--text-muted);
    color: var(--bg-panel);
  }

  .dm-tab-dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--brand);
  }

  .dm-tab-dot.muted {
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

  .messenger-search-field {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    box-sizing: border-box;
    padding: 0 8px;
    color: var(--text-muted);
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
  }

  .messenger-search-field:focus-within {
    border-color: var(--brand);
    box-shadow: 0 0 0 1px var(--brand);
    color: var(--text-primary);
  }

  .messenger-search-input {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    padding: 8px 0;
    font-size: 0.875rem;
    font-family: inherit;
    color: var(--text-primary);
    background: transparent;
    border: none;
    outline: none;
  }

  .messenger-search-input::placeholder {
    color: var(--text-muted);
  }

  .dm-list-container {
    flex: 1;
    overflow-y: auto;
    padding: 8px 0;
    min-height: 0;
  }

  .dm-list {
    list-style: none;
    margin: 0;
    padding: 0 8px;
    display: flex;
    flex-direction: column;
  }

  .dm-tier-heading {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 8px 12px 4px;
    font-size: 0.75rem;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-muted);
  }

  .dm-tier-count {
    min-width: 16px;
    height: 16px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.625rem;
    font-weight: 700;
    line-height: 16px;
    text-align: center;
  }

  .dm-tier-count.muted {
    background: var(--text-muted);
    color: var(--bg-panel);
  }

  .empty-state {
    display: flex;
    align-items: center;
    justify-content: center;
    color: var(--text-muted);
    font-size: 0.875rem;
    padding: 16px;
  }

  .empty-state.compact {
    padding: 8px 16px;
    justify-content: flex-start;
  }

  .empty-state p {
    margin: 0;
  }

  .tier-select {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }

  .tier-select input {
    margin: 0;
    accent-color: var(--brand);
  }

  .spam-heading-row {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    padding-left: 12px;
  }

  .spam-section {
    flex: 1;
    min-width: 0;
  }

  .spam-heading-row :global(.dm-section-toggle) {
    padding-left: 6px;
  }

  .dm-bulk-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 12px;
    border-top: 1px solid var(--border-subtle);
    background: var(--bg-panel);
    flex-shrink: 0;
    position: sticky;
    bottom: 0;
  }

  .bulk-btn {
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 6px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.75rem;
    cursor: pointer;
  }

  .bulk-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .bulk-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 1px;
  }
</style>
