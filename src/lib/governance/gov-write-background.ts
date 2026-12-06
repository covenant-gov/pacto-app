import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import { runOnChainInBackground } from '../evm/on-chain-background';
import { explorerTxVerifyLabel, getExplorerTxUrl } from '../wallet/assets';
import { tryParseSupportedChainId, type SupportedChainId } from '../wallet/chains';
import { showGovWriteErrorToast } from './gov-write-errors';
import { fundedByFromWriteResult, govWriteConfirmedToast } from './gov-write-funding';
import { hasPendingJob } from '../../stores/pending-on-chain';
import { showToast, type ToastExternalLink } from '../../stores/toast';

function txHashFromWriteResult(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const raw = (result as { txHash?: unknown }).txHash;
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

function chainIdFromWriteResult(result: unknown): SupportedChainId | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const raw = (result as { chain?: unknown }).chain;
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  return tryParseSupportedChainId(raw) ?? undefined;
}

function verifyExternalLink(
  chainId: SupportedChainId | undefined,
  txHash: string | undefined,
): ToastExternalLink | undefined {
  if (!chainId || !txHash) return undefined;
  const href = getExplorerTxUrl(chainId, txHash);
  if (!href) return undefined;
  return { href, label: explorerTxVerifyLabel(chainId) };
}

export function runGovWriteInBackground(opts: {
  label: string;
  parentId: string;
  actionKey?: string;
  /** Squad / write network; enables chip + toast explorer verify. */
  network?: string;
  job: () => Promise<unknown>;
  onSettled?: () => void | Promise<void>;
}): boolean {
  const actionKey = opts.actionKey?.trim();
  if (actionKey && hasPendingJob(opts.parentId, actionKey)) return false;
  const tFn = get(t);
  const chainId = opts.network?.trim() ? (tryParseSupportedChainId(opts.network) ?? undefined) : undefined;
  runOnChainInBackground({
    jobLabel: opts.label,
    parentId: opts.parentId,
    actionKey,
    chainId,
    startedToast: tFn('governance.toast.squadTransactionSubmitted'),
    errorToast: false,
    job: opts.job,
    onSuccess: async (result) => {
      const resolvedChain = chainId ?? chainIdFromWriteResult(result);
      const txHash = txHashFromWriteResult(result);
      showToast(
        govWriteConfirmedToast(opts.label, fundedByFromWriteResult(result)),
        undefined,
        undefined,
        { externalLink: verifyExternalLink(resolvedChain, txHash) },
      );
      await Promise.resolve(opts.onSettled?.());
    },
    onError: (_message, cause) => {
      showGovWriteErrorToast(cause ?? _message, opts.label);
      return true;
    },
  });
  return true;
}
