import { invoke } from './index';

export type DmPinsSnapshot = {
  npubs: string[];
  createdAt: number;
};

export async function publishDmPins(npubs: string[]): Promise<number> {
  return invoke<number>('publish_dm_pins', { npubs });
}

export async function fetchDmPins(): Promise<DmPinsSnapshot | null> {
  return invoke<DmPinsSnapshot | null>('fetch_dm_pins');
}
