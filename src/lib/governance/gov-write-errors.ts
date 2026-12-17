import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import { showToast } from '../../stores/toast';
import { openSettingsSponsoredGas } from '../../stores/sensitive-export';
import { getInvokeErrorMessage } from '../utils/tauri-errors';

const CODE_TO_I18N: Record<string, string> = {
  SPONSOR_POOL_LOW: 'governance.error.sponsorPoolLow',
  USERNAME_POOL_LOW: 'governance.error.globalPoolLow',
  SPONSOR_INELIGIBLE: 'governance.error.sponsorIneligible',
  SPONSOR_PATH_UNAVAILABLE: 'governance.error.sponsorPathUnavailable',
  SPONSOR_REQUIRED: 'governance.error.sponsorRequired',
  SPONSOR_CONFIG: 'governance.error.sponsorConfig',
  BUNDLER_CONFIG: 'governance.error.bundlerConfig',
  SPONSOR_PAYMASTER_MISMATCH: 'governance.error.sponsorPaymasterMismatch',
  SPONSOR_LOOKUP: 'governance.error.sponsorUnavailable',
  SPONSOR_READ: 'governance.error.sponsorUnavailable',
  SPONSOR_REGISTRY: 'governance.error.sponsorUnavailable',
  SPONSOR_BALANCE: 'governance.error.sponsorUnavailable',
  SPONSOR_OR_PACTO_GOV_REQUIRED: 'governance.error.sponsorRequired',
  PAYMASTER_REJECTED: 'governance.error.paymasterRejected',
  PAYMASTER_DEPOSIT_LOW: 'governance.error.paymasterDepositLow',
  PAYMASTER_DEPOSIT_READ: 'governance.error.paymasterDepositLow',
  PAYMASTER_STAKE_LOW: 'governance.error.paymasterStakeLow',
  PAYMASTER_VALIDATION: 'governance.error.paymasterValidation',
  PAYMASTER_VERIFICATION_GAS: 'governance.error.paymasterOperator',
  PAYMASTER_GAS_EFFICIENCY: 'governance.error.paymasterOperator',
  PAYMASTER_DATA: 'governance.error.paymasterOperator',
  USEROP_CALL_GAS: 'governance.error.useropCallGas',
  BUNDLER_GAS_LIMIT: 'governance.error.factoryUseropTooLarge',
  FACTORY_USEROP_TOO_LARGE: 'governance.error.factoryUseropTooLarge',
  USEROP_CALL_REVERTED: 'governance.error.useropCallReverted',
  GOV_CALL_REVERTED: 'governance.error.govCallReverted',
  MUTINY_NOT_ACTIVE: 'governance.error.mutinyNotActive',
  MUTINY_NOT_EXPIRED: 'governance.error.mutinyNotExpired',
  MUTINY_EXPIRED: 'governance.error.mutinyExpired',
  DATA_HASH_MISMATCH: 'governance.error.dataHashMismatch',
  SEND_FAILED: 'governance.error.govCallReverted',
  USEROP_FAILED: 'governance.error.govCallReverted',
  TX_REVERTED: 'governance.error.govCallReverted',
  ACL_UNBOUND: 'governance.error.aclUnbound',
  ACL_DENIED: 'governance.error.aclDenied',
};

const REVERT_SELECTOR_TO_CODE: Record<string, string> = {
  '0xc4aedfdd': 'MUTINY_NOT_ACTIVE',
  '0x06dc7f6f': 'MUTINY_NOT_EXPIRED',
  '0x42af4065': 'MUTINY_EXPIRED',
  '0xc561eb66': 'DATA_HASH_MISMATCH',
};

function errorBlob(e: unknown): string {
  if (typeof e === 'string') return e;
  if (e && typeof e === 'object') {
    const obj = e as Record<string, unknown>;
    const parts = [obj.message, obj.error, obj.code]
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    if (parts) return parts;
    if (e instanceof Error) return e.message;
  }
  return '';
}

/** Known pacto-gov revert selector or error name → wallet code. */
export function revertCodeFromError(e: unknown): string | null {
  const raw = errorBlob(e).toLowerCase();
  if (raw.includes('mutinymodule_noactivemutiny')) return 'MUTINY_NOT_ACTIVE';
  if (raw.includes('mutinymodule_notexpired')) return 'MUTINY_NOT_EXPIRED';
  if (raw.includes('mutinymodule_expired')) return 'MUTINY_EXPIRED';
  if (raw.includes('datahashmismatch')) return 'DATA_HASH_MISMATCH';
  const match = raw.match(/0x([0-9a-f]{8})/);
  if (!match) return null;
  return REVERT_SELECTOR_TO_CODE[`0x${match[1]}`] ?? null;
}

/** Extract wallet_err_json `code` when present. */
export function parseWalletErrorCode(e: unknown): string | null {
  const candidates: string[] = [];
  if (typeof e === 'string') candidates.push(e);
  else if (e && typeof e === 'object') {
    const obj = e as Record<string, unknown>;
    if (typeof obj.message === 'string') candidates.push(obj.message);
    if (typeof obj.error === 'string') candidates.push(obj.error);
    if (typeof obj.code === 'string') return obj.code.trim() || null;
    const data = obj.data as Record<string, unknown> | undefined;
    if (data && typeof data.message === 'string') candidates.push(data.message);
    if (data && typeof data.code === 'string') return data.code.trim() || null;
    if (e instanceof Error && e.message) candidates.push(e.message);
  }
  for (const raw of candidates) {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) continue;
    try {
      const parsed = JSON.parse(trimmed) as { code?: unknown };
      if (typeof parsed.code === 'string' && parsed.code.trim()) return parsed.code.trim();
    } catch {
      /* not JSON */
    }
  }
  return null;
}

const GENERIC_REVERT_CODES = new Set([
  'SEND_FAILED',
  'TX_REVERTED',
  'USEROP_FAILED',
  'GOV_CALL_REVERTED',
]);

function i18nForWalletCode(code: string, allowGenericReverts: boolean): string | null {
  if (!allowGenericReverts && GENERIC_REVERT_CODES.has(code)) return null;
  const key = CODE_TO_I18N[code];
  return key ? get(t)(key) : null;
}

/** i18n for a known wallet/revert code, or null when unmapped. */
export function mappedGovWriteError(
  e: unknown,
  opts?: { genericReverts?: boolean },
): string | null {
  const allowGeneric = opts?.genericReverts !== false;
  const fromRevert = revertCodeFromError(e);
  if (fromRevert) {
    const mapped = i18nForWalletCode(fromRevert, allowGeneric);
    if (mapped) return mapped;
  }
  const code = parseWalletErrorCode(e);
  if (!code) return null;
  return i18nForWalletCode(code, allowGeneric);
}

/** Member-safe gov-write error; maps SPONSOR_/PAYMASTER_/ACL_ codes to i18n. */
export function govWriteErrorMessage(e: unknown, fallbackLabel: string): string {
  return (
    mappedGovWriteError(e) ??
    getInvokeErrorMessage(e, get(t)('governance.toast.failed', { values: { label: fallbackLabel } }))
  );
}

/** Global sponsor fund shortfalls that need a dedicated soft-fail toast. */
export function isGlobalSponsorFundsErrorCode(code: string | null | undefined): boolean {
  return (
    code === 'PAYMASTER_DEPOSIT_LOW' ||
    code === 'PAYMASTER_DEPOSIT_READ' ||
    code === 'USERNAME_POOL_LOW'
  );
}

/** Gov-write failure toast; always uses error styling. */
export function showGovWriteErrorToast(e: unknown, fallbackLabel: string): void {
  const tFn = get(t);
  const retry =
    parseWalletErrorCode(e) === 'BUNDLER_CONFIG'
      ? { label: tFn('governance.error.openSettings'), action: () => openSettingsSponsoredGas() }
      : undefined;
  showToast(govWriteErrorMessage(e, fallbackLabel), undefined, retry, { error: true });
}
