import { invoke } from "./index";
import { updateProfile } from "./nostr";
import { get } from 'svelte/store';
import { t } from 'svelte-i18n';

// Type definitions matching Rust structs
export interface LoginKeyPair {
  public: string;
  /** X-only pubkey, 64 hex chars (no 0x). */
  pubkey_hex: string;
  private: string;
  evm_private_key?: string | null;
  evm_address?: string | null;
}

/**
 * Unlock or dev hot-reload: **nsec only**. For onboarding import use `loginWithRecoveryPhrase`.
 */
export async function login(importKey: string = ''): Promise<LoginKeyPair> {
  return await invoke('login', { importKey });
}

/**
 * Import a new profile from a BIP-39 recovery phrase (12 or 24 words).
 * Sets in-memory seed so the first `encrypt` after PIN persists it like `create_account`.
 */
export async function loginWithRecoveryPhrase(mnemonic: string): Promise<LoginKeyPair> {
  return await invoke('login_with_recovery_phrase', { mnemonic });
}

/**
 * Create a new account with generated keys and mnemonic
 * @returns Public and private keys (Nostr client already initialized)
 */
export async function createAccount(): Promise<LoginKeyPair> {
  return await invoke('create_account');
}

/**
 * Connect to Nostr relays
 * @returns True if connected, false if already connected
 */
export async function connect(): Promise<boolean> {
  return await invoke('connect');
}

/**
 * Check if any account exists on this device
 * @returns True if at least one account exists
 */
export async function checkAnyAccountExists(): Promise<boolean> {
  return await invoke('check_any_account_exists');
}

/**
 * Report whether this build recognizes every local profile's storage
 * format on disk. Called before authentication; the launch gate blocks on
 * `allRecognized === false` rather than routing to onboarding or unlock.
 */
export interface StorageCompatibilityReport {
  allRecognized: boolean;
  unrecognizedCount: number;
  highestOffendingVersion: number | null;
  supportedSchemaVersion: number;
}

export async function getStorageCompatibility(): Promise<StorageCompatibilityReport> {
  return await invoke('get_storage_compatibility');
}

/**
 * Get the current active account npub
 * @returns Current account npub or error
 */
export async function getCurrentAccount(): Promise<string> {
  return await invoke('get_current_account');
}

/**
 * Get the stored EVM address for the current account (no PIN required; address is public).
 */
export async function getEvmAddress(): Promise<string | null> {
  return await invoke<string | null>('get_evm_address');
}

/**
 * Store the EVM address for the current account (called when saving keys after create/import).
 */
export async function setEvmAddress(address: string): Promise<void> {
  await invoke('set_evm_address', { address });
  try {
    await updateProfile({ name: '', avatar: '', banner: '', about: '' });
  } catch {
    // Relays offline or client not ready; local state still holds the address.
  }
}

/**
 * Sign a 32-byte Ethereum hash (hex string) with the stored EVM key.
 * Returns a 65-byte signature as 0x-prefixed hex (r || s || v).
 */
export async function signEvmHash(hashHex: string): Promise<string> {
  return await invoke<string>('sign_evm_hash', { hashHex });
}

/**
 * List all accounts on this device
 * @returns Array of account npubs
 */
export async function listAllAccounts(): Promise<string[]> {
  return await invoke('list_all_accounts');
}

/**
 * Query the backend session manager for the current lock/unlock state.
 */
export async function checkSession(): Promise<{ unlocked: boolean; lockedAt?: number }> {
  return await invoke('check_session');
}

/**
 * Send a heartbeat to the backend session manager to reset the idle timer.
 */
export async function sessionHeartbeat(): Promise<void> {
  return await invoke('session_heartbeat');
}

/** Lock the session now. The backend emits `session_locked` on success. */
export async function lockSession(): Promise<void> {
  return await invoke('lock_session');
}

/**
 * Set the idle auto-lock timeout in minutes.
 */
export async function setSessionTimeout(timeoutMinutes: number): Promise<void> {
  return await invoke('set_session_timeout', { timeoutMinutes });
}

/**
 * Get the current idle auto-lock timeout in minutes.
 */
export async function getSessionTimeout(): Promise<number> {
  return await invoke('get_session_timeout');
}

/**
 * Export the stored BIP-39 recovery phrase (requires PIN unlock / encryption key in memory).
 */
export async function exportRecoveryPhrase(): Promise<string> {
  const seed = await invoke<string | null>('get_seed');
  if (!seed?.trim()) {
    throw new Error(get(t)('auth.errorNoRecoveryPhraseStored'));
  }
  return seed.trim();
}

/**
 * Export one EVM account private key (requires PIN unlock / encryption key in memory).
 */
export async function exportEvmAccountKeyPlaintext(accountId: string): Promise<string> {
  return await invoke<string>('export_evm_account_key_plaintext', { accountId });
}

/**
 * Export the current session's decryption key as hex, for biometric-unlock
 * enrollment (`setData`). Only valid post-unlock.
 */
export async function exportEncryptionKeyMaterial(): Promise<string> {
  return await invoke<string>('export_encryption_key_material');
}

/**
 * Unlock using key material recovered from OS biometric storage instead of a
 * typed PIN.
 */
export async function unlockWithBiometricKey(keyHex: string): Promise<LoginKeyPair> {
  return await invoke<LoginKeyPair>('unlock_with_biometric_key', { keyHex });
}

/**
 * Result returned by `export_sensitive_to_clipboard`.
 * The raw secret never leaves the backend; only metadata crosses the IPC boundary.
 */
export interface SensitiveExportResult {
  exportType: string;
  accountId: string;
  clearedAt: number;
}

/**
 * Export a sensitive secret to the system clipboard without exposing it to the webview.
 * The backend writes the secret directly to the clipboard and clears it after 90 seconds.
 */
export async function exportSensitiveToClipboard(
  exportType: 'evm' | 'nostr' | 'seed',
  accountId: string | undefined,
  pin: string
): Promise<SensitiveExportResult> {
  const backendExportType = frontendToBackendExportType(exportType);
  const result = await invoke<SensitiveExportResult>('export_sensitive_to_clipboard', {
    exportType: backendExportType,
    accountId,
    pin,
  });
  return { ...result, exportType: backendToFrontendExportType(result.exportType) };
}

/**
 * Clear a secret off the system clipboard immediately, ahead of the backend's
 * 90-second timer, and drop the uncleared-export flag.
 */
export async function clearClipboard(): Promise<void> {
  await invoke<void>('clear_clipboard');
}

/** Copy the session seed and arm the 90s clipboard wipe in one backend step. */
export async function copySessionSeedToClipboard(): Promise<number> {
  return invoke<number>('copy_session_seed_to_clipboard');
}

export interface RecoveryPhraseDownloadResult {
  filename: string;
}

/** Write the session seed to Downloads. Destination is chosen in Rust. */
export async function downloadSessionSeedToDownloads(): Promise<RecoveryPhraseDownloadResult> {
  return invoke<RecoveryPhraseDownloadResult>('download_session_seed_to_downloads');
}

/** PIN-gated seed download to Downloads. Seed only. */
export async function exportSensitiveToDownloads(pin: string): Promise<RecoveryPhraseDownloadResult> {
  return invoke<RecoveryPhraseDownloadResult>('export_sensitive_to_downloads', {
    exportType: 'seed_phrase',
    pin,
  });
}

/** PIN-gated seed reveal. Secret is returned only after PIN. */
export async function exportSensitivePlaintext(pin: string): Promise<string> {
  return invoke<string>('export_sensitive_plaintext', {
    exportType: 'seed_phrase',
    pin,
  });
}

function frontendToBackendExportType(exportType: 'evm' | 'nostr' | 'seed'): string {
  switch (exportType) {
    case 'evm':
      return 'evm_account';
    case 'nostr':
      return 'nostr_nsec';
    case 'seed':
      return 'seed_phrase';
    default:
      return exportType;
  }
}

function backendToFrontendExportType(exportType: string): 'evm' | 'nostr' | 'seed' {
  switch (exportType) {
    case 'evm_account':
      return 'evm';
    case 'nostr_nsec':
      return 'nostr';
    case 'seed_phrase':
      return 'seed';
    default:
      return exportType as 'evm' | 'nostr' | 'seed';
  }
}

