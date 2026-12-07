<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  import { onDestroy } from 'svelte';
  import Modal from '../../ui/Modal.svelte';
  import { resolveSquadRosterEvmAddress } from '../../../lib/squad/squad-roster-binding';
  import { getActiveSquadEvmSignerAddress } from '../../../lib/wallet/evm-accounts';
  import {
    emptyBalance,
    fetchEvmBalance,
    loadingBalance,
    signersAreSameAddress,
    type SignerBalance,
  } from '../../../lib/wallet/signer-balance';
  import {
    startWarGameDeploy,
    type WarGameDeployComplete,
  } from '../../../lib/governance/start-war-game-deploy';
  import type { SquadSponsorDeploySignerWallet } from '../../../lib/governance/api';
  import {
    WAR_GAME_SQUAD_PARAMS,
    squadParamsIfCustomized,
    validateSquadParams,
  } from '../../../lib/governance/squad-params';
  import SquadParamsCustomizeFields from './SquadParamsCustomizeFields.svelte';
  import SquadRosterEvmGatePanel from './SquadRosterEvmGatePanel.svelte';
  import SponsorInitialDepositField from './SponsorInitialDepositField.svelte';
  import UsernameNftSponsorNote from './UsernameNftSponsorNote.svelte';
  import { listSquadMemberEvmInvokeArgs } from '../../../lib/squad/squad-member-evm-share';
  import { WAR_GAME_PUBLIC_RULES_URL } from '../../../lib/governance/war-game-links';
  import { openExternalUrl } from '../../../lib/utils/open-external';
  import { getAddress, isAddress } from 'viem';
  import { parseOptionalDepositWei } from '../../../lib/governance/sponsor-deposit';
  import type { SupportedChainId } from '../../../lib/wallet/chains';
  import { getWalletNetworkDisplayName } from '../../../lib/wallet/assets';
  import { DEFAULT_SQUAD_PRACTICE_NETWORK } from '../../../lib/squad/squad-network';
  import { shortEvmAddress as shortAddress } from '../../../lib/governance/hats-tree-annotations';
  import {
    fetchGlobalSponsorFactorySolvency,
    fetchUsernameNftDeployEligibility,
    globalSponsorUnderfundedBlocksDeploy,
    usernameNftSolvencyMember,
    usernameNftSponsorNoteKind,
    type GlobalSponsorFactorySolvency,
    type UsernameNftEligibility,
  } from '../../../lib/governance/username-nft-eligibility';

  let {
    parentId,
    announcementsGroupId = null,
    practiceNetwork = undefined,
    redeploy = false,
    memberOptions = [],
    onClose,
    onComplete,
  }: {
    parentId: string;
    announcementsGroupId?: string | null;
    practiceNetwork?: SupportedChainId;
    redeploy?: boolean;
    memberOptions?: { address: string; label?: string }[];
    onClose: () => void;
    onComplete: (out: WarGameDeployComplete) => void | Promise<void>;
  } = $props();

  const titleId = 'deploy-war-game-title';
  const descId = 'deploy-war-game-desc';
  const tFn = get(t);

  let myRosterEvm = $state('');
  let defaultSignerAddress = $state<string | null>(null);
  let resolvingDeployer = $state(true);
  let deploying = $state(false);
  let deployError = $state('');
  let customizeParams = $state(false);
  let crewChangeDelaySecs = $state(WAR_GAME_SQUAD_PARAMS.crewChangeDelaySecs);
  let proposalExpirySecs = $state(WAR_GAME_SQUAD_PARAMS.proposalExpirySecs);
  let crewVoteMode = $state(WAR_GAME_SQUAD_PARAMS.crewVoteMode);
  let quorumBps = $state(WAR_GAME_SQUAD_PARAMS.quorumBps);
  let includeDeposit = $state(false);
  let depositEth = $state('0.01');
  let signerWallet: SquadSponsorDeploySignerWallet = $state('default');
  let nftEligibility: UsernameNftEligibility = $state({
    squadSignerEligible: false,
    captainEligible: false,
  });
  let globalSponsorSolvency: GlobalSponsorFactorySolvency | null = $state(null);
  let payingBalance: SignerBalance = $state(emptyBalance());
  let payingBalanceSeq = 0;
  let eligibilitySeq = 0;
  let solvencySeq = 0;

  const customizeInvalid = $derived(
    customizeParams &&
      !!validateSquadParams({
        crewChangeDelaySecs,
        proposalExpirySecs,
        crewVoteMode,
        quorumBps,
      }),
  );

  const depositWei = $derived(
    parseOptionalDepositWei(includeDeposit ? depositEth.trim() : '0')?.toString() ?? null,
  );
  const depositInvalid = $derived(includeDeposit && depositWei === null);

  const rosterLookupId = $derived(
    listSquadMemberEvmInvokeArgs(parentId.trim(), announcementsGroupId).parentId ||
      parentId.trim(),
  );
  const needsSquadEvmGate = $derived(!resolvingDeployer && !myRosterEvm);
  const signersAreSame = $derived(signersAreSameAddress(defaultSignerAddress, myRosterEvm));
  const payFromEffective = $derived<SquadSponsorDeploySignerWallet>(
    signersAreSame ? 'squad' : signerWallet,
  );
  const deployNetwork = $derived(practiceNetwork ?? DEFAULT_SQUAD_PRACTICE_NETWORK);

  async function refreshRosterEvm() {
    resolvingDeployer = true;
    myRosterEvm = '';
    defaultSignerAddress = null;
    try {
      const [raw, defaultAddr] = await Promise.all([
        resolveSquadRosterEvmAddress(rosterLookupId).catch(() => ''),
        getActiveSquadEvmSignerAddress().catch(() => null),
      ]);
      if (raw?.trim() && isAddress(raw.trim() as `0x${string}`)) {
        myRosterEvm = getAddress(raw.trim() as `0x${string}`);
      }
      defaultSignerAddress = defaultAddr?.trim() || null;
    } finally {
      resolvingDeployer = false;
    }
  }

  async function refreshNftEligibility() {
    const seq = ++eligibilitySeq;
    if (!myRosterEvm) {
      if (seq !== eligibilitySeq) return;
      nftEligibility = { squadSignerEligible: false, captainEligible: false };
      solvencySeq += 1;
      globalSponsorSolvency = null;
      return;
    }
    const next = await fetchUsernameNftDeployEligibility({
      network: deployNetwork,
      parentId: parentId.trim(),
      squadSignerAddress: myRosterEvm,
      captainAddress: myRosterEvm,
    });
    if (seq !== eligibilitySeq) return;
    nftEligibility = next;
  }

  async function refreshGlobalSponsorSolvency() {
    const seq = ++solvencySeq;
    const member = usernameNftSolvencyMember({
      payFrom: payFromEffective,
      eligibility: nftEligibility,
      squadSignerAddress: myRosterEvm || null,
      captainAddress: myRosterEvm || null,
    });
    if (!member) {
      if (seq !== solvencySeq) return;
      globalSponsorSolvency = null;
      return;
    }
    const next = await fetchGlobalSponsorFactorySolvency({
      network: deployNetwork,
      parentId: parentId.trim(),
      member,
    });
    if (seq !== solvencySeq) return;
    globalSponsorSolvency = next;
  }

  $effect(() => {
    void rosterLookupId;
    void refreshRosterEvm();
  });

  $effect(() => {
    void myRosterEvm;
    void deployNetwork;
    void refreshNftEligibility();
  });

  $effect(() => {
    void deployNetwork;
    void payFromEffective;
    void nftEligibility;
    void myRosterEvm;
    void refreshGlobalSponsorSolvency();
  });

  async function refreshPayingBalance() {
    const seq = ++payingBalanceSeq;
    payingBalance = loadingBalance();
    const addr =
      payFromEffective === 'default' ? defaultSignerAddress : myRosterEvm || null;
    const next = await fetchEvmBalance(deployNetwork, addr);
    if (seq !== payingBalanceSeq) return;
    payingBalance = next;
  }

  $effect(() => {
    void deployNetwork;
    void payFromEffective;
    void defaultSignerAddress;
    void myRosterEvm;
    void refreshPayingBalance();
  });

  const nftSponsorNoteKind = $derived(
    usernameNftSponsorNoteKind({
      payFrom: payFromEffective,
      eligibility: nftEligibility,
      solvency: globalSponsorSolvency,
    }),
  );
  const payingBalanceWei = $derived(
    payingBalance.loading || payingBalance.error
      ? null
      : BigInt(payingBalance.balanceRaw || '0'),
  );
  const blockForGlobalSponsorFunds = $derived(
    globalSponsorUnderfundedBlocksDeploy({
      noteKind: nftSponsorNoteKind,
      payingBalanceWei,
      balanceLoading: payingBalance.loading,
    }),
  );

  function executeDeploy() {
    if (deploying) return;
    deployError = '';
    if (resolvingDeployer) {
      deployError = tFn('governance.deployWarGame.error.loadingEvm');
      return;
    }
    if (!myRosterEvm) {
      deployError = tFn('governance.deployWarGame.error.noBoundEvm');
      return;
    }
    if (depositInvalid) {
      deployError = tFn('governance.deployWarGame.error.invalidDeposit');
      return;
    }
    const squadParams = squadParamsIfCustomized(customizeParams, {
      crewChangeDelaySecs,
      proposalExpirySecs,
      crewVoteMode,
      quorumBps,
    });
    if (squadParams && validateSquadParams(squadParams)) {
      deployError = tFn('governance.squadParams.error.invalid');
      return;
    }
    deploying = true;
    const started = startWarGameDeploy({
      parentId: parentId.trim(),
      announcementsGroupId,
      network: deployNetwork,
      captain: myRosterEvm,
      initialDepositWei: depositWei ?? '0',
      signerWallet: payFromEffective,
      squadParams,
      memberOptions,
      onReject: (message) => {
        deploying = false;
        deployError = message;
      },
      onError: (message) => {
        deploying = false;
        deployError = message;
      },
      onComplete: async (out) => {
        await onComplete(out);
        onClose();
      },
    });
    if (!started) deploying = false;
  }

  onDestroy(() => {
    eligibilitySeq += 1;
    solvencySeq += 1;
    payingBalanceSeq += 1;
  });
</script>

<Modal {titleId} descriptionId={descId} {onClose} dismissible={!deploying} contentClass="deploy-war-game-panel">
  <h2 id={titleId}>
    {redeploy ? $t('governance.deployWarGame.redeployTitle') : $t('governance.deployWarGame.title')}
  </h2>
  <p id={descId} class="war-game-deploy-desc">
    {$t('governance.deployWarGame.description')}
    <button
      type="button"
      class="war-game-rules-link"
      onclick={() => void openExternalUrl(WAR_GAME_PUBLIC_RULES_URL)}
    >
      {$t('governance.deployWarGame.rulesLink')}
    </button>
  </p>

  <div class="war-game-deploy-field">
    <span class="war-game-deploy-label">{$t('governance.deployWarGame.networkLabel')}</span>
    <p class="war-game-deploy-pinned">
      {getWalletNetworkDisplayName(deployNetwork)}
      <span class="war-game-deploy-pinned-note">{$t('governance.field.squadNetworkSuffix')}</span>
    </p>
  </div>

  {#if needsSquadEvmGate}
    <SquadRosterEvmGatePanel rosterLookupId={rosterLookupId} onBound={refreshRosterEvm} />
  {:else}
  <div class="war-game-deploy-field">
    <span class="war-game-deploy-label">{$t('governance.deployWarGame.captainLabel')}</span>
    <p class="war-game-deploy-pinned">
      <code>{shortAddress(myRosterEvm)}</code>
      <span class="war-game-deploy-pinned-note">{$t('governance.deployWarGame.captainYou')}</span>
    </p>
  </div>

  {#if !resolvingDeployer}
    {#if signersAreSame}
      <div class="war-game-deploy-field" aria-live="polite">
        <span class="war-game-deploy-label">{$t('governance.deployWarGame.payFrom')}</span>
        <p class="war-game-deploy-pinned">
          <code>{shortAddress(myRosterEvm)}</code>
          <span class="war-game-deploy-pinned-note">{$t('governance.deployWarGame.signerSameAsDefault')}</span>
        </p>
      </div>
    {:else}
      <fieldset class="war-game-deploy-field" disabled={deploying}>
        <legend class="war-game-deploy-label">{$t('governance.deployWarGame.payFrom')}</legend>
        <label class="signer-option">
          <input type="radio" name="war-game-signer" value="default" bind:group={signerWallet} />
          <span>{$t('governance.deployGovAndSponsor.signer.default.title')}</span>
        </label>
        <label class="signer-option">
          <input type="radio" name="war-game-signer" value="squad" bind:group={signerWallet} />
          <span>{$t('governance.deployGovAndSponsor.signer.squad.title')}</span>
        </label>
      </fieldset>
    {/if}
    <UsernameNftSponsorNote
      payFrom={payFromEffective}
      eligibility={nftEligibility}
      solvency={globalSponsorSolvency}
    />
  {/if}

  <div class="war-game-deploy-field">
    <SponsorInitialDepositField
      bind:includeDeposit
      bind:depositEth
      disabled={deploying}
      inputId="war-game-deposit"
      checkboxKey="governance.deployWarGame.depositOptional"
      hintKey="governance.deployWarGame.depositHint"
      hintOptionalKey="governance.deployWarGame.depositHintOptional"
    />
  </div>

  <SquadParamsCustomizeFields
    bind:customizing={customizeParams}
    bind:crewChangeDelaySecs
    bind:proposalExpirySecs
    bind:crewVoteMode
    bind:quorumBps
    disabled={deploying}
    customizeHintKey="governance.deployWarGame.customizeHint"
  />

  {#if redeploy}
    <p class="war-game-deploy-hint muted">{$t('governance.deployWarGame.redeployHint')}</p>
  {/if}
  {/if}

  {#if deployError}
    <p class="input-error" role="alert">{deployError}</p>
  {/if}

  <div class="modal-actions">
    <button type="button" class="btn-secondary" onclick={onClose} disabled={deploying}>{$t('governance.common.cancel')}</button>
    <button
      type="button"
      class="btn-primary btn-primary-action"
      disabled={
        deploying ||
        resolvingDeployer ||
        !myRosterEvm ||
        depositInvalid ||
        customizeInvalid ||
        blockForGlobalSponsorFunds
      }
      onclick={executeDeploy}
    >
      {deploying
        ? $t('governance.common.deploying')
        : needsSquadEvmGate
          ? $t('governance.deployGate.assignButton')
          : $t('governance.common.execute')}
    </button>
  </div>
</Modal>

<style>
  .war-game-deploy-desc {
    margin: 0 0 16px;
    font-size: 0.9375rem;
    line-height: 1.5;
  }
  .war-game-deploy-field {
    margin: 0 0 14px;
    border: none;
    padding: 0;
  }
  .war-game-deploy-label {
    display: block;
    margin: 0 0 6px;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-muted);
  }
  .war-game-deploy-pinned {
    margin: 0;
    font-size: 0.875rem;
  }
  .war-game-deploy-pinned-note {
    color: var(--text-muted);
  }
  .war-game-deploy-hint {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    line-height: 1.4;
  }
  .war-game-rules-link {
    display: inline;
    margin-left: 4px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font: inherit;
    font-size: inherit;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 2px;
  }
  .signer-option {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 4px 0;
    font-size: 0.875rem;
  }
  .btn-primary-action:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
</style>
