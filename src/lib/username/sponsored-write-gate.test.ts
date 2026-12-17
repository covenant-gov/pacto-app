import { describe, expect, it, vi, beforeEach } from 'vitest';
import { sponsoredWriteNeedsPimlicoPrompt } from '../api/bundler';
import { promptBackupThenContinue } from '../../stores/backup-verification';
import { runSponsoredWriteOrPrompt, startUsernameClaim } from './sponsored-write-gate';

vi.mock('../api/bundler', async () => {
  const actual = await vi.importActual<typeof import('../api/bundler')>('../api/bundler');
  return {
    ...actual,
    sponsoredWriteNeedsPimlicoPrompt: vi.fn(),
  };
});

vi.mock('../../stores/backup-verification', () => ({
  promptBackupThenContinue: vi.fn(),
}));

const mockNeedsKey = vi.mocked(sponsoredWriteNeedsPimlicoPrompt);
const mockPromptBackup = vi.mocked(promptBackupThenContinue);

beforeEach(() => {
  mockNeedsKey.mockReset();
  mockPromptBackup.mockReset();
});

describe('startUsernameClaim', () => {
  it('runs backup first, then opens the key gate when unverified skip-continues', async () => {
    let queued: (() => void) | null = null;
    mockPromptBackup.mockImplementation((fn) => {
      queued = fn;
    });
    mockNeedsKey.mockResolvedValue(true);
    const onNeedsKey = vi.fn();
    const onReadyToMint = vi.fn();
    startUsernameClaim({ network: 'sepolia', onNeedsKey, onReadyToMint });
    expect(mockPromptBackup).toHaveBeenCalledTimes(1);
    expect(onNeedsKey).not.toHaveBeenCalled();
    expect(onReadyToMint).not.toHaveBeenCalled();
    queued!();
    await vi.waitFor(() => {
      expect(onNeedsKey).toHaveBeenCalledTimes(1);
    });
    expect(onReadyToMint).not.toHaveBeenCalled();
  });

  it('mints without the gate when source is already pimlico', async () => {
    mockPromptBackup.mockImplementation((fn) => fn());
    mockNeedsKey.mockResolvedValue(false);
    const onNeedsKey = vi.fn();
    const onReadyToMint = vi.fn();
    startUsernameClaim({ network: 'sepolia', onNeedsKey, onReadyToMint });
    await vi.waitFor(() => {
      expect(onReadyToMint).toHaveBeenCalledTimes(1);
    });
    expect(onNeedsKey).not.toHaveBeenCalled();
  });

  it('does not open the key gate when mint throws after the probe is ready', async () => {
    mockPromptBackup.mockImplementation((fn) => fn());
    mockNeedsKey.mockResolvedValue(false);
    const onNeedsKey = vi.fn();
    const onReadyToMint = vi.fn(() => {
      throw new Error('mint failed');
    });
    const leaked = new Promise<unknown>((resolve) => {
      process.once('unhandledRejection', resolve);
    });
    startUsernameClaim({ network: 'sepolia', onNeedsKey, onReadyToMint });
    await vi.waitFor(() => {
      expect(onReadyToMint).toHaveBeenCalledTimes(1);
    });
    await leaked;
    expect(onNeedsKey).not.toHaveBeenCalled();
  });
});

describe('runSponsoredWriteOrPrompt', () => {
  it('prompts instead of running when the bundler is not ready', async () => {
    mockNeedsKey.mockResolvedValue(true);
    const onNeedsKey = vi.fn();
    const run = vi.fn();
    await runSponsoredWriteOrPrompt({ network: 'sepolia', onNeedsKey, run });
    expect(onNeedsKey).toHaveBeenCalledTimes(1);
    expect(run).not.toHaveBeenCalled();
  });

  it('runs when the bundler is ready', async () => {
    mockNeedsKey.mockResolvedValue(false);
    const onNeedsKey = vi.fn();
    const run = vi.fn().mockResolvedValue(undefined);
    await runSponsoredWriteOrPrompt({ network: 'sepolia', onNeedsKey, run });
    expect(run).toHaveBeenCalledTimes(1);
    expect(onNeedsKey).not.toHaveBeenCalled();
  });
});
