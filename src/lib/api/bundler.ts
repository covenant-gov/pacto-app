import { invoke } from './index';

export type BundlerStatusSource = 'pimlico' | 'none' | 'blocked_alchemy_override';
export type BundlerKeySource = 'stored' | 'env' | 'override' | 'none';
export type PimlicoKeyTestResult = 'ok' | 'invalid_key' | 'unreachable' | 'not_configured';
export type PimlicoSaveErrorCode = 'PIMLICO_INVALID_KEY' | 'PIMLICO_UNREACHABLE' | 'BUNDLER_CONFIG';

export type BundlerStatusDto = {
  source: BundlerStatusSource;
  hasStoredKey: boolean;
  keySource: BundlerKeySource;
  storedKeyLast4: string | null;
};

export type PimlicoKeyTestDto = {
  result: PimlicoKeyTestResult;
};

export type PimlicoKeyClassifyError = 'empty' | 'url';

function parseBundlerStatusSource(raw: unknown): BundlerStatusSource {
  if (raw === 'pimlico' || raw === 'none' || raw === 'blocked_alchemy_override') return raw;
  return 'none';
}

function parseBundlerKeySource(raw: unknown): BundlerKeySource {
  if (raw === 'stored' || raw === 'env' || raw === 'override' || raw === 'none') return raw;
  return 'none';
}

function parseStoredKeyLast4(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length !== 4) return null;
  return raw;
}

function parsePimlicoKeyTestResult(raw: unknown): PimlicoKeyTestResult {
  if (raw === 'ok' || raw === 'invalid_key' || raw === 'unreachable' || raw === 'not_configured') {
    return raw;
  }
  return 'unreachable';
}

function extractWalletErrorCode(err: unknown): string | null {
  const tryParse = (s: string): string | null => {
    const trimmed = s.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(trimmed) as { code?: unknown };
      return typeof parsed.code === 'string' ? parsed.code : null;
    } catch {
      return null;
    }
  };
  if (typeof err === 'string') return tryParse(err);
  if (err && typeof err === 'object') {
    const obj = err as { code?: unknown; message?: unknown };
    if (typeof obj.code === 'string') return obj.code;
    if (typeof obj.message === 'string') return tryParse(obj.message);
  }
  return null;
}

/** Reject empty keys and pasted URLs (including Alchemy hosts). Never echo the value. */
export function classifyPimlicoApiKey(
  raw: string,
): { ok: true; key: string } | { ok: false; error: PimlicoKeyClassifyError } {
  const key = raw.trim();
  if (!key || /\s/.test(key)) return { ok: false, error: 'empty' };
  const lower = key.toLowerCase();
  if (lower.includes('://') || lower.startsWith('http') || lower.includes('alchemy.com')) {
    return { ok: false, error: 'url' };
  }
  return { ok: true, key };
}

/** Backend: `get_bundler_status` — no URLs or full keys. */
export async function getBundlerStatus(network: string): Promise<BundlerStatusDto> {
  const dto = await invoke<BundlerStatusDto>('get_bundler_status', { network });
  return {
    source: parseBundlerStatusSource(dto?.source),
    hasStoredKey: dto?.hasStoredKey === true,
    keySource: parseBundlerKeySource(dto?.keySource),
    storedKeyLast4: parseStoredKeyLast4(dto?.storedKeyLast4),
  };
}

export async function setPimlicoApiKey(
  key: string,
  opts?: { saveAnyway?: boolean },
): Promise<void> {
  await invoke('set_pimlico_api_key', {
    key,
    ...(opts?.saveAnyway !== undefined ? { saveAnyway: opts.saveAnyway } : {}),
  });
}

export async function clearPimlicoApiKey(): Promise<void> {
  await invoke('clear_pimlico_api_key');
}

export async function testPimlicoApiKey(opts?: {
  key?: string;
  network?: string;
}): Promise<PimlicoKeyTestDto> {
  const dto = await invoke<PimlicoKeyTestDto>('test_pimlico_api_key', {
    key: opts?.key,
    network: opts?.network,
  });
  return { result: parsePimlicoKeyTestResult(dto?.result) };
}

export function pimlicoSaveErrorCode(err: unknown): PimlicoSaveErrorCode | null {
  const code = extractWalletErrorCode(err);
  if (code === 'PIMLICO_INVALID_KEY' || code === 'PIMLICO_UNREACHABLE' || code === 'BUNDLER_CONFIG') {
    return code;
  }
  return null;
}

/** Resolved Pimlico bundler (stored, env, or override). Not the same as hasStoredKey. */
export function bundlerReadyForSponsoredWrites(dto: Pick<BundlerStatusDto, 'source'>): boolean {
  return dto.source === 'pimlico';
}

export function isBundlerConfigError(err: unknown): boolean {
  return pimlicoSaveErrorCode(err) === 'BUNDLER_CONFIG';
}

export async function sponsoredWriteNeedsPimlicoPrompt(network: string): Promise<boolean> {
  try {
    const dto = await getBundlerStatus(network);
    return !bundlerReadyForSponsoredWrites(dto);
  } catch {
    return true;
  }
}
