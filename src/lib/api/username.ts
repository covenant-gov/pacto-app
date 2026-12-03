import { invoke } from './index';

export type UsernameRecordDto = {
  name: string;
  evmAddress: string;
  pendingAddress: string;
  tokenId: string;
};

export type UsernameEligibleMemberDto = {
  npubHash: string;
  tokenId: string;
};

export type UsernameClaimRow = {
  npub: string;
  username: string;
  npubHash: string;
  tokenId: string;
  linkEventId: string | null;
  policyVersion: number;
  network: string;
  updatedAtMs: number;
};

export type UsernameClaimResult = {
  network: string;
  chainId: number;
  path: string;
  username: string;
  npubHash: string;
  tokenId: string;
  linkEventId: string;
  txHash?: string;
  userOpHash?: string;
  evmAddress: string;
  policyVersion: number;
};

export type UsernameTransferResult = {
  network: string;
  chainId: number;
  path: string;
  npubHash: string;
  txHash?: string;
  userOpHash?: string;
  tokenId?: string;
  pendingAddress?: string;
};

function isTauri(): boolean {
  return typeof window !== 'undefined' && !!(window as { __TAURI__?: unknown }).__TAURI__;
}

function inVitest(): boolean {
  return (
    (typeof import.meta.env !== 'undefined' && !!import.meta.env.VITEST) ||
    (typeof process !== 'undefined' && !!process.env?.VITEST)
  );
}

/** Writes require the desktop app; vitest mocks invoke and skips this gate. */
function requireDesktopUsernameWrite(): void {
  if (inVitest()) return;
  if (!isTauri()) {
    throw new Error('Username writes are only available in the desktop app.');
  }
}

export async function usernameNameAvailable(
  network: string,
  name: string,
  rpcUrls?: string[],
): Promise<boolean> {
  return invoke<boolean>('username_name_available', { network, name, rpcUrls });
}

export async function usernameCanBootstrapClaim(
  network: string,
  npubHash: string,
  member?: string,
  rpcUrls?: string[],
): Promise<boolean> {
  return invoke<boolean>('username_can_bootstrap_claim', {
    network,
    member: member ?? null,
    npubHash,
    rpcUrls,
  });
}

export async function usernameNpubOf(
  network: string,
  evmAddress: string,
  rpcUrls?: string[],
): Promise<string> {
  return invoke<string>('username_npub_of', { network, evmAddress, rpcUrls });
}

export async function usernameRecordOf(
  network: string,
  npubHash: string,
  rpcUrls?: string[],
): Promise<UsernameRecordDto> {
  return invoke<UsernameRecordDto>('username_record_of', { network, npubHash, rpcUrls });
}

export async function usernameRecordForNpub(
  network: string,
  npub: string,
  rpcUrls?: string[],
): Promise<UsernameRecordDto> {
  return invoke<UsernameRecordDto>('username_record_for_npub', { network, npub, rpcUrls });
}

export async function usernameEligibleMember(
  network: string,
  member: string,
  rpcUrls?: string[],
): Promise<UsernameEligibleMemberDto> {
  return invoke<UsernameEligibleMemberDto>('username_eligible_member', {
    network,
    member,
    rpcUrls,
  });
}

export type GlobalSponsorFactorySolvencyDto = {
  ok: boolean;
  code?: string | null;
};

/** Factory-lane placeholder maxCost vs shared paymaster EP deposit + global pool. */
export async function probeGlobalSponsorFactorySolvency(
  network: string,
  member: string,
  rpcUrls?: string[],
): Promise<GlobalSponsorFactorySolvencyDto> {
  return invoke<GlobalSponsorFactorySolvencyDto>('probe_global_sponsor_factory_solvency', {
    network,
    member,
    rpcUrls,
  });
}

export async function usernameIsPendingTransfer(
  network: string,
  npubHash: string,
  rpcUrls?: string[],
): Promise<boolean> {
  return invoke<boolean>('username_is_pending_transfer', { network, npubHash, rpcUrls });
}

export async function usernameBootstrapSpendablePoolWei(
  network: string,
  rpcUrls?: string[],
): Promise<string> {
  return invoke<string>('username_bootstrap_spendable_pool_wei', { network, rpcUrls });
}

export async function usernameGlobalSpendablePoolWei(
  network: string,
  rpcUrls?: string[],
): Promise<string> {
  return invoke<string>('username_global_spendable_pool_wei', { network, rpcUrls });
}

export async function usernameUsedNonce(
  network: string,
  npubHash: string,
  rpcUrls?: string[],
): Promise<string> {
  return invoke<string>('username_used_nonce', { network, npubHash, rpcUrls });
}

export async function usernameGetCachedClaim(): Promise<UsernameClaimRow | null> {
  return invoke<UsernameClaimRow | null>('username_get_cached_claim');
}

export type UsernameAccountState = {
  cached: UsernameClaimRow | null;
  /** Null when this pass could not read the chain. */
  record: UsernameRecordDto | null;
  pendingTransfer: boolean;
  chainError: string | null;
};

/** Local claim row plus this account's username NFT record. Chain failures stay in `chainError`. */
export async function usernameSyncAccountState(
  network: string,
  rpcUrls?: string[],
  options?: { forceLinkRestore?: boolean },
): Promise<UsernameAccountState> {
  return invoke<UsernameAccountState>('username_sync_account_state', {
    network,
    rpcUrls,
    forceLinkRestore: options?.forceLinkRestore ?? null,
  });
}

export async function usernameClaim(
  network: string,
  name: string,
  rpcUrls?: string[],
): Promise<UsernameClaimResult> {
  requireDesktopUsernameWrite();
  return invoke<UsernameClaimResult>('username_claim', { network, name, rpcUrls });
}

export async function usernameInitiateAddressTransfer(
  network: string,
  npubHash: string,
  newAddress: string,
  rpcUrls?: string[],
): Promise<UsernameTransferResult> {
  requireDesktopUsernameWrite();
  return invoke<UsernameTransferResult>('username_initiate_address_transfer', {
    network,
    npubHash,
    newAddress,
    rpcUrls,
  });
}

export async function usernameClaimAddressTransfer(
  network: string,
  npubHash: string,
  rpcUrls?: string[],
): Promise<UsernameTransferResult> {
  requireDesktopUsernameWrite();
  return invoke<UsernameTransferResult>('username_claim_address_transfer', {
    network,
    npubHash,
    rpcUrls,
  });
}

export async function usernameCancelAddressTransfer(
  network: string,
  npubHash: string,
  rpcUrls?: string[],
): Promise<UsernameTransferResult> {
  requireDesktopUsernameWrite();
  return invoke<UsernameTransferResult>('username_cancel_address_transfer', {
    network,
    npubHash,
    rpcUrls,
  });
}
