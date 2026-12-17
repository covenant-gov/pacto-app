import { get } from 'svelte/store';
import {
  commonsArea,
  commonsAreaFilterRequest,
  resolveCommonsArea,
  type CommonsArea,
  type CommonsAreaFilterRequest,
} from '../../stores/commons-ui';
import { activeTopNavTab } from '../../stores/navigation';
import { selectTopNavSpace } from '../shell/select-top-nav-space';

/** Switch to Commons and open an area; applies optional Broadcasts filters. */
export function openCommonsArea(
  area: CommonsArea | 'newcomers',
  filters?: CommonsAreaFilterRequest | null
): void {
  if (get(activeTopNavTab) !== 'commons') {
    selectTopNavSpace('commons');
  }
  commonsArea.set(resolveCommonsArea(area));
  commonsAreaFilterRequest.set(filters ?? null);
}
