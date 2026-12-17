import { sponsoredWriteNeedsPimlicoPrompt } from '../api/bundler';
import { promptBackupThenContinue } from '../../stores/backup-verification';

/** Backup skip-continue, then Pimlico prompt if the bundler is not ready. */
export function startUsernameClaim(opts: {
  network: string;
  onNeedsKey: () => void;
  onReadyToMint: () => void;
}): void {
  promptBackupThenContinue(() => {
    void sponsoredWriteNeedsPimlicoPrompt(opts.network)
      .then((needs) => {
        if (needs) opts.onNeedsKey();
        else opts.onReadyToMint();
      })
      .catch(() => {
        opts.onNeedsKey();
      });
  });
}

export async function runSponsoredWriteOrPrompt(opts: {
  network: string;
  onNeedsKey: () => void;
  run: () => Promise<void>;
}): Promise<void> {
  let needs: boolean;
  try {
    needs = await sponsoredWriteNeedsPimlicoPrompt(opts.network);
  } catch {
    opts.onNeedsKey();
    return;
  }
  if (needs) {
    opts.onNeedsKey();
    return;
  }
  await opts.run();
}
