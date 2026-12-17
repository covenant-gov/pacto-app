import { describe, it, expect, vi, beforeEach } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import {
  bundlerReadyForSponsoredWrites,
  classifyPimlicoApiKey,
  clearPimlicoApiKey,
  getBundlerStatus,
  isBundlerConfigError,
  pimlicoSaveErrorCode,
  setPimlicoApiKey,
  sponsoredWriteNeedsPimlicoPrompt,
  testPimlicoApiKey,
} from './bundler';

vi.mock('@tauri-apps/api/core');

const mockedInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockedInvoke.mockReset();
});

describe('getBundlerStatus', () => {
  it('sends get_bundler_status with network', async () => {
    mockedInvoke.mockResolvedValueOnce({
      source: 'pimlico',
      hasStoredKey: true,
      keySource: 'stored',
      storedKeyLast4: '1234',
    });
    const result = await getBundlerStatus('sepolia');
    expect(mockedInvoke).toHaveBeenCalledWith('get_bundler_status', { network: 'sepolia' });
    expect(result).toEqual({
      source: 'pimlico',
      hasStoredKey: true,
      keySource: 'stored',
      storedKeyLast4: '1234',
    });
  });

  it('maps unknown source/keySource to none and drops non-4 last4', async () => {
    mockedInvoke.mockResolvedValueOnce({ source: 'nope', keySource: 'mystery', storedKeyLast4: 'too-long' });
    const result = await getBundlerStatus('sepolia');
    expect(result).toEqual({
      source: 'none',
      hasStoredKey: false,
      keySource: 'none',
      storedKeyLast4: null,
    });
  });
});

describe('setPimlicoApiKey', () => {
  it('sends set_pimlico_api_key with key', async () => {
    mockedInvoke.mockResolvedValueOnce(undefined);
    await setPimlicoApiKey('pim_test');
    expect(mockedInvoke).toHaveBeenCalledWith('set_pimlico_api_key', { key: 'pim_test' });
  });

  it('sends saveAnyway when set', async () => {
    mockedInvoke.mockResolvedValueOnce(undefined);
    await setPimlicoApiKey('pim_test', { saveAnyway: true });
    expect(mockedInvoke).toHaveBeenCalledWith('set_pimlico_api_key', {
      key: 'pim_test',
      saveAnyway: true,
    });
  });
});

describe('clearPimlicoApiKey', () => {
  it('sends clear_pimlico_api_key', async () => {
    mockedInvoke.mockResolvedValueOnce(undefined);
    await clearPimlicoApiKey();
    expect(mockedInvoke).toHaveBeenCalledWith('clear_pimlico_api_key');
  });
});

describe('testPimlicoApiKey', () => {
  it('sends test_pimlico_api_key with optional key and network', async () => {
    mockedInvoke.mockResolvedValueOnce({ result: 'ok' });
    const result = await testPimlicoApiKey({ key: 'pim_test', network: 'sepolia' });
    expect(mockedInvoke).toHaveBeenCalledWith('test_pimlico_api_key', {
      key: 'pim_test',
      network: 'sepolia',
    });
    expect(result).toEqual({ result: 'ok' });
  });

  it('maps unknown result to unreachable', async () => {
    mockedInvoke.mockResolvedValueOnce({ result: 'weird' });
    const result = await testPimlicoApiKey();
    expect(result).toEqual({ result: 'unreachable' });
  });
});

describe('pimlicoSaveErrorCode', () => {
  it('reads wallet_err_json codes', () => {
    expect(pimlicoSaveErrorCode('{"code":"PIMLICO_INVALID_KEY","message":"no"}')).toBe(
      'PIMLICO_INVALID_KEY',
    );
    expect(
      pimlicoSaveErrorCode({ message: '{"code":"PIMLICO_UNREACHABLE","message":"down"}' }),
    ).toBe('PIMLICO_UNREACHABLE');
    expect(pimlicoSaveErrorCode('{"code":"BUNDLER_CONFIG","message":"empty"}')).toBe(
      'BUNDLER_CONFIG',
    );
    expect(pimlicoSaveErrorCode('{"code":"OTHER","message":"x"}')).toBeNull();
  });
});

describe('bundlerReadyForSponsoredWrites', () => {
  it('treats env operator key as ready and none/override as needing a prompt', () => {
    expect(
      bundlerReadyForSponsoredWrites({ source: 'pimlico' }),
    ).toBe(true);
    expect(bundlerReadyForSponsoredWrites({ source: 'none' })).toBe(false);
    expect(bundlerReadyForSponsoredWrites({ source: 'blocked_alchemy_override' })).toBe(false);
  });
});

describe('isBundlerConfigError', () => {
  it('detects BUNDLER_CONFIG wallet errors', () => {
    expect(isBundlerConfigError('{"code":"BUNDLER_CONFIG","message":"no"}')).toBe(true);
    expect(isBundlerConfigError('{"code":"PIMLICO_INVALID_KEY","message":"no"}')).toBe(false);
  });
});

describe('sponsoredWriteNeedsPimlicoPrompt', () => {
  it('is false when source is pimlico even without a stored key', async () => {
    mockedInvoke.mockResolvedValueOnce({
      source: 'pimlico',
      hasStoredKey: false,
      keySource: 'env',
      storedKeyLast4: null,
    });
    await expect(sponsoredWriteNeedsPimlicoPrompt('sepolia')).resolves.toBe(false);
  });

  it('is true when source is none', async () => {
    mockedInvoke.mockResolvedValueOnce({
      source: 'none',
      hasStoredKey: false,
      keySource: 'none',
      storedKeyLast4: null,
    });
    await expect(sponsoredWriteNeedsPimlicoPrompt('sepolia')).resolves.toBe(true);
  });

  it('is true when status cannot be read', async () => {
    mockedInvoke.mockRejectedValueOnce(new Error('offline'));
    await expect(sponsoredWriteNeedsPimlicoPrompt('sepolia')).resolves.toBe(true);
  });
});

describe('classifyPimlicoApiKey', () => {
  it('accepts a trimmed pim_ key', () => {
    expect(classifyPimlicoApiKey('  pim_abc123  ')).toEqual({ ok: true, key: 'pim_abc123' });
  });

  it('rejects empty or whitespace', () => {
    expect(classifyPimlicoApiKey('')).toEqual({ ok: false, error: 'empty' });
    expect(classifyPimlicoApiKey('   ')).toEqual({ ok: false, error: 'empty' });
    expect(classifyPimlicoApiKey('pim_has space')).toEqual({ ok: false, error: 'empty' });
  });

  it('rejects URLs and Alchemy hosts', () => {
    expect(classifyPimlicoApiKey('https://api.pimlico.io/v2/11155111/rpc?apikey=x')).toEqual({
      ok: false,
      error: 'url',
    });
    expect(classifyPimlicoApiKey('https://eth-sepolia.g.alchemy.com/v2/test-key')).toEqual({
      ok: false,
      error: 'url',
    });
  });
});
