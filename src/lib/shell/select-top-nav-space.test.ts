import { afterEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import { SQUAD_GOVERNANCE_CHANNEL_ID } from '../squad/hub-channel-names';
import {
  activeChannelId,
  activeHubChannelName,
  activeSquadId,
  activeTopNavTab,
  activeView,
  accountDestination,
  lastChannelBySquadId,
  lastHubChannelNameBySquadId,
  lastOpenedChannelId,
  lastOpenedSquadId,
} from '../../stores/navigation';
import { squads, type Squad } from '../../stores/squads';
import { selectTopNavSpace } from './select-top-nav-space';

const squad = {
  id: 'squad-1',
  name: 'Pacto Core',
  channels: [{ name: 'general', groupId: 'group-1', order: 0 }],
  kind: 'squad',
  createdAt: 0,
  updatedAt: 0,
} as Squad;

describe('selectTopNavSpace', () => {
  afterEach(() => {
    activeTopNavTab.set('squads');
    activeView.set('hub');
    activeSquadId.set(null);
    activeChannelId.set(null);
    activeHubChannelName.set(null);
    accountDestination.set(null);
    lastOpenedSquadId.set(null);
    lastOpenedChannelId.set(null);
    lastChannelBySquadId.set({});
    lastHubChannelNameBySquadId.set({});
    squads.set([]);
  });

  it('persists the squad channel when leaving Squads', () => {
    squads.set([squad]);
    activeTopNavTab.set('squads');
    activeSquadId.set('squad-1');
    activeChannelId.set('group-1');
    activeHubChannelName.set('general');
    accountDestination.set('profile');

    selectTopNavSpace('dms');

    expect(get(activeTopNavTab)).toBe('dms');
    expect(get(activeView)).toBe('hub');
    expect(get(accountDestination)).toBeNull();
    expect(get(lastOpenedSquadId)).toBe('squad-1');
    expect(get(lastOpenedChannelId)).toBe('group-1');
    expect(get(lastChannelBySquadId)['squad-1']).toBe('group-1');
    expect(get(lastHubChannelNameBySquadId)['squad-1']).toBe('general');
  });

  it('drops the hub name for a virtual channel and skips channels still being created', () => {
    activeTopNavTab.set('squads');
    activeSquadId.set('squad-1');
    activeChannelId.set(SQUAD_GOVERNANCE_CHANNEL_ID);
    lastHubChannelNameBySquadId.set({ 'squad-1': 'old' });
    selectTopNavSpace('commons');
    expect(get(lastChannelBySquadId)['squad-1']).toBe(SQUAD_GOVERNANCE_CHANNEL_ID);
    expect(get(lastHubChannelNameBySquadId)['squad-1']).toBeUndefined();

    activeTopNavTab.set('squads');
    activeChannelId.set('creating-abc');
    lastOpenedChannelId.set(null);
    selectTopNavSpace('dms');
    expect(get(lastOpenedChannelId)).toBeNull();
  });
});
