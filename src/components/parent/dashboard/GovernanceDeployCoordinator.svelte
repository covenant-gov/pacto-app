<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  const tFn = get(t);
  import type { SquadGovernanceChannelMode } from '../../../stores/app';
  import { showToast } from '../../../stores/toast';
  import { TREASURY_SAFE_UI_CAP } from '../../../lib/treasury/treasury-safes';
  import { requireBackupVerified } from '../../../stores/backup-verification';
  import { DEFAULT_CHAIN_ID, type SupportedChainId } from '../../../lib/wallet/chains';
  import { explorerExternalLink } from '../../../lib/evm/on-chain-background';
  import { govAndSponsorCompletionToast } from '../../../lib/governance/deploy-completion';
  import { openSettingsSponsoredGas } from '../../../stores/sensitive-export';
  import type {
    PactoGovCaptainOption,
    PactoGovDeployComplete,
  } from '../../../lib/governance/start-pacto-gov-deploy';
  import type { CombinedGovSponsorDeployComplete } from '../../../lib/governance/start-pacto-gov-and-sponsor-deploy';
  import type { LaunchpadRouteAction } from '../../../lib/governance/launchpad-cta';
  import { openSquadCrewPrivileges } from '../../../lib/navigation/open-squad-governance';
  import ParentDashboardModals from './ParentDashboardModals.svelte';

  interface Props {
    parentId: string;
    announcementsGroupId?: string | null;
    treasurySafeCount?: number;
    hasSponsor?: boolean;
    hasPactoGov?: boolean;
    hasSquadAdmin?: boolean;
    /** Established squad network; deploy modals pin to it, or prompt a pick when null. */
    squadNetwork?: SupportedChainId | null;
    /** Ext sponsor exists but is not hats-wired yet (wire / finish path). */
    sponsorUnwiredExt?: boolean;
    /** Top hat id of the deployed Pacto Gov row ('' before gov deploy). */
    pactoGovTopHatId?: string;
    quartermaster?: string;
    captainMemberOptions?: PactoGovCaptainOption[];
    onConfirmImportSafe?: (params: {
      safeAddress: string;
      chain: string;
      label: string;
      entryId: string;
      txHash?: string;
    }) => Promise<void>;
    onPactoGovDeployComplete?: (params: {
      parentId: string;
      announcementsGroupId: string;
      chain: string;
      topHatId: string;
      providerPayload: string;
      safeAddress: string;
      txHash: string;
      infraRowId?: string;
    }) => Promise<void>;
    onSponsorDeployComplete?: (params: {
      parentId: string;
      announcementsGroupId: string;
      chain: string;
      sponsorAddress: string;
      providerPayload: string;
      infraRowId: string;
    }) => Promise<void>;
    onSquadAdminDeployComplete?: (params: {
      parentId: string;
      announcementsGroupId: string;
      chain: string;
      squadAdminProxy: string;
      providerPayload: string;
      infraRowId: string;
    }) => Promise<void>;
    /** Navigate the dashboard after a deploy completes. */
    onNavigate?: (view: SquadGovernanceChannelMode) => void;
    /** Warm member/EVM caches before a deploy wizard opens. */
    onPrefetchDeployContext?: () => void;
  }

  let {
    parentId,
    announcementsGroupId = null,
    treasurySafeCount = 0,
    hasSponsor = false,
    hasPactoGov = false,
    hasSquadAdmin = false,
    squadNetwork = null,
    sponsorUnwiredExt = false,
    pactoGovTopHatId = '',
    quartermaster = '',
    captainMemberOptions = [],
    onConfirmImportSafe = undefined,
    onPactoGovDeployComplete = undefined,
    onSponsorDeployComplete = undefined,
    onSquadAdminDeployComplete = undefined,
    onNavigate = () => {},
    onPrefetchDeployContext = () => {},
  }: Props = $props();

  let showSetSafeModal = $state(false);
  let showDeploySafeModal = $state(false);
  let showLaunchpad = $state(false);
  let showPactoGovDeploy = $state(false);
  let showGovAndSponsorDeploy = $state(false);
  let showExtSponsorDeploy = $state(false);
  let showSquadAdminDeploy = $state(false);

  let setSafeInput = $state('');
  let setSafeChain = $state<SupportedChainId>(DEFAULT_CHAIN_ID);
  let setSafeLabel = $state('');
  let setSafeError = $state('');
  let setSafeSaving = $state(false);

  /** Hats sponsor deploy or Ext wire when gov exists and sponsor is missing or unwired. */
  const existingTopHatId = $derived(
    hasPactoGov && (!hasSponsor || sponsorUnwiredExt) ? pactoGovTopHatId : '',
  );

  export function openLaunchpad(): void {
    if (!requireBackupVerified()) return;
    showLaunchpad = true;
  }

  export function openSetSafe(): void {
    if (!parentId?.trim()) return;
    showSetSafeModal = true;
    setSafeInput = '';
    setSafeChain = squadNetwork ?? DEFAULT_CHAIN_ID;
    setSafeLabel = '';
    setSafeError = '';
  }

  export function openDeploySafe(): void {
    if (!requireBackupVerified()) return;
    if (parentId?.trim()) {
      showDeploySafeModal = true;
    }
  }

  export function openPactoGovDeploy(): void {
    if (!requireBackupVerified()) return;
    if (hasPactoGov) {
      onNavigate('governance');
      return;
    }
    if (parentId?.trim()) {
      onPrefetchDeployContext();
      showPactoGovDeploy = true;
    }
  }

  export function openGovAndSponsorDeploy(): void {
    if (!requireBackupVerified()) return;
    if (hasSponsor && !sponsorUnwiredExt) {
      showToast(tFn('governance.squadSponsor.alreadyDeployed'));
      return;
    }
    if (hasPactoGov && !pactoGovTopHatId.trim()) {
      showToast(tFn('governance.squadSponsor.missingTopHat'));
      return;
    }
    if (parentId?.trim()) {
      onPrefetchDeployContext();
      showGovAndSponsorDeploy = true;
    }
  }

  export function openExtSponsorDeploy(): void {
    if (!requireBackupVerified()) return;
    if (hasSponsor) {
      showToast(tFn('governance.squadSponsor.alreadyDeployed'));
      return;
    }
    if (parentId?.trim()) {
      showExtSponsorDeploy = true;
    }
  }

  function handleLaunchpadAction(action: LaunchpadRouteAction): void {
    switch (action) {
      case 'gov-and-sponsor':
        openGovAndSponsorDeploy();
        break;
      case 'pacto-gov':
        openPactoGovDeploy();
        break;
      case 'ext-sponsor':
        openExtSponsorDeploy();
        break;
      case 'hats-sponsor':
        openGovAndSponsorDeploy();
        break;
      case 'squad-admin':
        openSquadAdminDeploy();
        break;
    }
  }

  export function openSquadAdminDeploy(): void {
    if (!requireBackupVerified()) return;
    if (hasSquadAdmin) {
      openSquadCrewPrivileges(parentId);
      return;
    }
    if (parentId?.trim()) showSquadAdminDeploy = true;
  }

  function closeSetSafeModal(): void {
    showSetSafeModal = false;
    setSafeInput = '';
    setSafeLabel = '';
    setSafeError = '';
  }

  async function confirmSetSafe(): Promise<void> {
    if (!requireBackupVerified()) return;
    const addr = setSafeInput.trim();
    if (!addr) {
      setSafeError = tFn('governance.importSafe.errorAddress');
      return;
    }
    if (!/^0x[a-fA-F0-9]{40}$/.test(addr)) {
      setSafeError = tFn('governance.importSafe.errorInvalidAddress');
      return;
    }
    if (!onConfirmImportSafe) {
      setSafeError = tFn('governance.importSafe.errorUnavailable');
      return;
    }
    if (treasurySafeCount >= TREASURY_SAFE_UI_CAP) {
      setSafeError = tFn('governance.importSafe.errorSafeCap', { values: { max: TREASURY_SAFE_UI_CAP } });
      return;
    }
    setSafeSaving = true;
    setSafeError = '';
    try {
      const entryId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `te-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await onConfirmImportSafe({
        safeAddress: addr,
        chain: setSafeChain,
        label: setSafeLabel.trim(),
        entryId,
      });
      closeSetSafeModal();
      onNavigate('treasury');
      showToast(tFn('governance.importSafe.toastImported'));
    } catch (e) {
      setSafeError = (e as Error)?.message ?? tFn('governance.importSafe.errorFailed');
    } finally {
      setSafeSaving = false;
    }
  }

  async function handleDeploySafeSuccess(params: {
    safeAddress: string;
    chain: string;
    label: string;
    entryId: string;
    txHash?: string;
  }): Promise<void> {
    if (!onConfirmImportSafe) {
      throw new Error(tFn('governance.importSafe.errorTreasurySave'));
    }
    await onConfirmImportSafe({
      safeAddress: params.safeAddress,
      chain: params.chain,
      label: params.label.trim() || tFn('governance.importSafe.deployedLabel'),
      entryId: params.entryId,
      txHash: params.txHash,
    });
    showToast(tFn('governance.deploySafe.toastDeployed'), undefined, undefined, {
      externalLink: explorerExternalLink(params.chain, params.txHash),
    });
    onNavigate('treasury');
  }

  async function handlePactoGovComplete(out: PactoGovDeployComplete): Promise<void> {
    await onPactoGovDeployComplete?.({
      parentId: parentId.trim(),
      announcementsGroupId: announcementsGroupId?.trim() ?? '',
      chain: out.chain,
      topHatId: out.topHatId,
      providerPayload: out.providerPayload,
      safeAddress: out.safeAddress,
      txHash: out.txHash,
      infraRowId: out.infraRowId,
    });
    showPactoGovDeploy = false;
    onNavigate('governance');
    showToast(tFn('governance.pactoGov.toastDeployed'), undefined, undefined, {
      externalLink: explorerExternalLink(out.chain, out.txHash),
    });
  }

  async function handleGovAndSponsorComplete(
    out: CombinedGovSponsorDeployComplete,
  ): Promise<void> {
    if (out.gov) {
      await onPactoGovDeployComplete?.({
        parentId: parentId.trim(),
        announcementsGroupId: announcementsGroupId?.trim() ?? '',
        chain: out.gov.chain,
        topHatId: out.gov.topHatId,
        providerPayload: out.gov.providerPayload,
        safeAddress: out.gov.safeAddress,
        txHash: out.gov.txHash,
        infraRowId: out.gov.infraRowId,
      });
    }
    if (out.sponsor) {
      await onSponsorDeployComplete?.({
        parentId: parentId.trim(),
        announcementsGroupId: announcementsGroupId?.trim() ?? '',
        chain: out.sponsor.chain,
        sponsorAddress: out.sponsor.sponsorAddress,
        providerPayload: out.sponsor.providerPayload,
        infraRowId: out.sponsor.infraRowId,
      });
    }
    showGovAndSponsorDeploy = false;
    onNavigate('governance');
    const toast = govAndSponsorCompletionToast(out);
    const retry = toast.action
      ? {
          label: toast.actionLabel ?? '',
          action: () => {
            if (toast.action === 'open-launchpad') openLaunchpad();
            else if (toast.action === 'open-settings') openSettingsSponsoredGas();
            else onNavigate('governance');
          },
        }
      : undefined;
    const verifyHash = out.gov?.txHash || out.sponsor?.txHash;
    const verifyChain = out.gov?.chain || out.sponsor?.chain;
    showToast(toast.message, undefined, retry, {
      error: toast.error || undefined,
      externalLink: verifyChain ? explorerExternalLink(verifyChain, verifyHash) : undefined,
    });
  }

  async function handleExtSponsorComplete(out: {
    txHash: string;
    chain: string;
    sponsorAddress: string;
    providerPayload: string;
    infraRowId: string;
  }): Promise<void> {
    await onSponsorDeployComplete?.({
      parentId: parentId.trim(),
      announcementsGroupId: announcementsGroupId?.trim() ?? '',
      chain: out.chain,
      sponsorAddress: out.sponsorAddress,
      providerPayload: out.providerPayload,
      infraRowId: out.infraRowId,
    });
    showExtSponsorDeploy = false;
    onNavigate('treasury');
    showToast(tFn('governance.squadSponsor.toastDeployed'), undefined, undefined, {
      externalLink: explorerExternalLink(out.chain, out.txHash),
    });
  }

  async function handleSquadAdminComplete(out: {
    txHash: string;
    chain: string;
    squadAdminProxy: string;
    providerPayload: string;
    infraRowId: string;
  }): Promise<void> {
    await onSquadAdminDeployComplete?.({
      parentId: parentId.trim(),
      announcementsGroupId: announcementsGroupId?.trim() ?? '',
      chain: out.chain,
      squadAdminProxy: out.squadAdminProxy,
      providerPayload: out.providerPayload,
      infraRowId: out.infraRowId,
    });
    showToast(tFn('governance.squadAdmin.toastDeployed'), undefined, undefined, {
      externalLink: explorerExternalLink(out.chain, out.txHash),
    });
    openSquadCrewPrivileges(parentId);
  }
</script>

<ParentDashboardModals
  {parentId}
  {announcementsGroupId}
  {treasurySafeCount}
  {squadNetwork}
  onLaunchpadAction={handleLaunchpadAction}
  {captainMemberOptions}
  {existingTopHatId}
  {quartermaster}
  bind:showDeploySafeModal
  bind:showLaunchpad
  bind:showPactoGovDeploy
  bind:showGovAndSponsorDeploy
  bind:showExtSponsorDeploy
  bind:showSquadAdminDeploy
  bind:showSetSafeModal
  bind:setSafeInput
  bind:setSafeChain
  bind:setSafeLabel
  bind:setSafeError
  bind:setSafeSaving
  onCloseDeploySafe={() => (showDeploySafeModal = false)}
  onCloseLaunchpad={() => (showLaunchpad = false)}
  onClosePactoGovDeploy={() => (showPactoGovDeploy = false)}
  onCloseGovAndSponsorDeploy={() => (showGovAndSponsorDeploy = false)}
  onCloseExtSponsorDeploy={() => (showExtSponsorDeploy = false)}
  onCloseSquadAdminDeploy={() => (showSquadAdminDeploy = false)}
  onCloseSetSafe={closeSetSafeModal}
  onConfirmSetSafe={confirmSetSafe}
  onDeploySafeSuccess={handleDeploySafeSuccess}
  onPactoGovComplete={handlePactoGovComplete}
  onGovAndSponsorComplete={handleGovAndSponsorComplete}
  onExtSponsorComplete={handleExtSponsorComplete}
  onSquadAdminComplete={handleSquadAdminComplete}
/>
