import { describe, expect, it } from 'vitest';
import { dmNetworkLabelKey, recentDmWalletActivity } from './dm-wallet-activity';

const FROM = '0x1111111111111111111111111111111111111111';
const SELF = 'npub1senderaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const PEER = 'npub1recipientbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const HASH = '0xabcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

function announce(opts: { amount: string; from?: string; block?: string }): string {
  const body: Record<string, unknown> = {
    version: 1,
    type: 'wallet_tx_announcement',
    network: 'sepolia',
    asset: 'ETH',
    amount: opts.amount,
    tx_hash: HASH,
    from_npub: opts.from ?? SELF,
    to_npub: opts.from === SELF ? PEER : SELF,
    from_evm_address: FROM,
  };
  if (opts.block) body.block_number = opts.block;
  return JSON.stringify(body);
}

describe('recentDmWalletActivity', () => {
  it('keeps newest announcements, skips malformed rows, and caps the list', () => {
    const messages = [
      { id: 'a', at: 1, mine: true, content: announce({ amount: '1', block: '10' }) },
      { id: 'bad', at: 50, mine: false, content: 'hello' },
      { id: 'b', at: 3, mine: false, content: announce({ amount: '2', from: PEER, block: '11' }) },
      { id: 'c', at: 2, mine: true, content: '{not json' },
      { id: 'd', at: 4, content: announce({ amount: '3', block: '12' }) },
      { id: 'e', at: 5, mine: true, content: announce({ amount: '4', block: '13' }) },
      { id: 'f', at: 6, mine: false, content: announce({ amount: '5', from: PEER, block: '14' }) },
      { id: 'g', at: 7, mine: true, content: announce({ amount: '6', block: '15' }) },
    ];
    const rows = recentDmWalletActivity(messages, SELF, 5);
    expect(rows.map((row) => row.amount)).toEqual(['6', '5', '4', '3', '2']);
    expect(rows.map((row) => row.direction)).toEqual([
      'sent',
      'received',
      'sent',
      'sent',
      'received',
    ]);
    expect(rows.every((row) => row.pending === false)).toBe(true);
  });

  it('marks an optimistic announcement pending and treats from_npub as sent', () => {
    const rows = recentDmWalletActivity(
      [
        {
          id: 'opt-1',
          at: 9,
          mine: false,
          content: announce({ amount: '0.1' }),
        },
      ],
      SELF,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.direction).toBe('sent');
    expect(rows[0]?.pending).toBe(true);
  });
});

describe('dmNetworkLabelKey', () => {
  it('maps known networks and falls back otherwise', () => {
    expect(dmNetworkLabelKey('Sepolia')).toBe('wallet.network.sepolia');
    expect(dmNetworkLabelKey('nope')).toBe('wallet.network.unknown');
  });
});
