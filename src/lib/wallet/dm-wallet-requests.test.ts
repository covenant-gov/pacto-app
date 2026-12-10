import { describe, expect, it } from 'vitest';
import {
  formatWalletPeerInfoDecline,
  formatWalletPeerInfoGrant,
  formatWalletPeerInfoRemind,
  formatWalletPeerInfoRequest,
  formatWalletTxRequest,
  formatWalletTxRequestCancel,
} from './dm-messages';
import {
  WALLET_PEER_INFO_REMIND_COOLDOWN_MS,
  canRemindPeerInfo,
  isPaymentRequestCancelled,
  outboundPeerInfoPending,
  peerInfoGroup,
  peerInfoRemindRemainingMs,
  pendingOutboundPayments,
} from './dm-wallet-requests';

const SELF = 'npub1senderaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const PEER = 'npub1recipientbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const ADDR = '0x1111111111111111111111111111111111111111';
const HOUR = WALLET_PEER_INFO_REMIND_COOLDOWN_MS;

function info(id: string, at: number, requestId: string, mine = true) {
  return {
    id,
    at,
    mine,
    content: formatWalletPeerInfoRequest({ request_id: requestId, requester_npub: mine ? SELF : PEER }),
  };
}

describe('peerInfoGroup', () => {
  const four = [
    info('a', 1_000, 'r1'),
    info('b', 2_000, 'r2'),
    info('c', 3_000, 'r3'),
    info('d', 4_000, 'r4'),
  ];

  it('collapses four pending requests onto the newest anchor', () => {
    const group = peerInfoGroup(four, 'out');
    expect(group?.count).toBe(4);
    expect(group?.anchorId).toBe('d');
    expect(group?.newestRequestId).toBe('r4');
    expect(group?.status).toBe('pending');
    expect(group?.firstAt).toBe(1_000);
    expect(group?.lastAt).toBe(4_000);
    expect(group?.sentAt).toEqual([4_000, 3_000, 2_000, 1_000]);
  });

  it('clears the whole group when one decline or grant matches any id', () => {
    const declined = [
      ...four,
      {
        id: 'dec',
        at: 5_000,
        mine: false,
        content: formatWalletPeerInfoDecline({ request_id: 'r2' }),
      },
    ];
    const afterDecline = peerInfoGroup(declined, 'out');
    expect(afterDecline?.status).toBe('declined');
    expect(afterDecline?.anchorId).toBe('d');
    expect(outboundPeerInfoPending(declined)).toBeNull();

    const granted = [
      ...four,
      {
        id: 'g',
        at: 5_000,
        mine: false,
        content: formatWalletPeerInfoGrant({
          request_id: 'r4',
          grantor_npub: PEER,
          evm_address: ADDR,
        }),
      },
    ];
    expect(peerInfoGroup(granted, 'out')?.status).toBe('accepted');
  });

  it('does not let a remind increase the count, and the cooldown resets from the remind', () => {
    const reminded = [
      ...four,
      {
        id: 'rem',
        at: 4_000 + 30 * 60 * 1000,
        mine: true,
        content: formatWalletPeerInfoRemind({ request_id: 'r4' }),
      },
    ];
    const group = peerInfoGroup(reminded, 'out');
    expect(group?.count).toBe(4);
    expect(group?.status).toBe('pending');
    const nowInside = 4_000 + 30 * 60 * 1000;
    expect(canRemindPeerInfo(four, group!, nowInside)).toBe(false);
    expect(peerInfoRemindRemainingMs(four, group!, nowInside)).toBeGreaterThan(0);
    const afterRemind = 4_000 + 30 * 60 * 1000 + HOUR - 1;
    expect(canRemindPeerInfo(reminded, group!, afterRemind)).toBe(false);
    expect(canRemindPeerInfo(reminded, group!, 4_000 + 30 * 60 * 1000 + HOUR)).toBe(true);
  });

  it('keeps a payment request out of the info group', () => {
    const messages = [
      ...four,
      {
        id: 'pay',
        at: 6_000,
        mine: true,
        content: formatWalletTxRequest({
          request_id: 'pay-1',
          network: 'sepolia',
          asset: 'ETH',
          amount: '0.01',
          from_evm_address: ADDR,
        }),
      },
    ];
    expect(peerInfoGroup(messages, 'out')?.count).toBe(4);
    expect(pendingOutboundPayments(messages).map((row) => row.requestId)).toEqual(['pay-1']);
    const cancelled = [
      ...messages,
      {
        id: 'cx',
        at: 7_000,
        mine: true,
        content: formatWalletTxRequestCancel({ request_id: 'pay-1' }),
      },
    ];
    expect(pendingOutboundPayments(cancelled)).toEqual([]);
    expect(isPaymentRequestCancelled(cancelled, 'pay-1')).toBe(true);
  });

  it('hides inbound prompts when muted and still shows the outbound group', () => {
    const inbound = four.map((row) => ({ ...row, mine: false }));
    expect(peerInfoGroup(inbound, 'in', { muted: true })).toBeNull();
    expect(peerInfoGroup(four, 'out', { muted: true })?.count).toBe(4);
  });
});
