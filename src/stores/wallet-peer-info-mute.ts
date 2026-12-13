import { get, writable } from 'svelte/store';
import { persistenceKey, setCurrentNpubForPersistence } from './persistence-context';

export const WALLET_PEER_INFO_MUTE_PREFIX = 'pacto_wallet_peer_info_muted';

/** Peers whose wallet-info prompts are hidden on this device. */
export const walletPeerInfoMutedNpubs = writable<string[]>([]);

function persist(ids: readonly string[]): void {
  if (typeof localStorage === 'undefined') return;
  const key = persistenceKey(WALLET_PEER_INFO_MUTE_PREFIX);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function loadWalletPeerInfoMutes(npub: string): void {
  setCurrentNpubForPersistence(npub);
  if (typeof localStorage === 'undefined') {
    walletPeerInfoMutedNpubs.set([]);
    return;
  }
  const key = persistenceKey(WALLET_PEER_INFO_MUTE_PREFIX);
  if (!key) {
    walletPeerInfoMutedNpubs.set([]);
    return;
  }
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    walletPeerInfoMutedNpubs.set(
      Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string' && id.length > 0) : [],
    );
  } catch {
    walletPeerInfoMutedNpubs.set([]);
  }
}

export function muteWalletPeerInfo(peerNpub: string): void {
  const id = peerNpub.trim();
  if (!id) return;
  walletPeerInfoMutedNpubs.update((ids) => (ids.includes(id) ? ids : [...ids, id]));
}

export function isWalletPeerInfoMuted(peerNpub: string): boolean {
  const id = peerNpub.trim();
  return id.length > 0 && get(walletPeerInfoMutedNpubs).includes(id);
}

export function resetWalletPeerInfoMutes(): void {
  walletPeerInfoMutedNpubs.set([]);
}

walletPeerInfoMutedNpubs.subscribe((ids) => {
  persist(ids);
});
