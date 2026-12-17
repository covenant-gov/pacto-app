import { afterEach, describe, expect, it } from 'vitest';
import { get } from 'svelte/store';
import {
  commonsArea,
  commonsAreaFilterRequest,
  resetCommonsArea,
  resolveCommonsArea,
} from '../../stores/commons-ui';
import { activeTopNavTab, activeView } from '../../stores/navigation';
import { openCommonsArea } from './open-commons-area';
import { selectTopNavSpace } from '../shell/select-top-nav-space';

describe('openCommonsArea', () => {
  afterEach(() => {
    resetCommonsArea();
    activeTopNavTab.set('squads');
    activeView.set('hub');
  });

  it('switches to Commons Broadcasts with filters', () => {
    activeTopNavTab.set('dms');
    openCommonsArea('broadcasts', { tags: ['neo'], tagMatch: 'or' });
    expect(get(activeTopNavTab)).toBe('commons');
    expect(get(activeView)).toBe('hub');
    expect(get(commonsArea)).toBe('broadcasts');
    expect(get(commonsAreaFilterRequest)).toEqual({ tags: ['neo'], tagMatch: 'or' });
  });

  it('opens Map focused on a followed region', () => {
    openCommonsArea('map', { regionCode: 'es-ct-barcelona' });
    expect(get(commonsArea)).toBe('map');
    expect(get(commonsAreaFilterRequest)).toEqual({ regionCode: 'es-ct-barcelona' });
  });

  it('does not wipe area when already on Commons', () => {
    activeTopNavTab.set('commons');
    commonsArea.set('explorer');
    openCommonsArea('events');
    expect(get(commonsArea)).toBe('events');
  });

  it('sends an unknown area to the explorer', () => {
    expect(resolveCommonsArea('elsewhere')).toBe('explorer');
    expect(resolveCommonsArea('broadcasts')).toBe('broadcasts');
  });

  it('selectTopNavSpace commons resets to explorer', () => {
    activeTopNavTab.set('dms');
    openCommonsArea('broadcasts');
    selectTopNavSpace('commons');
    expect(get(commonsArea)).toBe('explorer');
    expect(get(commonsAreaFilterRequest)).toBeNull();
  });
});
