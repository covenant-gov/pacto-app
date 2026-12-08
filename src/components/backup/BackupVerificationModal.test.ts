// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/svelte';
import BackupVerificationModal from './BackupVerificationModal.svelte';
import {
  clearClipboard,
  copySessionSeedToClipboard,
  downloadSessionSeedToDownloads,
  exportRecoveryPhrase,
} from '../../lib/api/auth';
import { markBackupVerified } from '../../stores/backup-verification';

vi.mock('../../lib/api/auth', () => ({
  exportRecoveryPhrase: vi.fn(),
  copySessionSeedToClipboard: vi.fn(),
  downloadSessionSeedToDownloads: vi.fn(),
  clearClipboard: vi.fn(),
}));

vi.mock('../../stores/backup-verification', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../stores/backup-verification')>();
  return {
    ...actual,
    markBackupVerified: vi.fn(),
  };
});

const mockedExportRecoveryPhrase = vi.mocked(exportRecoveryPhrase);
const mockedCopySessionSeedToClipboard = vi.mocked(copySessionSeedToClipboard);
const mockedDownloadSessionSeedToDownloads = vi.mocked(downloadSessionSeedToDownloads);
const mockedClearClipboard = vi.mocked(clearClipboard);
const mockedMarkBackupVerified = vi.mocked(markBackupVerified);

const SEED_PHRASE =
  'abandon ability able about above absent absorb abstract absurd abuse access accident';

afterEach(() => {
  cleanup();
});

describe('BackupVerificationModal', () => {
  beforeEach(() => {
    mockedExportRecoveryPhrase.mockReset();
    mockedExportRecoveryPhrase.mockResolvedValue(SEED_PHRASE);
    mockedCopySessionSeedToClipboard.mockReset();
    mockedCopySessionSeedToClipboard.mockResolvedValue(1);
    mockedDownloadSessionSeedToDownloads.mockReset();
    mockedDownloadSessionSeedToDownloads.mockResolvedValue({ filename: 'pacto-recovery-phrase.txt' });
    mockedClearClipboard.mockReset();
    mockedClearClipboard.mockResolvedValue(undefined);
    mockedMarkBackupVerified.mockReset();
    mockedMarkBackupVerified.mockResolvedValue(undefined);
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

  it('downloads the seed without verifying backup or revealing the grid', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    const downloadBtn = screen.getByRole('button', { name: 'Download' }) as HTMLButtonElement;
    expect(downloadBtn.disabled).toBe(false);
    await fireEvent.click(downloadBtn);

    await waitFor(() => expect(mockedDownloadSessionSeedToDownloads).toHaveBeenCalledTimes(1));
    expect(mockedMarkBackupVerified).not.toHaveBeenCalled();
    expect(container.querySelectorAll('.seed-mask').length).toBe(12);
    expect(screen.getByRole('button', { name: 'I wrote it down' })).toBeTruthy();
  });

  it('copies the seed while the grid stays masked', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    const copyBtn = screen.getByRole('button', { name: 'Copy' }) as HTMLButtonElement;
    expect(copyBtn.disabled).toBe(false);

    await fireEvent.click(copyBtn);

    await waitFor(() => expect(mockedCopySessionSeedToClipboard).toHaveBeenCalledTimes(1));
    expect(container.querySelectorAll('.seed-mask').length).toBe(12);
    expect(screen.queryByText('abandon')).toBeNull();
    expect(screen.getByRole('button', { name: 'Clear clipboard now' })).toBeTruthy();
  });

  it('keeps clear-now after advancing to confirm', async () => {
    render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(mockedCopySessionSeedToClipboard).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'I wrote it down' }));

    expect(
      screen.getByText('I have saved all 12 words in the correct order offline.')
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear clipboard now' })).toBeTruthy();
  });

  it('advances to confirm without revealing the seed', async () => {
    const { container } = render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(container.querySelectorAll('.seed-mask').length).toBe(12));

    const wroteItDown = screen.getByRole('button', { name: 'I wrote it down' }) as HTMLButtonElement;
    expect(wroteItDown.disabled).toBe(false);

    await fireEvent.click(wroteItDown);

    expect(
      screen.getByText('I have saved all 12 words in the correct order offline.')
    ).toBeTruthy();
    expect(screen.queryByText('abandon')).toBeNull();

    await fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(container.querySelectorAll('.seed-mask').length).toBe(12);
  });

  it('reveals the phrase after three failed quiz attempts', async () => {
    render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'I wrote it down' }));
    await fireEvent.click(screen.getByRole('checkbox'));
    await fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const inputs = screen.getAllByRole('textbox');
      for (const input of inputs) {
        await fireEvent.input(input, { target: { value: 'zzzzzz' } });
      }
      await fireEvent.click(screen.getByRole('button', { name: 'Verify' }));
    }

    await waitFor(() => expect(screen.getByText('abandon')).toBeTruthy(), { timeout: 3000 });
  });

  it('does not arm clear-now when copy fails', async () => {
    mockedCopySessionSeedToClipboard.mockRejectedValueOnce(new Error('copy failed'));
    render(BackupVerificationModal, { open: true, onClose: vi.fn() });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(mockedCopySessionSeedToClipboard).toHaveBeenCalledTimes(1));

    expect(screen.queryByRole('button', { name: 'Clear clipboard now' })).toBeNull();
  });

  it('drops clear-now on reopen after a successful close wipe', async () => {
    const onClose = vi.fn();
    const { rerender } = render(BackupVerificationModal, { open: true, onClose });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear clipboard now' })).toBeTruthy());

    await fireEvent.click(screen.getByRole('button', { name: 'Do this later' }));
    await waitFor(() => expect(mockedClearClipboard).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

    await rerender({ open: false, onClose });
    expect(screen.queryByRole('dialog')).toBeNull();
    await rerender({ open: true, onClose });
    await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy());

    expect(screen.queryByRole('button', { name: 'Clear clipboard now' })).toBeNull();
  });

  it('stays open with clear-now when close wipe fails', async () => {
    mockedClearClipboard.mockRejectedValueOnce(new Error('wipe failed'));
    const onClose = vi.fn();
    render(BackupVerificationModal, { open: true, onClose });

    await waitFor(() => expect(mockedExportRecoveryPhrase).toHaveBeenCalledTimes(1));
    await fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Clear clipboard now' })).toBeTruthy());

    await fireEvent.click(screen.getByRole('button', { name: 'Do this later' }));
    await waitFor(() => expect(mockedClearClipboard).toHaveBeenCalledTimes(1));

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Clear clipboard now' })).toBeTruthy();
  });
});
