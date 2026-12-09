// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';
import { listEvmAccounts } from '../../lib/wallet/evm-accounts';
import SecurityBackupPage from './SecurityBackupPage.svelte';

vi.mock('../../lib/wallet/evm-accounts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/wallet/evm-accounts')>();
  return {
    ...actual,
    listEvmAccounts: vi.fn(),
  };
});

const mockedList = vi.mocked(listEvmAccounts);

beforeEach(() => {
  mockedList.mockReset();
  mockedList.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
});

describe('SecurityBackupPage', () => {
  it('calls onBack from the page header', async () => {
    const onBack = vi.fn();
    render(SecurityBackupPage, { props: { onBack } });
    await fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});
