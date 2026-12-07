import type { SupportedChainId } from '../wallet/chains';
import { tryParseSupportedChainId } from '../wallet/chains';
import { getExplorerTxUrl, explorerTxVerifyLabel } from '../wallet/assets';
import { walletWaitForTransaction, parseWalletOpError } from '../wallet/backend-wallet';
import { mappedGovWriteError } from '../governance/gov-write-errors';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import { showToast, type ToastExternalLink } from '../../stores/toast';
import {
  beginOnChainJob,
  completeOnChainJob,
  failOnChainJob,
} from '../../stores/pending-on-chain';
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';

function readTxHash(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

function txHashFromRecord(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const o = value as Record<string, unknown>;
  const direct = readTxHash(o.txHash);
  if (direct) return direct;
  if (o.result && typeof o.result === 'object') {
    return readTxHash((o.result as Record<string, unknown>).txHash);
  }
  return undefined;
}

function txHashFromUnknown(result: unknown): string | undefined {
  const direct = txHashFromRecord(result);
  if (direct) return direct;
  if (!result || typeof result !== 'object') return undefined;
  const o = result as Record<string, unknown>;
  for (const key of ['govResult', 'gov', 'sponsorResult', 'sponsor', 'out'] as const) {
    const nested = txHashFromRecord(o[key]);
    if (nested) return nested;
  }
  return undefined;
}

/** Toast action that opens the chain explorer for a receipt hash. */
export function explorerExternalLink(
  network: SupportedChainId | string,
  txHash: string | undefined | null,
): ToastExternalLink | undefined {
  const hash = txHash?.trim();
  if (!hash) return undefined;
  const chainId = typeof network === 'string' ? tryParseSupportedChainId(network) : network;
  if (!chainId) return undefined;
  const href = getExplorerTxUrl(chainId, hash);
  if (!href) return undefined;
  return { href, label: explorerTxVerifyLabel(chainId) };
}

export function toastOnChainSubmitted(
  network: SupportedChainId,
  txHash: string,
  subject = get(t)('wallet.onChain.defaultLabel'),
): void {
  const short = txHash.length > 14 ? `${txHash.slice(0, 10)}…${txHash.slice(-4)}` : txHash;
  showToast(
    get(t)('wallet.onChain.toastSubmitted', { values: { subject, txHash: short } }),
    undefined,
    undefined,
    { externalLink: explorerExternalLink(network, txHash) },
  );
}

export function toastOnChainConfirmed(
  network: string,
  txHash: string,
  subject = get(t)('wallet.onChain.defaultLabel'),
): void {
  const short = txHash.length > 14 ? `${txHash.slice(0, 10)}…${txHash.slice(-4)}` : txHash;
  showToast(
    get(t)('wallet.onChain.toastConfirmed', { values: { subject, network, txHash: short } }),
    undefined,
    undefined,
    { externalLink: explorerExternalLink(network, txHash) },
  );
}

export function toastOnChainFailed(message: string): void {
  showToast(message, undefined, undefined, { error: true });
}

/** Poll receipt without blocking UI; optional hooks for follow-up work. */
export function waitForOnChainConfirmationInBackground(
  network: SupportedChainId,
  txHash: string,
  opts?: {
    onConfirmed?: () => void | Promise<void>;
    onFailed?: (message: string) => void;
    confirmedToast?: boolean;
    subject?: string;
    parentId?: string;
    actionKey?: string;
    jobId?: string;
  },
): void {
  const label = opts?.subject?.trim() || get(t)('wallet.onChain.defaultLabel');
  const jobId =
    opts?.jobId ??
    beginOnChainJob({
      label,
      parentId: opts?.parentId,
      actionKey: opts?.actionKey,
      txHash,
      chainId: network,
    });
  void walletWaitForTransaction(network, txHash).then(async (wait) => {
    if (wait.ok) {
      await opts?.onConfirmed?.();
      completeOnChainJob(jobId, wait.result.txHash);
      if (opts?.confirmedToast !== false) {
        toastOnChainConfirmed(wait.result.network, wait.result.txHash, opts?.subject);
      }
    } else if (wait.parsed?.code !== 'RECEIPT_TIMEOUT') {
      failOnChainJob(jobId);
      opts?.onFailed?.(wait.message);
      toastOnChainFailed(wait.message);
    }
  });
}

export interface RunOnChainInBackgroundOpts<T> {
  startedToast?: string;
  subject?: string;
  jobLabel?: string;
  parentId?: string;
  actionKey?: string;
  /** When known, enables verify-on-explorer on the activity chip. */
  chainId?: SupportedChainId;
  errorToast?: boolean;
  job: () => Promise<T>;
  onSuccess?: (result: T) => void | Promise<void>;
  onError?: (message: string, cause?: unknown) => void | boolean;
}

/** Queue a long Tauri on-chain invoke; caller should close modals before calling. */
export function runOnChainInBackground<T>(opts: RunOnChainInBackgroundOpts<T>): void {
  const label = opts.jobLabel?.trim() || opts.subject?.trim();
  const jobId = label
    ? beginOnChainJob({
        label,
        parentId: opts.parentId,
        actionKey: opts.actionKey,
        chainId: opts.chainId,
      })
    : null;
  if (opts.startedToast) {
    showToast(opts.startedToast);
  }
  void (async () => {
    try {
      const result = await opts.job();
      await opts.onSuccess?.(result);
      if (jobId) completeOnChainJob(jobId, txHashFromUnknown(result));
    } catch (e) {
      let raw = getInvokeErrorMessage(e, get(t)('wallet.onChain.failedFallback'));
      const parsed = parseWalletOpError(raw);
      const mapped =
        mappedGovWriteError(e, { genericReverts: false }) ??
        mappedGovWriteError(raw, { genericReverts: false });
      if (mapped) {
        raw = mapped;
      } else if (parsed?.message) {
        raw = parsed.code ? `${parsed.code}: ${parsed.message}` : parsed.message;
      }
      const handled = opts.onError?.(raw, e);
      if (handled !== true && opts.errorToast !== false) {
        toastOnChainFailed(raw);
      }
      if (jobId) failOnChainJob(jobId);
    }
  })();
}
