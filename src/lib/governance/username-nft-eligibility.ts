import {
  probeGlobalSponsorFactorySolvency,
  usernameEligibleMember,
  type GlobalSponsorFactorySolvencyDto,
} from '../api/username';
import { squadRpcUrlsForInvoke } from '../squad/squad-rpc-invoke';
import type { SupportedChainId } from '../wallet/chains';
import { isGlobalSponsorFundsErrorCode } from './gov-write-errors';

export type UsernameNftEligibility = {
  squadSignerEligible: boolean;
  captainEligible: boolean;
};

export type GlobalSponsorFactorySolvency = GlobalSponsorFactorySolvencyDto;

export type UsernameNftSponsorNoteKind = 'ok' | 'underfunded' | 'unavailable' | 'hidden';

/** Best-effort username NFT sponsorship hint for deploy pay-gas UI. */
export async function fetchUsernameNftDeployEligibility(params: {
  network: SupportedChainId | string;
  parentId: string;
  squadSignerAddress: string | null;
  captainAddress: string | null;
}): Promise<UsernameNftEligibility> {
  const network = params.network.trim();
  const squad = params.squadSignerAddress?.trim() ?? '';
  const captain = params.captainAddress?.trim() ?? '';
  if (!network || (!squad && !captain)) {
    return { squadSignerEligible: false, captainEligible: false };
  }

  const rpcUrls = squadRpcUrlsForInvoke(params.parentId, network) ?? undefined;
  const check = async (member: string): Promise<boolean> => {
    if (!member) return false;
    try {
      const row = await usernameEligibleMember(network, member, rpcUrls);
      return !!row?.tokenId?.trim();
    } catch {
      return false;
    }
  };

  const [squadSignerEligible, captainEligible] = await Promise.all([
    check(squad),
    check(captain),
  ]);
  return { squadSignerEligible, captainEligible };
}

/** Show the NFT sponsor note when the selected payer may use global username sponsorship. */
export function showUsernameNftSponsorNote(input: {
  payFrom: 'default' | 'squad';
  eligibility: UsernameNftEligibility;
}): boolean {
  if (input.payFrom === 'squad') {
    return input.eligibility.squadSignerEligible;
  }
  return input.eligibility.captainEligible || input.eligibility.squadSignerEligible;
}

/** Member used for solvency probe for the selected pay-from wallet. */
export function usernameNftSolvencyMember(input: {
  payFrom: 'default' | 'squad';
  eligibility: UsernameNftEligibility;
  squadSignerAddress: string | null;
  captainAddress: string | null;
}): string | null {
  const squad = input.squadSignerAddress?.trim() || null;
  const captain = input.captainAddress?.trim() || null;
  if (input.payFrom === 'squad') {
    return input.eligibility.squadSignerEligible ? squad : null;
  }
  if (input.eligibility.captainEligible && captain) return captain;
  if (input.eligibility.squadSignerEligible && squad) return squad;
  return null;
}

/** Probe shared paymaster deposit + global pool for a factory-lane placeholder maxCost. */
export async function fetchGlobalSponsorFactorySolvency(params: {
  network: SupportedChainId | string;
  parentId: string;
  member: string;
}): Promise<GlobalSponsorFactorySolvency | null> {
  const network = params.network.trim();
  const member = params.member.trim();
  if (!network || !member) return null;
  const rpcUrls = squadRpcUrlsForInvoke(params.parentId, network) ?? undefined;
  try {
    return await probeGlobalSponsorFactorySolvency(network, member, rpcUrls);
  } catch {
    return { ok: false, code: 'SPONSOR_PATH_UNAVAILABLE' };
  }
}

/** Note kind once NFT eligibility and solvency are known. */
export function usernameNftSponsorNoteKind(input: {
  payFrom: 'default' | 'squad';
  eligibility: UsernameNftEligibility;
  solvency: GlobalSponsorFactorySolvency | null;
}): UsernameNftSponsorNoteKind {
  if (!showUsernameNftSponsorNote(input)) return 'hidden';
  if (!input.solvency) return 'hidden';
  if (input.solvency.ok) return 'ok';
  if (isGlobalSponsorFundsErrorCode(input.solvency.code)) return 'underfunded';
  if (input.solvency.code === 'SPONSOR_PATH_UNAVAILABLE') return 'unavailable';
  return 'hidden';
}

/** Wei the underfunded-deploy gate should inspect for the selected payer. */
export function globalSponsorPayingBalance(input: {
  payFrom: 'default' | 'squad';
  defaultBalanceWei: bigint | null;
  squadBalanceWei: bigint | null;
  defaultLoading: boolean;
  squadLoading: boolean;
  /** ETH that will land on the squad key before it self-pays (fund-then-deploy). */
  plannedSquadCreditWei?: bigint;
}): { payingBalanceWei: bigint | null; balanceLoading: boolean } {
  if (input.payFrom === 'default') {
    return {
      payingBalanceWei: input.defaultBalanceWei,
      balanceLoading: input.defaultLoading,
    };
  }
  const credit = input.plannedSquadCreditWei ?? 0n;
  return {
    payingBalanceWei: input.squadBalanceWei === null ? null : input.squadBalanceWei + credit,
    balanceLoading: input.squadLoading,
  };
}

/** Block Deploy when global sponsor is insolvent and the paying key has no ETH. */
export function globalSponsorUnderfundedBlocksDeploy(input: {
  noteKind: UsernameNftSponsorNoteKind;
  payingBalanceWei: bigint | null;
  balanceLoading: boolean;
}): boolean {
  if (input.noteKind !== 'underfunded' && input.noteKind !== 'unavailable') return false;
  if (input.balanceLoading || input.payingBalanceWei === null) return false;
  return input.payingBalanceWei === 0n;
}
