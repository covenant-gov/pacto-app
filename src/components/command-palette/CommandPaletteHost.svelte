<script lang="ts">
  import { tick } from 'svelte';
  import { t } from 'svelte-i18n';
  import Modal from '../ui/Modal.svelte';
  import CommandPalette from './CommandPalette.svelte';
  import ShortcutSheet from './ShortcutSheet.svelte';
  import { lockFromShortcut, moveConversation, runPaletteCommand } from '../../lib/command-palette/actions';
  import { buildPaletteSections, catchUpPaletteHint, type PaletteLabels } from '../../lib/command-palette/items';
  import { isEditableTarget, matchPaletteShortcut } from '../../lib/command-palette/shortcuts';
  import { selectTopNavSpace } from '../../lib/shell/select-top-nav-space';
  import { closeCommandPalette, commandPaletteOpen, requestCommandPalette } from '../../lib/shell/command-palette';
  import { catchUpEntries } from '../../stores/catch-up';
  import {
    dmList,
    lastOpenedDmByTab,
    lastOpenedChannelId,
    lastOpenedSquadId,
    pendingList,
    pinnedList,
    requestsList,
    squadNavOrder,
    squads,
    type DmTab,
  } from '../../stores/app';
  import { profiles } from '../../stores/profiles';
  import { currentUser } from '../../stores/auth-session';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import { resolveShownName } from '../../lib/username/shown-name';
  import { orderSquads } from '../../lib/squad/squad-nav-order';

  let query = $state('');
  let activeIndex = $state(0);
  let sheetOpen = $state(false);
  let wasOpen = false;

  const dmTabOrder: DmTab[] = ['pinned', 'friends', 'requests', 'pending', 'search'];

  let labels = $derived<PaletteLabels>({
    groups: {
      recent: $t('commandPalette.group.recent'),
      jump: $t('commandPalette.group.jump'),
      actions: $t('commandPalette.group.actions'),
      inbox: $t('commandPalette.group.inbox'),
    },
    wallet: $t('commandPalette.wallet'),
    profile: $t('commandPalette.profile'),
    security: $t('commandPalette.security'),
    settings: $t('commandPalette.settings'),
    appearance: $t('commandPalette.appearance'),
    newMessage: $t('commandPalette.newMessage'),
    newSquad: $t('commandPalette.newSquad'),
    requests: $t('commandPalette.requests'),
    pending: $t('commandPalette.pending'),
    catchUp: $t('commandPalette.catchUp'),
  });

  let dms = $derived.by(() => {
    const seen = new Set<string>();
    const rows: { npub: string; name: string }[] = [];
    for (const entry of [...$pinnedList, ...$dmList, ...$requestsList, ...$pendingList]) {
      if (seen.has(entry.npub)) continue;
      seen.add(entry.npub);
      rows.push({
        npub: entry.npub,
        name: resolveShownName({
          npub: entry.npub,
          profile: $profiles[entry.npub] ?? null,
          chain: {
            selfNpub: $currentUser?.npub,
            usernameState: $usernameState,
            peerClaims: $peerUsernameClaims,
          },
        }).name,
      });
    }
    return rows;
  });

  let ordered = $derived(orderSquads($squads, $squadNavOrder));

  let sections = $derived(
    buildPaletteSections({
      query,
      labels,
      dms,
      squads: ordered.map((squad) => ({
        id: squad.id,
        name: squad.name,
        channels: squad.channels,
      })),
      recentDmNpubs: dmTabOrder
        .map((tab) => $lastOpenedDmByTab[tab])
        .filter((npub): npub is string => !!npub),
      recentSquadId: $lastOpenedSquadId,
      recentChannelId: $lastOpenedChannelId,
      catchUp: $catchUpEntries.map((entry) => ({
        id: entry.id,
        chatId: entry.chatId,
        label: $t(`commandPalette.kind.${entry.kind}`),
        hint: catchUpPaletteHint(
          entry.chatId,
          dms,
          ordered.map((squad) => ({
            id: squad.id,
            name: squad.name,
            channels: squad.channels,
          })),
        ),
      })),
    }),
  );

  let flat = $derived(sections.flatMap((section) => section.items));

  function move(delta: number) {
    if (delta === 0) {
      activeIndex = 0;
      return;
    }
    if (flat.length === 0) return;
    activeIndex = (activeIndex + delta + flat.length) % flat.length;
  }

  function pick(index: number) {
    const item = flat[index];
    if (!item) return;
    runPaletteCommand(item.action);
    closeCommandPalette();
  }

  $effect(() => {
    const open = $commandPaletteOpen;
    if (open && !wasOpen) {
      query = '';
      activeIndex = 0;
      void tick().then(() => {
        requestAnimationFrame(() => {
          document.getElementById('command-palette-input')?.focus();
        });
      });
    }
    wasOpen = open;
  });

  $effect(() => {
    function onKey(event: KeyboardEvent) {
      const action = matchPaletteShortcut(event, { editable: isEditableTarget(event.target) });
      if (!action) return;
      if (action.type === 'palette') {
        event.preventDefault();
        event.stopPropagation();
        sheetOpen = false;
        requestCommandPalette();
        return;
      }
      if ($commandPaletteOpen || sheetOpen) return;
      event.preventDefault();
      event.stopPropagation();
      if (action.type === 'space') selectTopNavSpace(action.tab);
      else if (action.type === 'lock') lockFromShortcut();
      else if (action.type === 'conversation') moveConversation(action.direction);
      else sheetOpen = true;
    }
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
</script>

{#if $commandPaletteOpen}
  <Modal titleId="command-palette-title" contentClass="command-palette-dialog" onClose={closeCommandPalette}>
    <CommandPalette {sections} {activeIndex} bind:query onMove={move} onPick={pick} />
  </Modal>
{/if}

{#if sheetOpen}
  <Modal titleId="shortcut-sheet-title" onClose={() => (sheetOpen = false)}>
    <ShortcutSheet />
  </Modal>
{/if}

<style>
  :global(.command-palette-dialog) {
    align-self: flex-start;
    max-width: 560px;
    margin-top: 12vh;
    padding: 12px;
  }
</style>
