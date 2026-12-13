<script lang="ts">
  import { untrack } from 'svelte';
  import { get } from 'svelte/store';
  import { locale, t } from 'svelte-i18n';
  import { formatAssetAmount } from '../../lib/evm/format-token-amount';
  import { openSquadGovernance } from '../../lib/navigation/open-squad-governance';
  import {
    bindingsByAccountId,
    listEvmAccountSquadBindings,
    type EvmAccountSquadBinding,
  } from '../../lib/squad/evm-account-squad-bindings';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';
  import {
    getWalletSummary,
    getWalletNetworkDisplayName,
    watchedRowsToWire,
    type WalletSummary,
  } from '../../lib/wallet';
  import {
    accountSettlementHeadline,
    combineSettlementHeadlines,
    enabledProductChains,
    partitionWalletChains,
    testChainEthRaw,
    type SettlementHeadline,
  } from '../../lib/wallet/wallet-account-balances';
  import {
    addEvmAccountRow,
    evmAccountDisplayName,
    listEvmAccounts,
    primaryEvmAccountTick,
    setActiveEvmAccount,
    squadEvmAccounts,
    updateEvmAccountRow,
    type EvmAccountRow,
  } from '../../lib/wallet/evm-accounts';
  import { formatApproxFiatUsd } from '../../lib/wallet/pricing';
  import { walletSummaryFetchKey } from '../../lib/wallet/wallet-summary-view';
  import { walletUiEnabledChainsTick } from '../../lib/wallet/wallet-ui-prefs';
  import { loadWalletViewPrefs } from '../../lib/wallet/wallet-view-prefs';
  import { walletWatchedTokensTick } from '../../lib/wallet/watched-tokens';
  import { appConfig } from '../../stores/app-config';
  import { currentUser } from '../../stores/auth-session';
  import { squads } from '../../stores/squads';
  import { showToast } from '../../stores/toast';
  import EvmDashGasSection from '../settings/EvmDashGasSection.svelte';
  import SettingsFormModal from '../settings/SettingsFormModal.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import WalletAccountList, { type WalletAccountListRow } from './WalletAccountList.svelte';
  import WalletHomeSendModal from './WalletHomeSendModal.svelte';
  import WalletImportTokensModal from './WalletImportTokensModal.svelte';
  import WalletReceiveModal from './WalletReceiveModal.svelte';

  type SummarySlot = {
    summary: WalletSummary | null;
    error: string | null;
  };

  let userNpub = $derived($currentUser?.npub || '');
  let evmAccountList = $state<EvmAccountRow[]>([]);
  let accountsLoading = $state(false);
  let bindings = $state<EvmAccountSquadBinding[]>([]);
  let summaries = $state<Record<string, SummarySlot>>({});
  let summaryLoading = $state(false);
  let loadSeq = 0;
  let testnetsOpen = $state(false);
  let homeSendOpen = $state(false);
  let receiveOpen = $state(false);
  let addTokensOpen = $state(false);
  let accountFormMode: 'add' | 'edit' | null = $state(null);
  let accountFormEditId: string | null = $state(null);
  let accountFormLabel = $state('');
  let accountFormBusy = $state(false);

  const walletAccountLabelMaxLength = $derived($appConfig.walletAccountLabelMaxLength);
  const squadAccounts = $derived(squadEvmAccounts(evmAccountList));
  const primary = $derived(squadAccounts.find((account) => account.isActive) ?? squadAccounts[0] ?? null);
  const primaryAddress = $derived(primary?.address?.trim() || null);
  const bindingMap = $derived(bindingsByAccountId(bindings));

  const prefs = $derived.by(() => {
    void $walletUiEnabledChainsTick;
    void $walletWatchedTokensTick;
    return loadWalletViewPrefs(userNpub);
  });
  const enabledChainsOrdered = $derived(enabledProductChains(prefs.enabledSet));
  const chainSplit = $derived(partitionWalletChains(enabledChainsOrdered));
  const watchedWire = $derived(watchedRowsToWire(prefs.watchedRows));

  const summaryKey = $derived(
    squadAccounts
      .map((account) => walletSummaryFetchKey(account.address, enabledChainsOrdered, watchedWire))
      .join(';'),
  );

  function headlineFor(id: string): SettlementHeadline {
    return accountSettlementHeadline(summaries[id]?.summary ?? null);
  }

  const totalHeadline = $derived(
    combineSettlementHeadlines(squadAccounts.map((account) => headlineFor(account.id))),
  );

  function fiatLabel(headline: SettlementHeadline): string {
    if (headline.fiatTotal == null) return $t('wallet.totalUsdUnavailable');
    return formatApproxFiatUsd(headline.fiatTotal, $locale);
  }

  function ethLabel(raw: string | null): string {
    if (raw == null) return '—';
    const amount = formatAssetAmount(raw, { symbol: 'ETH' });
    if (amount == null) return '—';
    return $t('wallet.ethAmount', { values: { amount } });
  }

  function squadName(parentId: string): string {
    const pid = parentId.trim();
    const squad = $squads.find((row) => row.id === pid || row.channels?.some((channel) => channel.groupId.trim() === pid));
    return squad?.name?.trim() || $t('wallet.unnamedSquad');
  }

  const listRows = $derived.by((): WalletAccountListRow[] => {
    void $locale;
    return squadAccounts.map((account) => {
      const headline = headlineFor(account.id);
      const linked = bindingMap.get(account.id) ?? [];
      return {
        id: account.id,
        name: evmAccountDisplayName(account),
        address: account.address,
        primary: account.isActive,
        fiatLabel: fiatLabel(headline),
        ethLabel: ethLabel(headline.ethRaw),
        squads: linked.map((link) => ({ parentId: link.parentId, name: squadName(link.parentId) })),
        error: summaries[account.id]?.error ?? null,
      };
    });
  });

  async function loadEvmAccountsList() {
    if (!userNpub) {
      evmAccountList = [];
      accountsLoading = false;
      return;
    }
    accountsLoading = true;
    try {
      evmAccountList = (await listEvmAccounts()) ?? [];
    } catch (e) {
      evmAccountList = [];
      console.error('list_evm_accounts failed:', e);
    } finally {
      accountsLoading = false;
    }
  }

  async function loadBindings() {
    if (!userNpub) {
      bindings = [];
      return;
    }
    try {
      bindings = await listEvmAccountSquadBindings();
    } catch (e) {
      bindings = [];
      console.error('list_evm_account_squad_bindings failed:', e);
    }
  }

  async function refreshSummaries() {
    const seq = ++loadSeq;
    const accounts = squadAccounts;
    const chains = enabledChainsOrdered;
    const wire = watchedWire;
    if (accounts.length === 0) {
      summaries = {};
      summaryLoading = false;
      return;
    }
    summaryLoading = true;
    const results = await Promise.all(
      accounts.map(async (account) => {
        const address = account.address.trim();
        if (!address) return { id: account.id, summary: null, error: null };
        const result = await getWalletSummary(wire, chains, address);
        if (result.ok) return { id: account.id, summary: result.summary, error: null };
        return { id: account.id, summary: null, error: result.message };
      }),
    );
    if (seq !== loadSeq) return;
    const next: Record<string, SummarySlot> = {};
    for (const row of results) next[row.id] = { summary: row.summary, error: row.error };
    summaries = next;
    summaryLoading = false;
  }

  $effect(() => {
    void userNpub;
    void $primaryEvmAccountTick;
    void loadEvmAccountsList();
  });

  $effect(() => {
    void userNpub;
    void evmAccountList;
    void loadBindings();
  });

  $effect(() => {
    void summaryKey;
    untrack(() => void refreshSummaries());
  });

  function resetAccountFormFields() {
    accountFormLabel = '';
    accountFormEditId = null;
  }

  function closeAccountFormModal() {
    if (accountFormBusy) return;
    accountFormMode = null;
    resetAccountFormFields();
  }

  function openAddAccountModal() {
    resetAccountFormFields();
    accountFormMode = 'add';
  }

  async function setPrimary(id: string) {
    const tr = get(t);
    try {
      await setActiveEvmAccount(id);
      showToast(tr('wallet.primaryAccountSaved'));
    } catch (e) {
      showToast(getInvokeErrorMessage(e, tr('wallet.couldNotSetPrimaryAccount')));
    }
  }

  function openEditAccountModal(id: string) {
    const account = evmAccountList.find((row) => row.id === id);
    if (!account) return;
    accountFormMode = 'edit';
    accountFormEditId = account.id;
    accountFormLabel = account.label?.trim() || evmAccountDisplayName(account);
  }

  async function submitAccountForm() {
    if (!userNpub || accountFormBusy || !accountFormMode) return;
    const tr = get(t);
    const mode = accountFormMode;
    const editId = accountFormEditId;
    if (mode === 'edit' && !editId) return;
    accountFormBusy = true;
    try {
      if (mode === 'add') {
        await addEvmAccountRow({
          label: accountFormLabel,
          setActiveSigner: false,
          setDefaultShared: false,
          purpose: 'squad',
        });
        showToast(tr('wallet.accountAdded'));
      } else if (editId) {
        const existing = evmAccountList.find((row) => row.id === editId);
        await updateEvmAccountRow({
          accountId: editId,
          label: accountFormLabel,
          setActiveSigner: existing?.isActive ?? false,
          setDefaultShared: existing?.isDefaultShared ?? false,
        });
        showToast(tr('wallet.accountUpdated'));
      }
      accountFormMode = null;
      resetAccountFormFields();
      await loadEvmAccountsList();
    } catch (e) {
      showToast(
        getInvokeErrorMessage(e, mode === 'add' ? tr('wallet.couldNotAddAccount') : tr('wallet.couldNotUpdateAccount')),
      );
    } finally {
      accountFormBusy = false;
    }
  }
</script>

<div class="account-wallet">
  <header class="account-wallet-header">
    <div class="title-row">
      <h1>{$t('wallet.walletTitle')}</h1>
      <InfoTip text={$t('wallet.accountsFromPhraseTip')} ariaLabel={$t('wallet.accountsFromPhraseAria')} />
    </div>
    <div class="header-actions">
      <RefreshIconButton
        disabled={summaryLoading}
        spinning={summaryLoading}
        ariaLabel={summaryLoading ? $t('wallet.refreshingBalances') : $t('wallet.refreshBalances')}
        onclick={() => void refreshSummaries()}
      />
      <button type="button" class="header-btn header-btn-primary" disabled={!primaryAddress} onclick={() => (homeSendOpen = true)}>
        {$t('wallet.send')}
      </button>
      <button type="button" class="header-btn" disabled={!primaryAddress} onclick={() => (receiveOpen = true)}>
        {$t('wallet.receive')}
      </button>
    </div>
  </header>

  {#if userNpub}
    <div class="account-wallet-main">
      <div class="wallet-grid">
        <div class="wallet-main">
          <WalletAccountList
            rows={listRows}
            loading={accountsLoading}
            onAdd={openAddAccountModal}
            onEdit={openEditAccountModal}
            onSetPrimary={(id) => void setPrimary(id)}
            onOpenSquad={openSquadGovernance}
          />

          <section class="networks" aria-labelledby="wallet-networks-heading">
            <div class="networks-head">
              <h2 id="wallet-networks-heading">{$t('wallet.networksMenu')}</h2>
              <button type="button" class="header-btn" onclick={() => (addTokensOpen = true)}>
                {$t('wallet.addTokens')}
              </button>
            </div>
            {#if chainSplit.live.length === 0 && chainSplit.test.length === 0}
              <p class="networks-empty">{$t('wallet.noNetworksMatchFilter')}</p>
            {:else}
              <ul class="network-list">
                {#each chainSplit.live as chainId (chainId)}
                  <li class="network-row">
                    <span>{getWalletNetworkDisplayName(chainId)}</span>
                    <span class="chip chip-live">{$t('wallet.networkLiveChip')}</span>
                  </li>
                {/each}
              </ul>
              {#if chainSplit.test.length > 0}
                <button
                  type="button"
                  class="testnet-toggle"
                  aria-expanded={testnetsOpen}
                  onclick={() => (testnetsOpen = !testnetsOpen)}
                >
                  <span>{$t('wallet.testNetworksTitle')}</span>
                  <span class="chip chip-test">{$t('wallet.testFundsNote')}</span>
                </button>
                {#if testnetsOpen}
                  <div class="testnet-body">
                    {#each chainSplit.test as chainId (chainId)}
                      <h3>{getWalletNetworkDisplayName(chainId)}</h3>
                      <ul class="test-rows">
                        {#each squadAccounts as account (account.id)}
                          <li>
                            <span>{evmAccountDisplayName(account)}</span>
                            <span class="test-amount">
                              {ethLabel(testChainEthRaw(summaries[account.id]?.summary ?? null, chainId))}
                            </span>
                          </li>
                        {/each}
                      </ul>
                    {/each}
                  </div>
                {/if}
              {/if}
            {/if}
          </section>
        </div>

        <aside class="wallet-side">
          <section class="total-card" aria-labelledby="wallet-total-heading">
            <h2 id="wallet-total-heading">{$t('wallet.totalOnLiveNetworks')}</h2>
            {#if summaryLoading && totalHeadline.fiatTotal == null}
              <p class="total-status" role="status">{$t('wallet.loadingBalances')}</p>
            {:else}
              <p class="total-fiat">{fiatLabel(totalHeadline)}</p>
              <p class="total-eth">{ethLabel(totalHeadline.ethRaw)}</p>
            {/if}
            <p class="total-meta">{$t('wallet.acrossAccounts', { values: { count: squadAccounts.length } })}</p>
          </section>

          <section class="gas-card">
            <div class="gas-head">
              <h2>{$t('wallet.sponsoredGasTitle')}</h2>
              <InfoTip text={$t('wallet.sponsoredGasTip')} ariaLabel={$t('wallet.sponsoredGasTipAria')} />
            </div>
            <p class="gas-body">{$t('wallet.sponsoredGasBody')}</p>
            <EvmDashGasSection />
          </section>
        </aside>
      </div>
    </div>
  {/if}
</div>

<WalletHomeSendModal
  open={homeSendOpen}
  onClose={() => (homeSendOpen = false)}
  watchedAssetRows={prefs.watchedRows}
  enabledChainIds={enabledChainsOrdered}
  fromAccount={primary && primaryAddress
    ? { id: primary.id, address: primaryAddress, name: evmAccountDisplayName(primary) }
    : null}
/>

<WalletReceiveModal
  open={receiveOpen && !!primaryAddress}
  address={primaryAddress ?? ''}
  enabledChainIds={enabledChainsOrdered}
  onClose={() => (receiveOpen = false)}
/>

<WalletImportTokensModal
  open={addTokensOpen}
  accountNpub={userNpub}
  ownerAddress={primaryAddress}
  enabledChainIds={enabledChainsOrdered}
  onClose={() => (addTokensOpen = false)}
  onSaved={() => {}}
/>

{#if accountFormMode}
  <SettingsFormModal
    titleId="account-form-title"
    title={accountFormMode === 'add' ? $t('wallet.addNewAccount') : $t('wallet.editSquadAccount')}
    busy={accountFormBusy}
    primaryLabel={accountFormMode === 'add' ? $t('wallet.addAccount') : $t('wallet.save')}
    primaryBusyLabel={accountFormMode === 'add' ? $t('wallet.adding') : $t('wallet.saving')}
    cancelLabel={$t('wallet.cancel')}
    onClose={closeAccountFormModal}
    onPrimary={submitAccountForm}
  >
    <label class="ui-field" for="account-form-name">
      <span class="ui-field-label">{$t('wallet.nameLabel')}</span>
      <input
        id="account-form-name"
        type="text"
        class="ui-input"
        maxlength={walletAccountLabelMaxLength}
        placeholder={$t('wallet.accountNamePlaceholder')}
        bind:value={accountFormLabel}
        disabled={accountFormBusy}
      />
    </label>
  </SettingsFormModal>
{/if}

<style>
  .account-wallet {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    overflow: hidden;
    background: var(--bg-panel);
    border-left: 1px solid var(--border-subtle);
    container-type: inline-size;
  }

  .account-wallet-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 20px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .title-row,
  .header-actions,
  .networks-head,
  .gas-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .header-actions,
  .networks-head {
    flex-wrap: wrap;
  }

  .title-row h1,
  .networks-head h2,
  .total-card h2,
  .gas-head h2 {
    margin: 0;
    color: var(--text-primary);
  }

  .title-row h1 {
    font-size: 1.5rem;
    font-weight: 600;
  }

  .header-btn {
    min-height: 40px;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .header-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .header-btn:focus-visible,
  .testnet-toggle:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .header-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .header-btn-primary {
    border-color: transparent;
    background: var(--brand);
    color: var(--on-brand);
  }

  .header-btn-primary:hover:not(:disabled) {
    background: var(--brand);
  }

  .account-wallet-main {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 20px 20px 32px;
  }

  .wallet-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 16px;
    align-items: start;
  }

  @container (min-width: 720px) {
    .wallet-grid {
      grid-template-columns: minmax(0, 1fr) 260px;
    }
  }

  .wallet-main,
  .wallet-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }

  .networks,
  .total-card,
  .gas-card {
    min-width: 0;
    padding: 16px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .networks-head {
    justify-content: space-between;
    margin-bottom: 12px;
  }

  .networks-head h2,
  .total-card h2,
  .gas-head h2 {
    font-size: 1rem;
    font-weight: 600;
  }

  .networks-empty,
  .total-status,
  .total-meta,
  .gas-body {
    margin: 0;
    font-size: 0.8125rem;
    color: var(--text-secondary);
  }

  .network-list,
  .test-rows {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .network-row,
  .test-rows li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 40px;
    color: var(--text-primary);
    font-size: 0.875rem;
  }

  .chip {
    flex-shrink: 0;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.75rem;
    font-weight: 600;
  }

  .chip-live {
    background: var(--success-soft);
    color: var(--success);
  }

  .chip-test {
    background: var(--warning-soft);
    color: var(--warning);
  }

  .testnet-toggle {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    min-height: 40px;
    margin-top: 4px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--text-primary);
    font: inherit;
    font-size: 0.875rem;
    text-align: left;
    cursor: pointer;
  }

  .testnet-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-top: 8px;
  }

  .testnet-body h3 {
    margin: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-secondary);
  }

  .test-amount {
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .total-fiat {
    margin: 8px 0 0;
    font-size: 1.5rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .total-eth {
    margin: 2px 0 0;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }

  .total-meta {
    margin-top: 8px;
  }

  .gas-body {
    margin: 8px 0 12px;
  }
</style>
