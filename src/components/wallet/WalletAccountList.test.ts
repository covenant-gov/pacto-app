// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/svelte';
import WalletAccountList from './WalletAccountList.svelte';
import WalletReceiveModal from './WalletReceiveModal.svelte';

const ADDRESS = '0x1111111111111111111111111111111111111111';

describe('WalletReceiveModal', () => {
  it('shows the address, a Sepolia warning, and a QR', () => {
    render(WalletReceiveModal, {
      props: {
        open: true,
        address: ADDRESS,
        onClose: () => {},
        enabledChainIds: ['arbitrum', 'sepolia'],
      },
    });

    expect(screen.getByText(ADDRESS)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'QR code for this address' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toMatch(/Sepolia/);
    expect(screen.getByRole('button', { name: 'Copy' })).toBeTruthy();
  });
});

describe('WalletAccountList', () => {
  it('shows an empty list without an export action', () => {
    render(WalletAccountList, {
      props: {
        rows: [],
        loading: false,
        onAdd: () => {},
        onEdit: () => {},
        onSetPrimary: () => {},
        onOpenSquad: () => {},
      },
    });

    expect(screen.getByRole('button', { name: 'Add account' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /export/i })).toBeNull();
  });

  it('shows fiat beside ETH and a primary badge', () => {
    render(WalletAccountList, {
      props: {
        rows: [
          {
            id: 'a',
            name: 'Everyday',
            address: ADDRESS,
            primary: true,
            fiatLabel: '≈ $14.20',
            ethLabel: '0.0042 ETH',
            squads: [{ parentId: 'p', name: 'Pirates' }],
            error: null,
          },
        ],
        loading: false,
        onAdd: () => {},
        onEdit: () => {},
        onSetPrimary: () => {},
        onOpenSquad: () => {},
      },
    });

    expect(screen.getByText('Everyday')).toBeTruthy();
    expect(screen.getByText('Primary')).toBeTruthy();
    expect(screen.getByText('≈ $14.20')).toBeTruthy();
    expect(screen.getByText('0.0042 ETH')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Pirates' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set as primary' })).toBeNull();
    expect(screen.queryByRole('button', { name: /export/i })).toBeNull();
  });
});
