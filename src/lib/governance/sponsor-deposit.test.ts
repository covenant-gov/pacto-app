import { describe, expect, it } from 'vitest';
import { parseOptionalDepositWei } from './sponsor-deposit';
import {
  globalSponsorPayingBalance,
  globalSponsorUnderfundedBlocksDeploy,
  showUsernameNftSponsorNote,
  usernameNftSponsorNoteKind,
} from './username-nft-eligibility';

describe('parseOptionalDepositWei', () => {
  it('treats empty input as zero', () => {
    expect(parseOptionalDepositWei('')).toBe(0n);
  });

  it('parses decimal eth amounts', () => {
    expect(parseOptionalDepositWei('0.01')).toBe(10000000000000000n);
  });

  it('rejects invalid amounts', () => {
    expect(parseOptionalDepositWei('not-eth')).toBeNull();
  });
});

describe('showUsernameNftSponsorNote', () => {
  it('shows for squad payer when roster is eligible', () => {
    expect(
      showUsernameNftSponsorNote({
        payFrom: 'squad',
        eligibility: { squadSignerEligible: true, captainEligible: false },
      }),
    ).toBe(true);
  });

  it('shows for default payer when captain or squad is eligible', () => {
    expect(
      showUsernameNftSponsorNote({
        payFrom: 'default',
        eligibility: { squadSignerEligible: false, captainEligible: true },
      }),
    ).toBe(true);
  });

  it('hides when no eligible member', () => {
    expect(
      showUsernameNftSponsorNote({
        payFrom: 'default',
        eligibility: { squadSignerEligible: false, captainEligible: false },
      }),
    ).toBe(false);
  });
});

describe('usernameNftSponsorNoteKind', () => {
  const eligible = { squadSignerEligible: true, captainEligible: false };

  it('hides while solvency is unknown', () => {
    expect(
      usernameNftSponsorNoteKind({
        payFrom: 'squad',
        eligibility: eligible,
        solvency: null,
      }),
    ).toBe('hidden');
  });

  it('shows ok when solvency passes', () => {
    expect(
      usernameNftSponsorNoteKind({
        payFrom: 'squad',
        eligibility: eligible,
        solvency: { ok: true },
      }),
    ).toBe('ok');
  });

  it('shows underfunded for deposit / pool shortfalls', () => {
    expect(
      usernameNftSponsorNoteKind({
        payFrom: 'squad',
        eligibility: eligible,
        solvency: { ok: false, code: 'PAYMASTER_DEPOSIT_LOW' },
      }),
    ).toBe('underfunded');
  });

  it('hides for non-funds solvency failures', () => {
    expect(
      usernameNftSponsorNoteKind({
        payFrom: 'squad',
        eligibility: eligible,
        solvency: { ok: false, code: 'BUNDLER_CONFIG' },
      }),
    ).toBe('hidden');
  });

  it('shows unavailable when the solvency probe cannot run', () => {
    expect(
      usernameNftSponsorNoteKind({
        payFrom: 'squad',
        eligibility: eligible,
        solvency: { ok: false, code: 'SPONSOR_PATH_UNAVAILABLE' },
      }),
    ).toBe('unavailable');
  });
});

describe('globalSponsorUnderfundedBlocksDeploy', () => {
  it('blocks only when underfunded and paying key has zero ETH', () => {
    expect(
      globalSponsorUnderfundedBlocksDeploy({
        noteKind: 'underfunded',
        payingBalanceWei: 0n,
        balanceLoading: false,
      }),
    ).toBe(true);
    expect(
      globalSponsorUnderfundedBlocksDeploy({
        noteKind: 'underfunded',
        payingBalanceWei: 1n,
        balanceLoading: false,
      }),
    ).toBe(false);
    expect(
      globalSponsorUnderfundedBlocksDeploy({
        noteKind: 'ok',
        payingBalanceWei: 0n,
        balanceLoading: false,
      }),
    ).toBe(false);
  });

  it('blocks when the solvency probe is unavailable and paying key has zero ETH', () => {
    expect(
      globalSponsorUnderfundedBlocksDeploy({
        noteKind: 'unavailable',
        payingBalanceWei: 0n,
        balanceLoading: false,
      }),
    ).toBe(true);
    expect(
      globalSponsorUnderfundedBlocksDeploy({
        noteKind: 'unavailable',
        payingBalanceWei: 1n,
        balanceLoading: false,
      }),
    ).toBe(false);
  });
});

describe('globalSponsorPayingBalance', () => {
  const underfunded = (paying: ReturnType<typeof globalSponsorPayingBalance>) =>
    globalSponsorUnderfundedBlocksDeploy({
      noteKind: 'underfunded',
      payingBalanceWei: paying.payingBalanceWei,
      balanceLoading: paying.balanceLoading,
    });

  it('uses the default wallet when that payer is selected', () => {
    const paying = globalSponsorPayingBalance({
      payFrom: 'default',
      defaultBalanceWei: 1n,
      squadBalanceWei: 0n,
      defaultLoading: false,
      squadLoading: false,
    });
    expect(paying.payingBalanceWei).toBe(1n);
    expect(underfunded(paying)).toBe(false);
  });

  it('blocks a squad payer with zero ETH and no planned credit', () => {
    const paying = globalSponsorPayingBalance({
      payFrom: 'squad',
      defaultBalanceWei: 1n,
      squadBalanceWei: 0n,
      defaultLoading: false,
      squadLoading: false,
    });
    expect(paying.payingBalanceWei).toBe(0n);
    expect(underfunded(paying)).toBe(true);
  });

  it('counts planned squad credit toward the squad payer', () => {
    const paying = globalSponsorPayingBalance({
      payFrom: 'squad',
      defaultBalanceWei: 1n,
      squadBalanceWei: 0n,
      defaultLoading: false,
      squadLoading: false,
      plannedSquadCreditWei: 1n,
    });
    expect(paying.payingBalanceWei).toBe(1n);
    expect(underfunded(paying)).toBe(false);
  });

  it('does not block while the paying balance is loading or unknown', () => {
    expect(
      underfunded(
        globalSponsorPayingBalance({
          payFrom: 'default',
          defaultBalanceWei: 0n,
          squadBalanceWei: 0n,
          defaultLoading: true,
          squadLoading: false,
        }),
      ),
    ).toBe(false);
    expect(
      underfunded(
        globalSponsorPayingBalance({
          payFrom: 'squad',
          defaultBalanceWei: 1n,
          squadBalanceWei: null,
          defaultLoading: false,
          squadLoading: false,
        }),
      ),
    ).toBe(false);
  });
});
