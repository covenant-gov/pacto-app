import { describe, expect, it, vi } from 'vitest';

const { showToast, openSettingsSponsoredGas } = vi.hoisted(() => ({
  showToast: vi.fn(),
  openSettingsSponsoredGas: vi.fn(),
}));

vi.mock('svelte-i18n', () => ({
  t: {
    subscribe: (fn: (v: (k: string, opts?: { values?: Record<string, string> }) => string) => void) => {
      fn((k, opts) => (opts?.values ? `${k}:${JSON.stringify(opts.values)}` : k));
      return () => {};
    },
  },
}));

vi.mock('../../stores/toast', () => ({ showToast }));

vi.mock('../../stores/sensitive-export', () => ({ openSettingsSponsoredGas }));

import {
  govWriteErrorMessage,
  isGlobalSponsorFundsErrorCode,
  mappedGovWriteError,
  parseWalletErrorCode,
  revertCodeFromError,
  showGovWriteErrorToast,
} from './gov-write-errors';

describe('parseWalletErrorCode', () => {
  it('reads code from stringified wallet_err_json', () => {
    expect(parseWalletErrorCode('{"code":"SPONSOR_POOL_LOW","message":"low"}')).toBe('SPONSOR_POOL_LOW');
  });

  it('reads code from object message', () => {
    expect(
      parseWalletErrorCode({ message: '{"code":"PAYMASTER_REJECTED","message":"no"}' }),
    ).toBe('PAYMASTER_REJECTED');
  });

  it('returns null when absent', () => {
    expect(parseWalletErrorCode('plain error')).toBeNull();
  });
});

describe('govWriteErrorMessage', () => {
  it('maps known sponsor/paymaster/ACL codes to i18n keys', () => {
    expect(govWriteErrorMessage('{"code":"SPONSOR_POOL_LOW","message":"x"}', 'Vote')).toBe(
      'governance.error.sponsorPoolLow',
    );
    expect(govWriteErrorMessage('{"code":"USERNAME_POOL_LOW","message":"x"}', 'Vote')).toBe(
      'governance.error.globalPoolLow',
    );
    expect(govWriteErrorMessage('{"code":"SPONSOR_INELIGIBLE","message":"x"}', 'Vote')).toBe(
      'governance.error.sponsorIneligible',
    );
    expect(govWriteErrorMessage('{"code":"PAYMASTER_REJECTED","message":"x"}', 'Vote')).toBe(
      'governance.error.paymasterRejected',
    );
    expect(govWriteErrorMessage('{"code":"ACL_UNBOUND","message":"x"}', 'Vote')).toBe(
      'governance.error.aclUnbound',
    );
    expect(govWriteErrorMessage('{"code":"ACL_DENIED","message":"x"}', 'Vote')).toBe(
      'governance.error.aclDenied',
    );
    expect(govWriteErrorMessage('{"code":"USEROP_CALL_GAS","message":"x"}', 'Vote')).toBe(
      'governance.error.useropCallGas',
    );
    expect(govWriteErrorMessage('{"code":"USEROP_CALL_REVERTED","message":"x"}', 'Vote')).toBe(
      'governance.error.useropCallReverted',
    );
    expect(govWriteErrorMessage('{"code":"PAYMASTER_VALIDATION","message":"x"}', 'Vote')).toBe(
      'governance.error.paymasterValidation',
    );
    expect(govWriteErrorMessage('{"code":"FACTORY_USEROP_TOO_LARGE","message":"x"}', 'Deploy')).toBe(
      'governance.error.factoryUseropTooLarge',
    );
    expect(govWriteErrorMessage('{"code":"BUNDLER_GAS_LIMIT","message":"x"}', 'Deploy')).toBe(
      'governance.error.factoryUseropTooLarge',
    );
    expect(govWriteErrorMessage('{"code":"PAYMASTER_DEPOSIT_LOW","message":"wei dump"}', 'Deploy')).toBe(
      'governance.error.paymasterDepositLow',
    );
  });

  it('leaves generic send failures unmapped when generic reverts are off', () => {
    expect(
      mappedGovWriteError('{"code":"SEND_FAILED","message":"nonce too low"}', { genericReverts: false }),
    ).toBeNull();
    expect(
      mappedGovWriteError('{"code":"TX_REVERTED","message":"mined but reverted"}', { genericReverts: false }),
    ).toBeNull();
    expect(
      mappedGovWriteError('{"code":"PAYMASTER_DEPOSIT_LOW","message":"x"}', { genericReverts: false }),
    ).toBe('governance.error.paymasterDepositLow');
  });

  it('mappedGovWriteError returns null for unknown codes', () => {
    expect(mappedGovWriteError('{"code":"OTHER","message":"x"}')).toBeNull();
    expect(mappedGovWriteError('{"code":"PAYMASTER_DEPOSIT_LOW","message":"x"}')).toBe(
      'governance.error.paymasterDepositLow',
    );
  });

  it('detects global sponsor fund error codes', () => {
    expect(isGlobalSponsorFundsErrorCode('PAYMASTER_DEPOSIT_LOW')).toBe(true);
    expect(isGlobalSponsorFundsErrorCode('USERNAME_POOL_LOW')).toBe(true);
    expect(isGlobalSponsorFundsErrorCode('SPONSOR_POOL_LOW')).toBe(false);
  });

  it('shows mapped errors with error toast styling', () => {
    showGovWriteErrorToast('{"code":"USEROP_CALL_GAS","message":"x"}', 'Execute mutiny');
    expect(showToast).toHaveBeenCalledWith(
      'governance.error.useropCallGas',
      undefined,
      undefined,
      { error: true },
    );
  });

  it('leaves SPONSOR_PATH_UNAVAILABLE without Open Settings', () => {
    showGovWriteErrorToast('{"code":"SPONSOR_PATH_UNAVAILABLE","message":"x"}', 'Vote');
    expect(showToast).toHaveBeenCalledWith(
      'governance.error.sponsorPathUnavailable',
      undefined,
      undefined,
      { error: true },
    );
  });

  it('maps BUNDLER_CONFIG and offers Open Settings', () => {
    expect(govWriteErrorMessage('{"code":"BUNDLER_CONFIG","message":"x"}', 'Vote')).toBe(
      'governance.error.bundlerConfig',
    );
    showGovWriteErrorToast('{"code":"BUNDLER_CONFIG","message":"x"}', 'Vote');
    expect(showToast).toHaveBeenCalledWith(
      'governance.error.bundlerConfig',
      undefined,
      { label: 'governance.error.openSettings', action: expect.any(Function) },
      { error: true },
    );
    const retry = showToast.mock.calls.at(-1)?.[2] as { action: () => void };
    retry.action();
    expect(openSettingsSponsoredGas).toHaveBeenCalled();
  });

  it('falls back for unknown codes', () => {
    expect(govWriteErrorMessage('{"code":"OTHER","message":"backend said this"}', 'Vote')).toBe(
      'backend said this',
    );
  });

  it('maps mutiny revert selectors and does not leak raw RPC', () => {
    const raw =
      '{"code":"SEND_FAILED","message":"server returned an error response: error code 3: execution reverted, data: \'0xc4aedfdd\'"}';
    expect(revertCodeFromError(raw)).toBe('MUTINY_NOT_ACTIVE');
    const msg = govWriteErrorMessage(raw, 'Expire mutiny');
    expect(msg).toBe('governance.error.mutinyNotActive');
    expect(msg).not.toContain('0xc4aedfdd');
    expect(msg).not.toContain('execution reverted');
    expect(govWriteErrorMessage('{"code":"MUTINY_NOT_EXPIRED","message":"x"}', 'Expire mutiny')).toBe(
      'governance.error.mutinyNotExpired',
    );
    expect(govWriteErrorMessage('{"code":"MUTINY_EXPIRED","message":"x"}', 'Execute mutiny')).toBe(
      'governance.error.mutinyExpired',
    );
    expect(govWriteErrorMessage('{"code":"GOV_CALL_REVERTED","message":"x"}', 'Vote')).toBe(
      'governance.error.govCallReverted',
    );
    expect(govWriteErrorMessage('{"code":"SEND_FAILED","message":"nonce too low"}', 'Vote')).toBe(
      'governance.error.govCallReverted',
    );
    expect(govWriteErrorMessage('{"code":"TX_REVERTED","message":"mined but reverted"}', 'Vote')).toBe(
      'governance.error.govCallReverted',
    );
    expect(
      govWriteErrorMessage(
        '{"code":"SEND_FAILED","message":"execution reverted, data: \'0xc561eb66\'"}',
        'Execute',
      ),
    ).toBe('governance.error.dataHashMismatch');
    expect(
      govWriteErrorMessage('{"code":"DATA_HASH_MISMATCH","message":"x"}', 'Execute'),
    ).toBe('governance.error.dataHashMismatch');
  });
});
