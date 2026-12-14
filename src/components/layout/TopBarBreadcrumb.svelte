<script lang="ts">
  import { MediaQuery } from 'svelte/reactivity';
  import { t } from 'svelte-i18n';
  import { SHELL_NARROW_QUERY } from '../../lib/shell/breakpoints';
  import {
    buildTopBarBreadcrumb,
    omitRedundantSpaceCrumb,
    showWargameChip,
    visibleTopBarCrumbs,
  } from '../../lib/shell/top-bar-breadcrumb';
  import {
    isSquadGovernanceChromeChannelId,
    SETTINGS_CHANNEL_ID,
    TOOLS_CHANNEL_NAME,
  } from '../../lib/squad/hub-channel-names';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { currentUser } from '../../stores/auth-session';
  import {
    accountDestination,
    activeChannelId,
    openAccountSettings,
    activeHubChannelName,
    activeSquadId,
    activeTopNavTab,
    activeView,
    settingsChannelMode,
    squadGovernanceChannelMode,
    squadToolsChannelMode,
  } from '../../stores/navigation';
  import { activeDmId } from '../../stores/dm';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { profiles } from '../../stores/profiles';
  import { squads } from '../../stores/squads';
  import { usernameState } from '../../stores/username';
  import { commonsArea } from '../../stores/commons-ui';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';

  const narrow = new MediaQuery(SHELL_NARROW_QUERY);

  const squad = $derived($squads.find((s) => s.id === $activeSquadId) ?? null);

  function channelName(channelId: string | null, hubName: string | null): string | null {
    if (!squad || !channelId) return null;
    const matches = squad.channels.filter((channel) => channel.groupId === channelId);
    if (hubName && matches.some((channel) => channel.name === hubName)) return hubName;
    return matches[0]?.name ?? null;
  }

  const rawChannelName = $derived(channelName($activeChannelId, $activeHubChannelName));

  const channelLabel = $derived.by(() => {
    if ($activeView !== 'hub' || $activeTopNavTab !== 'squads') return null;
    const id = $activeChannelId;
    if (!id) return null;
    if (isSquadGovernanceChromeChannelId(id)) return $t('nav.topBar.channel.governance');
    if (id === SETTINGS_CHANNEL_ID) return $t('nav.topBar.channel.settings');
    const name = rawChannelName;
    if (!name) return null;
    if (name === 'announcements') return $t('nav.topBar.channel.announcements');
    if (name === 'governance') return $t('nav.topBar.channel.governance');
    if (name === TOOLS_CHANNEL_NAME) return $t('nav.topBar.channel.tools');
    if (name === 'settings') return $t('nav.topBar.channel.settings');
    return name;
  });

  const modeLabel = $derived.by(() => {
    if (!channelLabel) return null;
    const id = $activeChannelId;
    if (isSquadGovernanceChromeChannelId(id)) {
      return $t(`governance.dashboardView.${$squadGovernanceChannelMode}`);
    }
    if (id === SETTINGS_CHANNEL_ID) {
      return $t(`governance.settingsChannelMode.${$settingsChannelMode}`);
    }
    if (rawChannelName === TOOLS_CHANNEL_NAME) {
      return $t(`governance.toolsChannelMode.${$squadToolsChannelMode}`);
    }
    return null;
  });

  const peerLabel = $derived.by(() => {
    if ($activeView !== 'hub' || $activeTopNavTab !== 'dms') return null;
    const npub = $activeDmId?.trim();
    if (!npub) return null;
    const name = resolveShownName({
      npub,
      profile: $profiles[npub] ?? null,
      chain: {
        selfNpub: $currentUser?.npub,
        usernameState: $usernameState,
        peerClaims: $peerUsernameClaims,
      },
    }).name.trim();
    return name || null;
  });

  const wargame = $derived(
    showWargameChip({
      view: $activeView,
      tab: $activeTopNavTab,
      channelId: $activeChannelId,
    }),
  );

  const commonsAreaLabel = $derived.by(() => {
    if ($activeView !== 'hub' || $activeTopNavTab !== 'commons') return null;
    const area = $commonsArea;
    if (area === 'explorer') return null;
    return $t(`commons.areas.${area}`);
  });

  const spaceLabel = $derived($t(`nav.topNavbar.tabs.${$activeTopNavTab}`));

  const crumbs = $derived(
    omitRedundantSpaceCrumb(
      visibleTopBarCrumbs(
        buildTopBarBreadcrumb({
          view: $activeView,
          destination: $accountDestination,
          tab: $activeTopNavTab,
          labels: {
            account: $t('nav.topBar.account'),
            profile: $t('nav.navbar.profile'),
            wallet: $t('wallet.walletTitle'),
            settings: $t('nav.navbar.settings'),
            security: $t('nav.settings.sections.securityBackup'),
            dms: $t('nav.topNavbar.tabs.dms'),
            squads: $t('nav.topNavbar.tabs.squads'),
            commons: $t('nav.topNavbar.tabs.commons'),
            catchUp: $t('nav.topBar.catchUpAria'),
            calendar: $t('nav.topNavbar.tabs.calendar'),
          },
          squadName: $activeTopNavTab === 'squads' ? (squad?.name ?? null) : null,
          channelLabel,
          modeLabel,
          peerLabel,
          commonsAreaLabel,
          wargame,
        }),
        narrow.current,
      ),
      spaceLabel,
    ),
  );

  const commonsAreaBack = $derived(
    $activeView === 'hub' &&
      $activeTopNavTab === 'commons' &&
      $commonsArea !== 'explorer' &&
      crumbs.length > 1
  );
</script>

<div class="trail">
  {#if crumbs.length > 0}
  <nav class="crumbs" aria-label={$t('nav.topBar.breadcrumbAria')}>
    {#each crumbs as crumb, index (index)}
      {#if index > 0}
        <span class="sep" aria-hidden="true">›</span>
      {/if}
      {#if index === 0 && crumbs.length > 1 && $activeView === 'settings' && $accountDestination === 'security'}
        <button type="button" class="crumb crumb-link" onclick={() => openAccountSettings()}>
          {crumb}
        </button>
      {:else if index === 0 && commonsAreaBack}
        <button type="button" class="crumb crumb-link" onclick={() => openCommonsArea('explorer')}>
          {crumb}
        </button>
      {:else}
        <span class="crumb" class:crumb-current={index === crumbs.length - 1}>{crumb}</span>
      {/if}
    {/each}
  </nav>
  {/if}
  {#if wargame}
    <span class="wargame-chip">{$t('governance.stack.wargame')}</span>
  {/if}
</div>

<style>
  .trail {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .crumbs {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    color: var(--text-secondary);
    font-size: 0.8125rem;
  }

  .crumb {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .crumb-current {
    color: var(--text-primary);
  }

  .crumb-link {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    cursor: pointer;
  }

  .crumb-link:hover {
    color: var(--text-primary);
  }

  .crumb-link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
    border-radius: 4px;
  }

  .sep {
    flex-shrink: 0;
    color: var(--text-muted);
  }

  .wargame-chip {
    flex-shrink: 0;
    padding: 1px 8px;
    border-radius: 999px;
    background: var(--warning-soft);
    color: var(--warning);
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.4;
  }
</style>
