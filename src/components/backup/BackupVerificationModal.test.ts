// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import BackupVerificationModal from './BackupVerificationModal.svelte';
import { exportRecoveryPhrase } from '../../lib/api/auth';
import { copyTextToClipboard } from '../../lib/wallet/clipboard-copy';

vi.mock('../../lib/api/auth', () => ({
  exportRecoveryPhrase: vi.fn(),
}));

vi.mock('../../lib/wallet/clipboard-copy', () => ({
  copyTextToClipboard: vi.fn(),
}));

const mockedExportRecoveryPhrase = vi.mocked(exportRecoveryPhrase);
const mockedCopyTextToClipboard = vi.mocked(copyTextToClipboard);

const SEED_PHRASE =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';

afterEach(() => {
  cleanup();
});

describe('BackupVerificationModal', () => {
  beforeEach(() => {
    mockedExportRecoveryPhrase.mockReset();
    mockedExportRecoveryPhrase.mockResolvedValue(SEED_PHRASE);
    mockedCopyTextToClipboard.mockReset();
    mockedCopyTextToClipboard.mockResolvedValue(true);
  });

  it('reveals the recovery phrase only while open, and only after the user opts in', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    // Masked until the user explicitly reveals it.
    expect(screen.queryByText('abandon')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Show seed phrase' }));

    expect(container.querySelectorAll('.seed-mask').length).toBe(0);
    expect(screen.getByText('abandon')).toBeTruthy();
    expect(screen.getByText('accident')).toBeTruthy();
  });

  it('never fetches the seed while closed, and clears it from the DOM on close', async () => {
    const { container, rerender } = render(BackupVerificationModal, {
      open: false,
      onClose: vi.fn(),
    });

    expect(mockedExportRecoveryPhrase).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();

    await rerender({ open: true, onClose: vi.fn() });
    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    await rerender({ open: false, onClose: vi.fn() });
    expect(screen.queryByRole('dialog')).toBeNull();

    // Reopening re-fetches rather than reusing state left over from the prior reveal.
    await rerender({ open: true, onClose: vi.fn() });
    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(2));
    expect(screen.queryByText('abandon')).toBeNull();
  });

  it('copies the seed while the grid stays masked', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    const copyBtn = screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement;
    expect(copyBtn.disabled).toBe(false);

    await fireEvent.click(copyBtn);

    expect(mockedCopyTextToClipboard).toHaveBeenCalledWith(SEED_PHRASE);
    expect(container.querySelectorAll('.seed-mask').length).toBe(12);
    expect(screen.queryByText('abandon')).toBeNull();
  });

  it('advances to confirm without revealing the seed', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    const wroteItDown = screen.getByRole('button', { name: 'I wrote it down' }) as HTMLButtonElement;
    expect(wroteItDown.disabled).toBe(false);

    await fireEvent.click(wroteItDown);

    expect(
      screen.getByText('I have written down all 12 words in the correct order on paper.')
    ).toBeTruthy();
    expect(screen.queryByText('abandon')).toBeNull();
  });
});
