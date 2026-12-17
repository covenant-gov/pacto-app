// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import { getBundlerStatus, type BundlerStatusDto } from '../../../lib/api/bundler';
import SquadEndpointsPanel from './SquadEndpointsPanel.svelte';

vi.mock('../../../lib/api/bundler', () => ({
  getBundlerStatus: vi.fn(),
}));

vi.mock('../../../lib/utils/open-external', () => ({
  openExternalUrl: vi.fn(),
}));

const mockGet = vi.mocked(getBundlerStatus);

const ready: BundlerStatusDto = {
  source: 'pimlico',
  hasStoredKey: true,
  keySource: 'stored',
  storedKeyLast4: '7K2Q',
};

describe('SquadEndpointsPanel bundler status', () => {
  beforeEach(() => {
    mockGet.mockReset();
  });

  it('shows loading when the network changes before the next status arrives', async () => {
    let resolveNext: (value: BundlerStatusDto) => void = () => {};
    mockGet.mockResolvedValueOnce(ready).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveNext = resolve;
        }),
    );
    const view = render(SquadEndpointsPanel, { props: { squadNetwork: 'sepolia' } });
    expect(await screen.findByText('Pimlico ready')).toBeTruthy();
    await view.rerender({ squadNetwork: 'mainnet' });
    expect(await screen.findByText('Checking bundler…')).toBeTruthy();
    expect(screen.queryByText('Pimlico ready')).toBeNull();
    resolveNext({ ...ready, source: 'none', hasStoredKey: false, keySource: 'none', storedKeyLast4: null });
    expect(await screen.findByText('Not configured')).toBeTruthy();
  });
});
