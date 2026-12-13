import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { fetchDmPins, publishDmPins } from './dm-pins';

vi.mock('@tauri-apps/api/core');

const mockedInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockedInvoke.mockReset();
});

describe('dm pin command wrappers', () => {
  it('publishDmPins sends publish_dm_pins with npubs', async () => {
    mockedInvoke.mockResolvedValueOnce(1700000000);
    const createdAt = await publishDmPins(['npub1a', 'npub1b']);
    expect(mockedInvoke).toHaveBeenCalledWith('publish_dm_pins', { npubs: ['npub1a', 'npub1b'] });
    expect(createdAt).toBe(1700000000);
  });

  it('fetchDmPins sends fetch_dm_pins', async () => {
    mockedInvoke.mockResolvedValueOnce({ npubs: ['npub1a'], createdAt: 1 });
    const result = await fetchDmPins();
    expect(mockedInvoke).toHaveBeenCalledWith('fetch_dm_pins');
    expect(result).toEqual({ npubs: ['npub1a'], createdAt: 1 });
  });
});
