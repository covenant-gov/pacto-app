import { get } from 'svelte/store';
import { t } from 'svelte-i18n';
import {
  deployNavePirataForParent,
  deploySquadSponsorHatsForParent,
  quartermasterBootstrapCrew,
  type SquadSponsorDeployResultDto,
  type SquadSponsorDeploySignerWallet,
} from './api';
import { runOnChainInBackground } from '../evm/on-chain-background';
import { resolveSquadRosterEvmAddress } from '../squad/squad-roster-binding';
import type { SupportedChainId } from '../wallet/chains';
import { getInvokeErrorMessage } from '../utils/tauri-errors';
import {
  govWriteErrorMessage,
  parseWalletErrorCode,
} from './gov-write-errors';
import { getAddress, isAddress } from 'viem';
import { showToast } from '../../stores/toast';
import type { PactoGovDeployComplete } from './start-pacto-gov-deploy';
import type { SquadParamsInput } from './squad-params';
import { validateSquadParams } from './squad-params';

export type CombinedGovSponsorDeployComplete = {
  gov: PactoGovDeployComplete | null;
  sponsor: {
    txHash: string;
    chain: string;
    sponsorAddress: string;
    providerPayload: string;
    infraRowId: string;
  } | null;
  bootstrapped: boolean;
  /** Set when gov+sponsor succeeded but crew mint failed (soft-fail). */
  bootstrapError?: string;
  /** Gov mined but hats sponsor failed — open Finish sponsor from Launchpad. */
  finishSponsorNeeded?: boolean;
  /** Member-safe sponsor failure copy (already mapped when possible). */
  sponsorError?: string;
  /** wallet_err_json code when present (e.g. PAYMASTER_DEPOSIT_LOW). */
  sponsorErrorCode?: string;
};

function normalizeAddress(raw: string): string | null {
  const t = raw.trim();
  if (!t || !isAddress(t as `0x${string}`)) return null;
  try {
    return getAddress(t as `0x${string}`);
  } catch {
    return null;
  }
}

/** Shared roster EVMs eligible for bootstrapCrew (captain and payer-only Default excluded). */
export function bootstrapCrewCandidates(
  memberOptions: { address: string; label?: string }[],
  captainAddress: string,
  excludeAddresses: string[] = [],
): string[] {
  const captain = normalizeAddress(captainAddress)?.toLowerCase() ?? '';
  const excluded = new Set(
    excludeAddresses
      .map((a) => normalizeAddress(a)?.toLowerCase())
      .filter((a): a is string => !!a),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of memberOptions) {
    const addr = normalizeAddress(m.address);
    if (!addr) continue;
    const key = addr.toLowerCase();
    if (captain && key === captain) continue;
    if (excluded.has(key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(addr);
  }
  return out;
}

/** True when address is one of the squad-assigned roster EVMs (hat recipients). */
export function isRosterHatRecipientAddress(
  address: string,
  memberOptions: { address: string }[],
): boolean {
  const target = normalizeAddress(address)?.toLowerCase();
  if (!target) return false;
  for (const m of memberOptions) {
    const addr = normalizeAddress(m.address)?.toLowerCase();
    if (addr && addr === target) return true;
  }
  return false;
}

/**
 * Bootstrap when the deployer is captain (roster EVM) and that roster key pays.
 * Default-as-funding in the wizard transfers ETH first, then deploys with `payFrom: squad`.
 */
export function canBootstrapCrewDuringDeploy(params: {
  captainAddress: string;
  squadRosterAddress: string | null | undefined;
  /** Effective fee payer; `default` disables bootstrap in the deploy wizard. */
  payFrom?: SquadSponsorDeploySignerWallet;
}): boolean {
  const roster = normalizeAddress(params.squadRosterAddress ?? '');
  const captain = normalizeAddress(params.captainAddress);
  if (!roster || !captain) return false;
  if (roster.toLowerCase() !== captain.toLowerCase()) return false;
  if (params.payFrom === 'default') return false;
  return true;
}

/**
 * Soft-fails so gov+sponsor still finalize. Caller must only invoke when
 * {@link canBootstrapCrewDuringDeploy} is true (self as captain).
 */
async function runBootstrapCrewStep(params: {
  network: SupportedChainId;
  parentId: string;
  quartermaster: string;
  candidates: string[];
  /** Combined deploy: captain address must be this user's roster key. */
  captainMustBeRoster?: string;
  onProgress?: (step: 'bootstrap') => void;
}): Promise<{ bootstrapped: boolean; bootstrapError?: string }> {
  params.onProgress?.('bootstrap');
  try {
    const rosterRaw = await resolveSquadRosterEvmAddress(params.parentId);
    const roster = normalizeAddress(rosterRaw ?? '');
    if (!roster) {
      throw new Error(get(t)('governance.deployGovAndSponsor.error.bootstrapMissingRoster'));
    }
    const required = params.captainMustBeRoster
      ? normalizeAddress(params.captainMustBeRoster)
      : null;
    if (required && roster.toLowerCase() !== required.toLowerCase()) {
      throw new Error(get(t)('governance.deployGovAndSponsor.error.bootstrapSignerMismatch'));
    }
    await quartermasterBootstrapCrew({
      network: params.network,
      parentId: params.parentId,
      quartermaster: params.quartermaster,
      candidates: params.candidates,
    });
    return { bootstrapped: true };
  } catch (e) {
    const bootstrapError = getInvokeErrorMessage(e, get(t)('governance.deployGovAndSponsor.error.bootstrapFailed'));
    return { bootstrapped: false, bootstrapError };
  }
}

function normalizeInitialDepositWei(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return '0';
  if (!/^\d+$/.test(trimmed)) return null;
  return trimmed;
}

/** Sequential Nave Pirata → hats sponsor → optional bootstrapCrew. */
export function startPactoGovAndSponsorDeploy(params: {
  parentId: string;
  /** When set and distinct from parentId, roster rows may live under the announcements MLS id. */
  announcementsGroupId?: string | null;
  squadNetwork: SupportedChainId | null;
  captain: string;
  initialDepositWei: string;
  bootstrapCrew: boolean;
  memberOptions: { address: string; label?: string }[];
  /** Payer-only Default (and similar) must not receive crew hats. */
  bootstrapExcludeAddresses?: string[];
  signerWallet?: SquadSponsorDeploySignerWallet;
  squadParams?: SquadParamsInput | null;
  onProgress?: (step: 'gov' | 'sponsor' | 'bootstrap') => void;
  onComplete: (out: CombinedGovSponsorDeployComplete) => void | Promise<void>;
  onReject?: (message: string) => void;
  onError?: (message: string) => void;
}): boolean {
  const parentId = params.parentId.trim();
  if (!parentId) return false;

  const announcements = params.announcementsGroupId?.trim() || '';
  const altParentId =
    announcements && announcements !== parentId ? announcements : null;

  const network = params.squadNetwork;
  if (!network) {
    const message = get(t)('governance.deployGovAndSponsor.error.noNetwork');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const captain = normalizeAddress(params.captain);
  if (!captain) {
    const message = get(t)('governance.deployGovAndSponsor.error.captainRequired');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  if (!isRosterHatRecipientAddress(captain, params.memberOptions)) {
    const message = get(t)('governance.deployGovAndSponsor.error.captainNotRoster');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const depositWei = normalizeInitialDepositWei(params.initialDepositWei);
  if (depositWei === null) {
    const message = get(t)('governance.deployGovAndSponsor.deposit.error.nonNegativeWei');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  if (params.squadParams) {
    const paramsErr = validateSquadParams(params.squadParams);
    if (paramsErr) {
      if (params.onReject) params.onReject(paramsErr);
      else showToast(paramsErr);
      return false;
    }
  }

  const signerWallet = params.signerWallet ?? 'squad';
  const crewCandidates = params.bootstrapCrew
    ? bootstrapCrewCandidates(
        params.memberOptions,
        captain,
        params.bootstrapExcludeAddresses ?? [],
      )
    : [];
  if (params.bootstrapCrew && crewCandidates.length === 0) {
    const message = get(t)('governance.deployGovAndSponsor.error.bootstrapNoCrewExcludingCaptain');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }
  if (
    params.bootstrapCrew &&
    !canBootstrapCrewDuringDeploy({
      captainAddress: captain,
      squadRosterAddress: captain,
      payFrom: signerWallet,
    })
  ) {
    const message = get(t)('governance.deployGovAndSponsor.error.bootstrapPayer');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  runOnChainInBackground({
    startedToast: get(t)('governance.deployGovAndSponsor.toastStarted'),
    subject: get(t)('governance.deployGovAndSponsor.subject'),
    parentId,
    chainId: network,
    job: async () => {
      const rosterRaw = await resolveSquadRosterEvmAddress(
        altParentId || parentId,
      );
      const roster = normalizeAddress(rosterRaw ?? '');
      if (!roster || roster.toLowerCase() !== captain.toLowerCase()) {
        throw new Error(get(t)('governance.deployGovAndSponsor.error.captainRosterMismatch'));
      }

      params.onProgress?.('gov');
      const govResult = await deployNavePirataForParent({
        network,
        parentId,
        captain,
        metadataUri: `pacto://squad/${parentId}`,
        signerWallet,
        altParentId,
        squadParams: params.squadParams ?? null,
      });

      params.onProgress?.('sponsor');
      let sponsorResult: SquadSponsorDeployResultDto | null = null;
      let finishSponsorNeeded = false;
      let sponsorError: string | undefined;
      let sponsorErrorCode: string | undefined;
      try {
        sponsorResult = await deploySquadSponsorHatsForParent({
          network,
          parentId,
          topHatId: govResult.topHatId,
          initialDepositWei: depositWei,
          signerWallet,
        });
      } catch (e) {
        finishSponsorNeeded = true;
        sponsorErrorCode = parseWalletErrorCode(e) ?? undefined;
        sponsorError = govWriteErrorMessage(
          e,
          get(t)('governance.deployGovAndSponsor.error.sponsorAfterGovFailed'),
        );
      }

      let bootstrapped = false;
      let bootstrapError: string | undefined;
      if (sponsorResult && params.bootstrapCrew && crewCandidates.length > 0) {
        if (
          canBootstrapCrewDuringDeploy({
            captainAddress: captain,
            squadRosterAddress: roster,
            payFrom: signerWallet,
          })
        ) {
          const boot = await runBootstrapCrewStep({
            network,
            parentId,
            quartermaster: govResult.quartermaster,
            candidates: crewCandidates,
            captainMustBeRoster: captain,
            onProgress: () => params.onProgress?.('bootstrap'),
          });
          bootstrapped = boot.bootstrapped;
          bootstrapError = boot.bootstrapError;
        }
      }

      return {
        govResult,
        sponsorResult,
        bootstrapped,
        bootstrapError,
        finishSponsorNeeded,
        sponsorError,
        sponsorErrorCode,
      };
    },
    onSuccess: async ({
      govResult,
      sponsorResult,
      bootstrapped,
      bootstrapError,
      finishSponsorNeeded,
      sponsorError,
      sponsorErrorCode,
    }) => {
      await params.onComplete({
        gov: {
          txHash: govResult.txHash,
          chain: govResult.chain,
          topHatId: govResult.topHatId,
          safeAddress: govResult.safeAddress,
          providerPayload: govResult.providerPayload,
          infraRowId: govResult.infraRowId,
        },
        sponsor: sponsorResult
          ? {
              txHash: sponsorResult.txHash,
              chain: sponsorResult.chain,
              sponsorAddress: sponsorResult.sponsorAddress,
              providerPayload: sponsorResult.providerPayload,
              infraRowId: sponsorResult.infraRowId,
            }
          : null,
        bootstrapped,
        bootstrapError,
        finishSponsorNeeded,
        sponsorError,
        sponsorErrorCode,
      });
    },
    onError: params.onError,
  });
  return true;
}

/** Hats sponsor only (gov already deployed). Optional bootstrap when quartermaster is known. */
export function startHatsSponsorOnlyDeploy(params: {
  parentId: string;
  squadNetwork: SupportedChainId | null;
  topHatId: string;
  initialDepositWei: string;
  bootstrapCrew: boolean;
  memberOptions: { address: string; label?: string }[];
  /** Required when bootstrapCrew is true. */
  quartermaster?: string;
  /** Used to exclude captain from bootstrap list; optional. */
  captainAddress?: string;
  bootstrapExcludeAddresses?: string[];
  signerWallet?: SquadSponsorDeploySignerWallet;
  onProgress?: (step: 'sponsor' | 'bootstrap') => void;
  onComplete: (out: CombinedGovSponsorDeployComplete) => void | Promise<void>;
  onReject?: (message: string) => void;
  onError?: (message: string) => void;
}): boolean {
  const parentId = params.parentId.trim();
  if (!parentId) return false;

  const network = params.squadNetwork;
  if (!network) {
    const message = get(t)('governance.deployGovAndSponsor.error.noNetwork');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const topHatId = params.topHatId.trim();
  if (!topHatId) {
    const message = get(t)('governance.deployGovAndSponsor.error.missingTopHat');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const depositWei = normalizeInitialDepositWei(params.initialDepositWei);
  if (depositWei === null) {
    const message = get(t)('governance.deployGovAndSponsor.deposit.error.nonNegativeWei');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const signerWallet = params.signerWallet ?? 'squad';
  const crewCandidates = params.bootstrapCrew
    ? bootstrapCrewCandidates(
        params.memberOptions,
        params.captainAddress ?? '',
        params.bootstrapExcludeAddresses ?? [],
      )
    : [];
  if (params.bootstrapCrew && crewCandidates.length === 0) {
    const message = get(t)('governance.deployGovAndSponsor.error.bootstrapNoCrew');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  const qm = params.quartermaster?.trim() ?? '';
  if (params.bootstrapCrew && !qm) {
    const message = get(t)('governance.deployGovAndSponsor.error.quartermasterRequired');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }
  if (
    params.bootstrapCrew &&
    !canBootstrapCrewDuringDeploy({
      captainAddress: params.captainAddress?.trim() || '',
      squadRosterAddress: params.captainAddress?.trim() || '',
      payFrom: signerWallet,
    })
  ) {
    const message = get(t)('governance.deployGovAndSponsor.error.bootstrapPayer');
    if (params.onReject) params.onReject(message);
    else showToast(message);
    return false;
  }

  runOnChainInBackground({
    startedToast: get(t)('governance.deployGovAndSponsor.toastSponsorStarted'),
    subject: get(t)('governance.deployGovAndSponsor.sponsorSubject'),
    parentId,
    chainId: network,
    job: async () => {
      params.onProgress?.('sponsor');
      const sponsorResult = await deploySquadSponsorHatsForParent({
        network,
        parentId,
        topHatId,
        initialDepositWei: depositWei,
        signerWallet,
      });

      let bootstrapped = false;
      let bootstrapError: string | undefined;
      if (params.bootstrapCrew && crewCandidates.length > 0 && qm) {
        const rosterRaw = await resolveSquadRosterEvmAddress(parentId);
        const captainForGate = params.captainAddress?.trim() || rosterRaw || '';
        if (
          canBootstrapCrewDuringDeploy({
            captainAddress: captainForGate,
            squadRosterAddress: rosterRaw,
            payFrom: signerWallet,
          })
        ) {
          const boot = await runBootstrapCrewStep({
            network,
            parentId,
            quartermaster: qm,
            candidates: crewCandidates,
            captainMustBeRoster: captainForGate || undefined,
            onProgress: () => params.onProgress?.('bootstrap'),
          });
          bootstrapped = boot.bootstrapped;
          bootstrapError = boot.bootstrapError;
        }
      }

      return { sponsorResult, bootstrapped, bootstrapError };
    },
    onSuccess: async ({ sponsorResult, bootstrapped, bootstrapError }) => {
      await params.onComplete({
        gov: null,
        sponsor: {
          txHash: sponsorResult.txHash,
          chain: sponsorResult.chain,
          sponsorAddress: sponsorResult.sponsorAddress,
          providerPayload: sponsorResult.providerPayload,
          infraRowId: sponsorResult.infraRowId,
        },
        bootstrapped,
        bootstrapError,
      });
    },
    onError: params.onError,
  });
  return true;
}
