import {
  isWalletTxAnnouncementOnChainPending,
  parseWalletTxAnnouncement,
} from './dm-messages';

export type DmWalletActivityDirection = 'sent' | 'received';

export type DmWalletActivityRow = {
  id: string;
  at: number;
  direction: DmWalletActivityDirection;
  amount: string;
  asset: string;
  network: string;
  pending: boolean;
};

const DEFAULT_LIMIT = 5;

type ActivityMessage = {
  id?: string;
  content?: string | null;
  at?: number;
  mine?: boolean;
  failed?: boolean;
  pending?: boolean;
};

/** Newest `wallet_tx_announcement` rows in a DM thread. Malformed content is skipped. */
export function recentDmWalletActivity(
  messages: readonly ActivityMessage[],
  selfNpub: string | null,
  limit = DEFAULT_LIMIT,
): DmWalletActivityRow[] {
  const self = selfNpub?.trim() || null;
  const rows: DmWalletActivityRow[] = [];
  for (const msg of messages) {
    const ann = parseWalletTxAnnouncement(msg.content ?? '');
    if (!ann) continue;
    const sent = msg.mine === true || (self != null && ann.from_npub === self);
    rows.push({
      id: msg.id?.trim() || ann.tx_hash,
      at: msg.at ?? 0,
      direction: sent ? 'sent' : 'received',
      amount: ann.amount,
      asset: ann.asset,
      network: ann.network,
      pending: isWalletTxAnnouncementOnChainPending(ann, msg),
    });
  }
  rows.sort((a, b) => b.at - a.at);
  return rows.slice(0, Math.max(0, limit));
}

const NETWORK_KEYS = new Set(['sepolia', 'arbitrum', 'mainnet', 'local']);

export function dmNetworkLabelKey(network: string): string {
  const key = network.trim().toLowerCase();
  if (NETWORK_KEYS.has(key)) return `wallet.network.${key}`;
  return 'wallet.network.unknown';
}
