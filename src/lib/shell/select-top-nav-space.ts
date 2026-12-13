import { get } from 'svelte/store';
import { closeCatchUpDrawer } from '../../stores/catch-up';
import { resetCommonsArea } from '../../stores/commons-ui';
import {
  accountDestination,
  activeChannelId,
  activeHubChannelName,
  activeSquadId,
  activeTopNavTab,
  activeView,
  lastChannelBySquadId,
  lastHubChannelNameBySquadId,
  lastOpenedChannelId,
  lastOpenedSquadId,
  type TopNavTab,
} from '../../stores/navigation';
import { squads } from '../../stores/squads';
import { resolveHubChannelNameForGroupSelection } from '../mls/virtual-channel-bucket';
import { isVirtualHubChannelId } from '../squad/hub-channel-names';

/** Switch DMs / Squads / Commons and remember the squad channel being left. */
export function selectTopNavSpace(id: TopNavTab): void {
  const current = get(activeTopNavTab);
  if (id !== current) {
    const cid = get(activeChannelId);
    const sid = get(activeSquadId);
    if (current === 'squads' && sid && cid && !cid.startsWith('creating-')) {
      lastOpenedSquadId.set(sid);
      lastOpenedChannelId.set(cid);
      lastChannelBySquadId.update((m) => ({ ...m, [sid]: cid }));
      if (isVirtualHubChannelId(cid)) {
        lastHubChannelNameBySquadId.update((m) => {
          const next = { ...m };
          delete next[sid];
          return next;
        });
      } else {
        const squad = get(squads).find((s) => s.id === sid);
        const hub =
          resolveHubChannelNameForGroupSelection(
            squad?.channels ?? [],
            cid,
            get(activeHubChannelName),
          ) ?? '';
        if (hub) lastHubChannelNameBySquadId.update((m) => ({ ...m, [sid]: hub }));
      }
    }
  }
  activeTopNavTab.set(id);
  activeView.set('hub');
  accountDestination.set(null);
  closeCatchUpDrawer();
  if (id === 'commons') resetCommonsArea();
}
