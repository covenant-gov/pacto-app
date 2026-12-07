<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  import { onDestroy } from 'svelte';
  import Modal from '../../ui/Modal.svelte';
  import type { SupportedChainId } from '../../../lib/wallet/chains';
  import { deploySquadSponsorForParent, type SquadSponsorDeploySignerWallet } from '../../../lib/governance/api';
  import { getEvmAddress } from '../../../lib/api/auth';
  import { getActiveSquadEvmSignerAddress } from '../../../lib/wallet/evm-accounts';
  import { formatAssetAmount } from '../../../lib/evm/format-token-amount';
  import {
    amountExceedsBalance,
    canonicalAddress,
    emptyBalance,
    fetchEvmBalance,
    loadingBalance,
    reconcileSignerWallet,
    shortAddress,
    shouldPreferFundedDefault,
    type SignerBalance,
  } from '../../../lib/wallet/signer-balance';
  import { runOnChainInBackground } from '../../../lib/evm/on-chain-background';
  import { resolveSquadRosterEvmAddress } from '../../../lib/squad/squad-roster-binding';
  import SquadDeployNetworkField from './SquadDeployNetworkField.svelte';
  import SquadRosterEvmGatePanel from './SquadRosterEvmGatePanel.svelte';
  import SponsorInitialDepositField from './SponsorInitialDepositField.svelte';
  import UsernameNftSponsorNote from './UsernameNftSponsorNote.svelte';
  import { listSquadMemberEvmInvokeArgs } from '../../../lib/squad/squad-member-evm-share';
  import { parseOptionalDepositWei } from '../../../lib/governance/sponsor-deposit';
  import {
    fetchGlobalSponsorFactorySolvency,
    fetchUsernameNftDeployEligibility,
    globalSponsorPayingBalance,
    globalSponsorUnderfundedBlocksDeploy,
    usernameNftSolvencyMember,
    usernameNftSponsorNoteKind,
    type GlobalSponsorFactorySolvency,
    type UsernameNftEligibility,
  } from '../../../lib/governance/username-nft-eligibility';

  let {
    parentId,
    announcementsGroupId = null,
    squadNetwork = null,
    onClose,
    onComplete,
  }: {
    parentId: string;
    announcementsGroupId?: string | null;
    /** Established squad network; when set the picker is pinned to it. */
    squadNetwork?: SupportedChainId | null;
    onClose: () => void;
    onComplete: (result: {
      txHash: string;
      chain: string;
      sponsorAddress: string;
      providerPayload: string;
      infraRowId: string;
    }) => Promise<void>;
  } = $props();

  const titleId = 'deploy-sponsor-ext-title';
  const descId = 'deploy-sponsor-ext-desc';

  const tFn = get(t);

  /** Seeds the picker once; user can still change it before squadNetwork pins. */
  // svelte-ignore state_referenced_locally
  let deployNetwork: SupportedChainId | '' = $state(squadNetwork ?? '');
  let includeDeposit = $state(false);
  let initialDepositEth = $state('0.01');
  let deployError = $state('');
  let deploying = $state(false);
  let closed = false;

  let signerWallet = $state<SquadSponsorDeploySignerWallet>('default');
  let defaultSignerAddress: string | null = $state(null);
  let squadSignerAddress: string | null = $state(null);
  let addressesLoading = $state(true);
  let refreshSeq = 0;
  let eligibilitySeq = 0;
  let solvencySeq = 0;
  let preferredPayerOnce = false;
  let defaultBalance: SignerBalance = $state(emptyBalance());
  let squadBalance: SignerBalance = $state(emptyBalance());
  let nftEligibility: UsernameNftEligibility = $state({
    squadSignerEligible: false,
    captainEligible: false,
  });
  let globalSponsorSolvency: GlobalSponsorFactorySolvency | null = $state(null);

  const depositTrimmed = $derived(includeDeposit ? initialDepositEth.trim() : '');
  const depositWei = $derived(parseOptionalDepositWei(depositTrimmed));

  async function refreshAll() {
    const seq = ++refreshSeq;
    addressesLoading = true;
    defaultBalance = loadingBalance();
    squadBalance = loadingBalance();
    const rosterLookupId =
      listSquadMemberEvmInvokeArgs(parentId.trim(), announcementsGroupId).parentId ||
      parentId.trim();
    try {
      const [defaultAddr, squadAddr, profileAddr] = await Promise.all([
        getActiveSquadEvmSignerAddress(),
        resolveSquadRosterEvmAddress(rosterLookupId),
        getEvmAddress(),
      ]);
      if (closed || seq !== refreshSeq) return;
      defaultSignerAddress = defaultAddr?.trim() || profileAddr?.trim() || null;
      squadSignerAddress = squadAddr?.trim() || null;
      signerWallet = reconcileSignerWallet(signerWallet, defaultSignerAddress, squadSignerAddress);

      const [defaultBal, squadBal] = await Promise.all([
        fetchEvmBalance(deployNetwork, defaultSignerAddress),
        fetchEvmBalance(deployNetwork, squadSignerAddress),
      ]);
      if (closed || seq !== refreshSeq) return;
      defaultBalance = defaultBal;
      squadBalance = squadBal;
      if (
        !preferredPayerOnce &&
        shouldPreferFundedDefault({
          defaultSignerAddress,
          squadSignerAddress,
          defaultBalanceRaw: defaultBalance.balanceRaw,
          squadBalanceRaw: squadBalance.balanceRaw,
        })
      ) {
        signerWallet = 'default';
        preferredPayerOnce = true;
      }
    } catch {
      if (!closed && seq === refreshSeq) {
        defaultSignerAddress = null;
        squadSignerAddress = null;
        defaultBalance = emptyBalance();
        squadBalance = emptyBalance();
      }
    } finally {
      if (!closed && seq === refreshSeq) addressesLoading = false;
    }
  }

  onDestroy(() => {
    closed = true;
    refreshSeq += 1;
    eligibilitySeq += 1;
    solvencySeq += 1;
  });

  $effect(() => {
    void parentId;
    void announcementsGroupId;
    void deployNetwork;
    void refreshAll();
  });

  const rosterLookupId = $derived(
    listSquadMemberEvmInvokeArgs(parentId.trim(), announcementsGroupId).parentId ||
      parentId.trim(),
  );

  const defaultCanonical = $derived(canonicalAddress(defaultSignerAddress));
  const squadCanonical = $derived(canonicalAddress(squadSignerAddress));
  const needsSquadEvmGate = $derived(!addressesLoading && !squadCanonical);
  const signersAreSame = $derived(
    defaultCanonical != null && squadCanonical != null && defaultCanonical === squadCanonical,
  );
  const payFromEffective = $derived(
    (signersAreSame ? 'squad' : signerWallet) as SquadSponsorDeploySignerWallet,
  );
  const selectedBalance = $derived(
    signersAreSame ? squadBalance : payFromEffective === 'default' ? defaultBalance : squadBalance,
  );

  const depositInvalidFormat = $derived(includeDeposit && depositTrimmed.length > 0 && depositWei === null);

  const depositExceedsBalance = $derived(
    depositWei !== null &&
      depositWei > 0n &&
      !selectedBalance.loading &&
      !selectedBalance.error &&
      amountExceedsBalance(depositTrimmed, selectedBalance.balanceRaw),
  );

  const ownerUnavailable = $derived(!squadCanonical);
  const payerUnavailable = $derived(
    signersAreSame ? !squadCanonical : payFromEffective === 'default' ? !defaultCanonical : !squadCanonical,
  );

  const nftSponsorNoteKind = $derived(
    usernameNftSponsorNoteKind({
      payFrom: payFromEffective,
      eligibility: nftEligibility,
      solvency: globalSponsorSolvency,
    }),
  );
  const defaultBalanceWei = $derived(
    defaultBalance.loading || defaultBalance.error
      ? null
      : BigInt(defaultBalance.balanceRaw || '0'),
  );
  const squadBalanceWei = $derived(
    squadBalance.loading || squadBalance.error
      ? null
      : BigInt(squadBalance.balanceRaw || '0'),
  );
  const sponsorPaying = $derived(
    globalSponsorPayingBalance({
      payFrom: payFromEffective,
      defaultBalanceWei,
      squadBalanceWei,
      defaultLoading: defaultBalance.loading,
      squadLoading: squadBalance.loading,
    }),
  );
  const blockForGlobalSponsorFunds = $derived(
    globalSponsorUnderfundedBlocksDeploy({
      noteKind: nftSponsorNoteKind,
      payingBalanceWei: sponsorPaying.payingBalanceWei,
      balanceLoading: sponsorPaying.balanceLoading,
    }),
  );

  const canDeploy = $derived(
    deployNetwork !== '' &&
      !addressesLoading &&
      !ownerUnavailable &&
      !payerUnavailable &&
      !deploying &&
      depositWei !== null &&
      !depositInvalidFormat &&
      !depositExceedsBalance &&
      !selectedBalance.loading &&
      !blockForGlobalSponsorFunds,
  );

  async function refreshNftEligibility() {
    const seq = ++eligibilitySeq;
    if (!deployNetwork || !squadCanonical) {
      if (closed || seq !== eligibilitySeq) return;
      nftEligibility = { squadSignerEligible: false, captainEligible: false };
      solvencySeq += 1;
      globalSponsorSolvency = null;
      return;
    }
    const next = await fetchUsernameNftDeployEligibility({
      network: deployNetwork,
      parentId: parentId.trim(),
      squadSignerAddress: squadCanonical,
      captainAddress: squadCanonical,
    });
    if (closed || seq !== eligibilitySeq) return;
    nftEligibility = next;
  }

  async function refreshGlobalSponsorSolvency() {
    const seq = ++solvencySeq;
    const member = usernameNftSolvencyMember({
      payFrom: payFromEffective,
      eligibility: nftEligibility,
      squadSignerAddress: squadCanonical,
      captainAddress: squadCanonical,
    });
    if (!deployNetwork || !member) {
      if (closed || seq !== solvencySeq) return;
      globalSponsorSolvency = null;
      return;
    }
    const next = await fetchGlobalSponsorFactorySolvency({
      network: deployNetwork,
      parentId: parentId.trim(),
      member,
    });
    if (closed || seq !== solvencySeq) return;
    globalSponsorSolvency = next;
  }

  $effect(() => {
    void deployNetwork;
    void squadCanonical;
    void refreshNftEligibility();
  });

  $effect(() => {
    void deployNetwork;
    void payFromEffective;
    void nftEligibility;
    void squadCanonical;
    void refreshGlobalSponsorSolvency();
  });

  function confirmDeploy() {
    if (deploying) return;
    deployError = '';
    if (!deployNetwork) {
      deployError = tFn('governance.deploySquadSponsorExt.error.noNetwork');
      return;
    }
    if (ownerUnavailable) {
      deployError =
        tFn('governance.deploySquadSponsorExt.error.noOwnerEvm');
      return;
    }
    if (payerUnavailable) {
      deployError = tFn('governance.deploySquadSponsorExt.error.payerUnavailable');
      return;
    }
    const initialDepositWei = depositWei === null ? null : depositWei.toString();
    if (initialDepositWei === null) {
      deployError = tFn('governance.deploySquadSponsorExt.deposit.error.invalid');
      return;
    }
    if (depositExceedsBalance) {
      deployError = tFn('governance.deploySquadSponsorExt.deposit.error.exceedsBalance', { values: { balance: formatAssetAmount(selectedBalance.balanceRaw, { symbol: selectedBalance.symbol }) ?? '—', symbol: selectedBalance.symbol, network: deployNetwork } });
      return;
    }
    deploying = true;
    const jobParams = {
      network: deployNetwork,
      parentId: parentId.trim(),
      initialDepositWei,
      signerWallet: payFromEffective,
    };
    runOnChainInBackground({
      startedToast: tFn('governance.deploySquadSponsorExt.toast.submitted'),
      subject: tFn('governance.deploySquadSponsorExt.subject'),
      parentId: parentId.trim(),
      chainId: deployNetwork,
      job: () => deploySquadSponsorForParent(jobParams),
      onSuccess: async (result) => {
        await onComplete({
          txHash: result.txHash,
          chain: result.chain,
          sponsorAddress: result.sponsorAddress,
          providerPayload: result.providerPayload,
          infraRowId: result.infraRowId,
        });
        onClose();
      },
      onError: (message) => {
        deploying = false;
        deployError = message;
      },
    });
  }
</script>

<Modal {titleId} descriptionId={descId} {onClose} dismissible={!deploying} contentClass="deploy-sponsor-modal-panel">
  <h2 id={titleId}>{$t('governance.deploySquadSponsorExt.title')}</h2>
  <p id={descId} class="sponsor-deploy-desc">
    {$t('governance.deploySquadSponsorExt.description')}
  </p>

  {#if needsSquadEvmGate}
    <SquadRosterEvmGatePanel rosterLookupId={rosterLookupId} onBound={refreshAll} />
  {:else}
  <div class="sponsor-deploy-field">
    <SquadDeployNetworkField
      id="sponsor-ext-deploy-network"
      {squadNetwork}
      bind:value={deployNetwork}
      labelClass="sponsor-deploy-label"
      selectClass="sponsor-deploy-input sponsor-deploy-select"
    />
  </div>

  <div class="sponsor-owner-block" aria-live="polite">
    <span class="sponsor-deploy-label">{$t('governance.deploySquadSponsorExt.ownerLabel')}</span>
    <p class="sponsor-signer-single-addr">
      <code>{shortAddress(squadCanonical)}</code>
      <span class="sponsor-signer-single-sub">{$t('governance.deploySquadSponsorExt.ownerSub')}</span>
    </p>
  </div>

  {#if signersAreSame}
    <div class="sponsor-signer-single" aria-live="polite">
      <span class="sponsor-deploy-label">{$t('governance.deploySquadSponsorExt.labels.payFrom')}</span>
      <p class="sponsor-signer-single-addr">
        <code>{shortAddress(squadCanonical)}</code>
        <span class="sponsor-signer-single-sub">{$t('governance.deploySquadSponsorExt.signer.singleSub')}</span>
      </p>
      <p class="sponsor-signer-balance">
        {#if addressesLoading || squadBalance.loading}
          {$t('governance.common.balanceLoading')}
        {:else if squadBalance.error}
          {$t('governance.common.balanceUnavailable')}
        {:else if squadCanonical}
          {$t('governance.common.balance', { values: { balance: formatAssetAmount(squadBalance.balanceRaw, { symbol: squadBalance.symbol }) ?? '—', symbol: squadBalance.symbol } })}
        {:else}
          {$t('governance.deploySquadSponsorExt.notAssignedBindFirst')}
        {/if}
      </p>
    </div>
  {:else}
    <fieldset class="sponsor-payer-fieldset" disabled={addressesLoading || deploying}>
      <legend class="sponsor-deploy-label">{$t('governance.deploySquadSponsorExt.labels.payFrom')}</legend>
      <label class="sponsor-payer-option">
        <input type="radio" bind:group={signerWallet} value="default" />
        <span>
          {$t('governance.deploySquadSponsorExt.signer.default')}
          <code class="sponsor-payer-code">{shortAddress(defaultCanonical)}</code>
          <span class="sponsor-signer-balance">
            {#if addressesLoading || defaultBalance.loading}
              {$t('governance.common.balanceLoading')}
            {:else if defaultBalance.error}
              {$t('governance.common.balanceUnavailable')}
            {:else if defaultCanonical}
              {$t('governance.common.balance', { values: { balance: formatAssetAmount(defaultBalance.balanceRaw, { symbol: defaultBalance.symbol }) ?? '—', symbol: defaultBalance.symbol } })}
            {:else}
              {$t('governance.common.notSet')}
            {/if}
          </span>
        </span>
      </label>
      <label class="sponsor-payer-option">
        <input type="radio" bind:group={signerWallet} value="squad" />
        <span>
          {$t('governance.deploySquadSponsorExt.signer.squad')}
          <code class="sponsor-payer-code">{shortAddress(squadCanonical)}</code>
          <span class="sponsor-signer-balance">
            {#if addressesLoading || squadBalance.loading}
              {$t('governance.common.balanceLoading')}
            {:else if squadBalance.error}
              {$t('governance.common.balanceUnavailable')}
            {:else if squadCanonical}
              {$t('governance.common.balance', { values: { balance: formatAssetAmount(squadBalance.balanceRaw, { symbol: squadBalance.symbol }) ?? '—', symbol: squadBalance.symbol } })}
            {:else}
              {$t('governance.common.notAssigned')}
            {/if}
          </span>
        </span>
      </label>
    </fieldset>
    <UsernameNftSponsorNote
      payFrom={payFromEffective}
      eligibility={nftEligibility}
      solvency={globalSponsorSolvency}
    />
  {/if}

  <div class="sponsor-deploy-field">
    <SponsorInitialDepositField
      bind:includeDeposit
      bind:depositEth={initialDepositEth}
      disabled={ownerUnavailable || payerUnavailable || deploying}
      inputId="sponsor-ext-initial-deposit"
      depositExceedsBalance={depositExceedsBalance}
      checkboxKey="governance.deploySquadSponsorExt.deposit.checkbox"
      labelKey="governance.deploySquadSponsorExt.deposit.label"
      placeholderKey="governance.deploySquadSponsorExt.deposit.placeholder"
      hintKey="governance.deploySquadSponsorExt.deposit.hint"
      hintOptionalKey="governance.deploySquadSponsorExt.deposit.hintOptional"
      errorInvalidKey="governance.deploySquadSponsorExt.deposit.error.invalid"
      errorExceedsKey="governance.deploySquadSponsorExt.deposit.error.exceedsBalance"
      exceedsBalanceValues={{
        balance: formatAssetAmount(selectedBalance.balanceRaw, { symbol: selectedBalance.symbol }) ?? '—',
        symbol: selectedBalance.symbol,
        network: deployNetwork,
      }}
    />
  </div>
  {/if}

  {#if deployError}
    <p class="input-error" role="alert">{deployError}</p>
  {/if}

  <div class="modal-actions">
    <button type="button" class="btn-secondary" onclick={onClose} disabled={deploying}>{$t('governance.common.cancel')}</button>
    <button type="button" class="btn-primary btn-primary-action" onclick={confirmDeploy} disabled={!canDeploy}>
      {deploying
        ? $t('governance.common.deploying')
        : needsSquadEvmGate
          ? $t('governance.deployGate.assignButton')
          : $t('governance.common.deployOnChain')}
    </button>
  </div>
</Modal>

<style>
  .sponsor-deploy-desc {
    margin: 0 0 16px;
    font-size: 0.9375rem;
    line-height: 1.5;
    color: var(--text-secondary);
    max-width: 52ch;
  }

  .sponsor-deploy-field {
    margin-bottom: 14px;
  }

  .sponsor-owner-block,
  .sponsor-signer-single {
    margin: 0 0 14px;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
  }

  .sponsor-payer-fieldset {
    margin: 0 0 14px;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
  }

  .sponsor-payer-option {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    margin-top: 8px;
    font-size: 0.9375rem;
    cursor: pointer;
  }

  .sponsor-payer-code {
    display: inline-block;
    margin-left: 6px;
    font-size: 0.8125rem;
  }

  .sponsor-signer-single-addr {
    margin: 4px 0 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    font-size: 0.9375rem;
  }

  .sponsor-signer-single-sub {
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .sponsor-deploy-label {
    display: block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: var(--text-muted);
    margin-bottom: 6px;
  }

  .sponsor-signer-balance {
    display: block;
    font-size: 0.8125rem;
    color: var(--text-secondary);
    margin-top: 2px;
  }

  .sponsor-deploy-input {
    width: 100%;
    box-sizing: border-box;
    padding: 8px 10px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
    color: var(--text-primary);
    font-size: 0.9375rem;
  }

  .sponsor-deploy-input.input-invalid {
    border-color: var(--danger, #e55353);
  }

  .sponsor-deploy-hint {
    margin: 6px 0 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
  }

  .btn-primary-action:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }
</style>
