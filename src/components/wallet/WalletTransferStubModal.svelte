<script lang="ts">
  import { get } from 'svelte/store';
  import { t } from 'svelte-i18n';
  import Modal from '../ui/Modal.svelte';
  import { TooltipProvider } from '$lib/components/ui/tooltip/index.js';
  import type { SupportedChainId } from '../../lib/wallet/chains';
  import { DEFAULT_CHAIN_ID } from '../../lib/wallet/chains';
  import {
    walletProductChainIds,
    getWalletNetworkDisplayName,
  } from '../../lib/wallet/assets';
  import { copyTextToClipboard } from '../../lib/wallet/clipboard-copy';
  import VerifyTxButton from '../ui/VerifyTxButton.svelte';
  import {
    listWalletAssetOptionsForChainWithWatched,
    type WatchedErc20Row,
    type WalletAssetOptionRow,
  } from '../../lib/wallet/watched-tokens';
  import {
    amountToApproxUsd,
    getWalletUsdSpotPrices,
    type WalletUsdSpotPrices,
  } from '../../lib/wallet/pricing';
  import { isPricedFiatSymbol } from '../../lib/wallet/fiat-display';
  import {
    approxUsdToTokenAmount,
    dmAmountPriceFeed,
    dmAmountUsesMainnetSpot,
  } from '../../lib/wallet/dm-amount-price';
  import InfoTip from '../ui/InfoTip.svelte';
  import CopyIconButton from '../ui/CopyIconButton.svelte';
  import {
    getWalletSummary,
    walletBuildAndSendTransaction,
    watchedRowsToWire,
    watchedWireFingerprint,
    type WalletSummary,
  } from '../../lib/wallet';
  import { parseUnits } from 'viem';
  import { formatAssetAmount } from '../../lib/evm/format-token-amount';
  import { showToast } from '../../stores/toast';
  import { requireBackupVerified } from '../../stores/backup-verification';
  import type { WalletSendPrefillPayload } from '../../stores/app';
  import { currentUser } from '../../stores/auth-session';
  import { formatWalletTxRequest } from '../../lib/wallet/dm-messages';
  import {
    finalizeWalletDmTransferAfterBroadcast,
    toastWalletBroadcastSubmitted,
  } from '../../lib/wallet/wallet-dm-transfer';
  import { normalizeLeadingDotDecimalInput } from '../../lib/wallet/amount-input';
  import { getActiveEvmSignerAddress } from '../../lib/wallet/evm-accounts';
  import { getDmPeerEvmAddress, setDmPeerEvmAddress } from '../../lib/api/wallet-peers';
  import { dmWalletPeerExchangeTick } from '../../stores/app';

  const tFn = get(t);

  interface Props {
    mode: 'send' | 'request';
    npub: string;
    peerDisplayName: string;
    onClose: () => void;
    /** Request mode: post JSON DM (`wallet_tx_request`). Same path as normal DM send. */
    postDmPlaintext?: ((content: string) => Promise<boolean>) | undefined;
    /** Send mode: from Accept on a `wallet_tx_request` (applied once per open). */
    formPrefill?: WalletSendPrefillPayload | null;
    /** Send mode: refresh balances after confirmation (chat note is handled in background). */
    onBalanceRefresh?: (() => void | Promise<void>) | undefined;
    /** ERC-20 rows the user watches (from Import tokens); native ETH is always offered. */
    watchedAssetRows?: WatchedErc20Row[];
    /** Render inside the DM panel instead of a modal. */
    embedded?: boolean;
    /** Send confirm stays off until peer exchange lands, or a request payee is set. */
    peerWalletReady?: boolean;
    /** Opens the one-tap share flow when send is blocked on the peer address. */
    onShareAddress?: (() => void) | undefined;
  }

  let {
    mode,
    npub,
    peerDisplayName,
    onClose,
    postDmPlaintext = undefined,
    formPrefill = null,
    onBalanceRefresh = undefined,
    watchedAssetRows = [],
    embedded = false,
    peerWalletReady = true,
    onShareAddress = undefined,
  }: Props = $props();

  const titleId = $derived(`wallet-${mode}-title`);
  const descId = $derived(`wallet-${mode}-desc`);

  let chainId: SupportedChainId = $state(DEFAULT_CHAIN_ID);
  let assetCode = $state('ETH');
  let amountStr = $state('');

  let appliedPrefillKey = $state('');
  let linkedRequestId = $state('');
  let linkedToEvm = $state('');

  const prefillKey = $derived(
    mode === 'send' && formPrefill
      ? `${formPrefill.requestMessageId}:${formPrefill.requestId}`
      : ''
  );

  /** Applies an incoming prefill exactly once per key, and clears the applied key once the
   * prefill is withdrawn, without re-applying on every render. */
  $effect(() => {
    if (mode !== 'send') return;
    if (!formPrefill) {
      appliedPrefillKey = '';
      linkedRequestId = '';
      linkedToEvm = '';
      return;
    }
    if (prefillKey === appliedPrefillKey) return;
    appliedPrefillKey = prefillKey;
    chainId = formPrefill.network;
    assetCode = formPrefill.asset;
    amountStr = normalizeLeadingDotDecimalInput(formPrefill.amount.trim());
    amountSource = 'token';
    linkedRequestId = formPrefill.requestId;
    linkedToEvm = formPrefill.toEvmAddress.trim();
  });

  let pricesResult = $state<
    { ok: true; prices: WalletUsdSpotPrices } | { ok: false; message: string } | null
  >(null);
  let pricesFetchKey = $state('');
  let pricesFetchGen = $state(0);
  let usdStr = $state('');
  /** Which field the user edited last. The other field follows it. */
  let amountSource = $state<'token' | 'usd'>('token');

  const priceFeed = $derived(dmAmountPriceFeed(chainId));
  const mainnetSpot = $derived(dmAmountUsesMainnetSpot(chainId));
  const assetPriced = $derived(isPricedFiatSymbol(assetCode));

  const assetOptions = $derived(
    listWalletAssetOptionsForChainWithWatched(chainId, watchedAssetRows) as WalletAssetOptionRow[]
  );

  $effect(() => {
    const codes = assetOptions.map((o) => o.code);
    if (codes.length > 0 && !codes.includes(assetCode)) {
      assetCode = codes[0] ?? 'ETH';
    }
  });

  const selectedOpt = $derived(assetOptions.find((o) => o.code === assetCode));

  $effect(() => {
    const key = priceFeed;
    if (!key) {
      pricesFetchKey = '';
      pricesResult = null;
      return;
    }
    if (key === pricesFetchKey) return;
    pricesFetchKey = key;
    pricesFetchGen += 1;
    const gen = pricesFetchGen;
    pricesResult = null;
    void getWalletUsdSpotPrices(key).then((r) => {
      if (gen !== pricesFetchGen) return;
      pricesResult = r;
    });
  });

  $effect(() => {
    if (amountSource !== 'token') return;
    if (!priceFeed || !assetPriced || !pricesResult?.ok) return;
    const usd = amountToApproxUsd(amountStr, assetCode, pricesResult.prices);
    usdStr = usd == null ? '' : usd.toFixed(2);
  });

  $effect(() => {
    if (amountSource !== 'usd') return;
    if (!pricesResult?.ok || !selectedOpt) return;
    const next = approxUsdToTokenAmount(
      usdStr,
      assetCode,
      pricesResult.prices,
      selectedOpt.decimals,
    );
    if (next != null && next !== amountStr) amountStr = next;
  });

  let sendBalanceSummary: WalletSummary | null = $state(null);
  let sendBalanceError: string | null = $state(null);
  let sendBalanceLoading = $state(false);
  let sendBalanceFetchKey = $state('');
  let sendBalanceFetchGen = $state(0);

  const watchedWireForBalances = $derived(watchedRowsToWire(watchedAssetRows));

  $effect(() => {
    if (mode !== 'send') {
      sendBalanceFetchKey = '';
      sendBalanceSummary = null;
      sendBalanceError = null;
      sendBalanceLoading = false;
      return;
    }
    const key = `${chainId}|${watchedWireFingerprint(watchedWireForBalances)}`;
    if (key === sendBalanceFetchKey) return;
    sendBalanceFetchKey = key;
    sendBalanceFetchGen += 1;
    const gen = sendBalanceFetchGen;
    sendBalanceLoading = true;
    sendBalanceError = null;
    getWalletSummary(watchedWireForBalances, [chainId]).then((r) => {
      if (gen !== sendBalanceFetchGen) return;
      sendBalanceLoading = false;
      if (r.ok) {
        sendBalanceSummary = r.summary;
      } else {
        sendBalanceSummary = null;
        sendBalanceError = r.message;
      }
    });
  });

  function findBalanceForAsset(
    summary: WalletSummary | null,
    netKey: SupportedChainId,
    symbol: string
  ): { balanceRaw: string; decimals: number } | null {
    if (!summary) return null;
    const net = summary.networks.find((n) => n.network === netKey);
    if (!net) return null;
    const asset = net.assets.find((a) => a.symbol === symbol);
    if (!asset) return null;
    return { balanceRaw: asset.balanceRaw, decimals: asset.decimals };
  }

  const selectedBalanceRow = $derived(
    mode === 'send' ? findBalanceForAsset(sendBalanceSummary, chainId, assetCode) : null
  );

  /** Compare human amount to `balance_raw` (integer string) using asset decimals. */
  function amountExceedsBalance(amountTrimmed: string, balanceRaw: string, decimals: number): boolean {
    try {
      if (!/^\d+$/.test(balanceRaw.trim())) return false;
      const amt = parseUnits(amountTrimmed.replace(/,/g, ''), decimals);
      return amt > BigInt(balanceRaw.trim());
    } catch {
      return false;
    }
  }

  function parsePositiveAmount(s: string): number | null {
    const t = s.trim();
    if (!t) return null;
    const n = Number.parseFloat(t.replace(/,/g, ''));
    if (!Number.isFinite(n) || n <= 0) return null;
    return n;
  }

  const amountValid = $derived(parsePositiveAmount(amountStr) !== null);
  let sending = $state(false);
  /** Request mode: brief resolve of signer address before optimistic post. */
  let requestPosting = $state(false);
  let sendError = $state<{ message: string; txHash?: string; code?: string } | null>(null);

  const insufficientFunds = $derived(
    mode === 'send' &&
      amountValid &&
      selectedOpt != null &&
      selectedBalanceRow != null &&
      amountExceedsBalance(amountStr.trim(), selectedBalanceRow.balanceRaw, selectedOpt.decimals)
  );

  /** Exchange-ready, or an accepted request already named a payee. */
  const sendPeerReady = $derived(peerWalletReady || Boolean(linkedToEvm.trim()));

  const sendBlockedOnPeer = $derived(mode === 'send' && !sendPeerReady);

  const canConfirm = $derived(
    amountValid &&
      !sending &&
      !requestPosting &&
      selectedOpt != null &&
      (mode === 'request' || (!insufficientFunds && sendPeerReady))
  );
  async function copyErrorTxHash() {
    const h = sendError?.txHash;
    if (!h) return;
    const ok = await copyTextToClipboard(h);
    showToast(ok ? tFn('wallet.txHashCopied') : tFn('wallet.couldNotCopyHash'));
  }

  /** Receipt timeout: tx was already broadcast; another Confirm would risk a duplicate send. */
  const canRetryAfterError = $derived(
    sendError != null &&
      !sending &&
      !requestPosting &&
      (mode === 'request' || sendError.code !== 'RECEIPT_TIMEOUT')
  );

  async function retryFailedSend() {
    if (!sendError || sending || !canRetryAfterError) return;
    sendError = null;
    await handleConfirm();
  }

  const usdEditable = $derived(
    priceFeed != null && assetPriced && pricesResult?.ok === true && !sending && !requestPosting
  );

  function onAmountInput(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    amountSource = 'token';
    amountStr = normalizeLeadingDotDecimalInput(el.value);
  }

  function onUsdInput(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    amountSource = 'usd';
    usdStr = normalizeLeadingDotDecimalInput(el.value.replace(/[$,]/g, ''));
    if (!pricesResult?.ok || !selectedOpt) return;
    const next = approxUsdToTokenAmount(
      usdStr,
      assetCode,
      pricesResult.prices,
      selectedOpt.decimals,
    );
    if (next != null) amountStr = next;
  }

  async function handleConfirm() {
    if (!amountValid || sending || !selectedOpt) return;
    if (mode === 'send' && (insufficientFunds || !sendPeerReady)) return;
    const amountHuman = normalizeLeadingDotDecimalInput(amountStr.trim());
    const erc20Transfer =
      selectedOpt.kind === 'erc20' && selectedOpt.address
        ? { address: selectedOpt.address as string, decimals: selectedOpt.decimals }
        : undefined;
    if (mode === 'request') {
      const postDm = postDmPlaintext;
      if (!postDm) {
        showToast(tFn('wallet.paymentRequestDesktopOnly'));
        return;
      }
      sendError = null;
      requestPosting = true;
      try {
        const fromEvm = await getActiveEvmSignerAddress();
        if (!fromEvm) {
          const msg = tFn('wallet.noActiveEvmAccount');
          sendError = { message: msg };
          showToast(msg);
          return;
        }
        const content = formatWalletTxRequest({
          request_id: crypto.randomUUID(),
          network: chainId,
          asset: assetCode,
          amount: amountHuman,
          created_at_ms: Date.now(),
          from_evm_address: fromEvm,
        });
        const ok = await postDm(content);
        if (ok) {
          onClose();
        } else {
          const msg = tFn('wallet.couldNotDeliverRequest');
          sendError = { message: msg };
          showToast(msg);
        }
      } catch {
        const msg = tFn('wallet.couldNotSendPaymentRequest');
        sendError = { message: msg };
        showToast(msg);
      } finally {
        requestPosting = false;
      }
      return;
    }
    if (!requireBackupVerified()) return;
    sendError = null;
    sending = true;
    try {
      const payTo = linkedToEvm.trim();
      const out = await walletBuildAndSendTransaction(
        npub,
        chainId,
        assetCode,
        amountHuman,
        erc20Transfer,
        payTo || null,
        false,
      );
      if (out.ok) {
        const savedPeer =
          payTo || (await getDmPeerEvmAddress(npub))?.trim() || '';
        if (savedPeer) {
          void setDmPeerEvmAddress(npub, savedPeer).then(() => {
            dmWalletPeerExchangeTick.update((n) => n + 1);
          });
        }
        toastWalletBroadcastSubmitted(out.result);
        onClose();
        const me = get(currentUser)?.npub;
        const sendPlain = postDmPlaintext;
        if (me && sendPlain) {
          void finalizeWalletDmTransferAfterBroadcast({
            peerNpub: npub,
            network: chainId,
            asset: assetCode,
            amount: amountHuman,
            txHash: out.result.txHash,
            fromNpub: me,
            requestId: linkedRequestId !== '' ? linkedRequestId : undefined,
            toEvm: savedPeer || undefined,
            sendDm: sendPlain,
            onBalanceRefresh,
          });
        }
      } else {
        sendError = {
          message: out.message,
          txHash: out.parsed?.txHash,
          code: out.parsed?.code,
        };
        showToast(out.parsed?.code === 'RECEIPT_TIMEOUT' ? tFn('wallet.confirmationTimedOut') : out.message);
      }
    } finally {
      sending = false;
    }
  }
</script>

{#snippet fields()}
  <svelte:element this={embedded ? 'h3' : 'h2'} id={titleId} class="wallet-stub-title">
    {mode === 'send' ? $t('wallet.sendTitle') : $t('wallet.requestPaymentTitle')}
  </svelte:element>
  <p id={descId} class="wallet-stub-desc">
    {$t('wallet.payPeer', { values: { peerName: peerDisplayName } })}
    {#if mode === 'request'}
      <InfoTip
        text={$t('wallet.requestIsNotACharge', { values: { peerName: peerDisplayName } })}
        ariaLabel={$t('wallet.requestIsNotACharge', { values: { peerName: peerDisplayName } })}
      />
    {/if}
  </p>

  <div class="wallet-stub-fields">
    {#if priceFeed}
      <div class="ui-field">
        <span class="ui-field-label">
          {$t('wallet.approxUsdLabel')}
          {#if mainnetSpot}
            <InfoTip text={$t('wallet.sepoliaMainnetSpot')} ariaLabel={$t('wallet.sepoliaMainnetSpot')} />
          {/if}
          {#if !assetPriced}
            <InfoTip text={$t('wallet.fiatUnpriced')} ariaLabel={$t('wallet.fiatUnpriced')} />
          {/if}
        </span>
        <input
          class="ui-input"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          placeholder={$t('wallet.amountPlaceholder')}
          value={usdStr}
          oninput={onUsdInput}
          disabled={!usdEditable}
          aria-label={$t('wallet.approxUsdAria')}
        />
        {#if pricesResult && !pricesResult.ok}
          <span class="wallet-stub-balance-warn" role="status">{pricesResult.message}</span>
        {:else if priceFeed && pricesResult == null && assetPriced}
          <span class="wallet-stub-balance-warn" role="status">{$t('wallet.loadingUsdRates')}</span>
        {/if}
      </div>
    {/if}

    <label class="ui-field">
      <span class="ui-field-label">{$t('wallet.amountLabel')}</span>
      <input
        class="ui-input"
        type="text"
        inputmode="decimal"
        autocomplete="off"
        placeholder={$t('wallet.amountPlaceholder')}
        value={amountStr}
        oninput={onAmountInput}
        disabled={sending || requestPosting}
        aria-invalid={amountStr.trim() !== '' && (!amountValid || insufficientFunds)}
        aria-label={$t('wallet.amountLabel')}
      />
    </label>

    <label class="ui-field">
      <span class="ui-field-label">{$t('wallet.networkLabel')}</span>
      <select
        class="ui-select"
        bind:value={chainId}
        aria-label={$t('wallet.networkLabel')}
        disabled={sending || requestPosting}
      >
        {#each walletProductChainIds() as cid (cid)}
          <option value={cid as SupportedChainId}>{getWalletNetworkDisplayName(cid as SupportedChainId)}</option>
        {/each}
      </select>
    </label>

    <label class="ui-field">
      <span class="ui-field-label">{$t('wallet.assetLabel')}</span>
      <select class="ui-select" bind:value={assetCode} aria-label={$t('wallet.assetLabel')} disabled={sending || requestPosting}>
        {#each assetOptions as o (o.code)}
          <option value={o.code}>{o.code}</option>
        {/each}
      </select>
    </label>

    {#if mode === 'send' && sendBalanceLoading}
      <p class="wallet-stub-balance-loading" role="status">{$t('wallet.loadingBalance')}</p>
    {/if}
    {#if mode === 'send' && insufficientFunds && selectedBalanceRow}
      <p class="wallet-stub-insufficient" role="alert">
        {$t('wallet.insufficientFunds', { values: { assetCode, balanceDecimal: formatAssetAmount(selectedBalanceRow.balanceRaw, { symbol: assetCode, decimals: selectedBalanceRow.decimals }) ?? '—' } })}
      </p>
    {:else if mode === 'send' && sendBalanceError && !sendBalanceLoading}
      <p class="wallet-stub-balance-warn" role="status">
        {$t('wallet.couldNotLoadBalanceStillTry', { values: { error: sendBalanceError } })}
      </p>
    {/if}

    {#if sendBlockedOnPeer}
      <p class="wallet-stub-balance-warn" role="status">
        {$t('wallet.shareBeforeSend', { values: { peerName: peerDisplayName } })}
      </p>
      {#if onShareAddress}
        <button type="button" class="wallet-stub-btn wallet-stub-btn-secondary" onclick={onShareAddress}>
          {$t('wallet.shareMyAddress')}
        </button>
      {/if}
    {/if}

    {#if sendError}
      <div class="wallet-stub-error" role="alert">
        <p class="wallet-stub-error-msg">{sendError.message}</p>
        {#if sendError.txHash}
          <div class="wallet-stub-tx-hash-row">
            <code class="wallet-stub-tx-hash-code" title={sendError.txHash}>{sendError.txHash}</code>
            <CopyIconButton ariaLabel={$t('wallet.copyFullTransactionHash')} onclick={copyErrorTxHash} />
          </div>
          <div class="wallet-stub-verify">
            <VerifyTxButton chainId={chainId} txHash={sendError.txHash} variant="button" />
          </div>
        {/if}
        {#if sendError?.code === 'RECEIPT_TIMEOUT'}
          <p class="wallet-stub-error-retry-hint" role="note">
            {$t('wallet.retryHint')}
          </p>
        {:else if canRetryAfterError}
          <button type="button" class="wallet-stub-retry" onclick={retryFailedSend}>
            {$t('wallet.tryAgain')}
          </button>
        {/if}
      </div>
    {/if}
  </div>

  <div class="wallet-stub-actions">
    <button
      type="button"
      class="wallet-stub-btn wallet-stub-btn-secondary"
      disabled={mode === 'send' ? sending : requestPosting}
      onclick={onClose}>{$t('wallet.cancel')}</button>
    <button type="button" class="wallet-stub-btn wallet-stub-btn-primary" disabled={!canConfirm} onclick={handleConfirm}>
      {requestPosting
        ? $t('wallet.sending')
        : sending
          ? $t('wallet.submitting')
          : $t('wallet.confirm')}
    </button>
  </div>
{/snippet}

{#if embedded}
  <TooltipProvider>
    <div class="dm-money-form">
      {@render fields()}
    </div>
  </TooltipProvider>
{:else}
  <Modal
    {titleId}
    descriptionId={descId}
    {onClose}
    dismissible={mode === 'request' ? !requestPosting : !sending}
    contentClass="wallet-amount-modal"
  >
    <TooltipProvider>
      {@render fields()}
    </TooltipProvider>
  </Modal>
{/if}

<style>
  :global(.wallet-amount-modal) {
    max-width: min(540px, 90vw);
  }
  .wallet-stub-desc {
    margin: 0 0 20px;
    font-size: 0.875rem;
    color: var(--text-secondary);
    line-height: 1.45;
  }

  .wallet-stub-title {
    margin: 0 0 8px;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .wallet-stub-fields {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin-bottom: 24px;
  }

  .wallet-stub-fields :global(.ui-field) {
    flex: none;
    width: 100%;
  }

  .ui-field-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .dm-money-form {
    min-width: 0;
  }

  .wallet-stub-balance-loading,
  .wallet-stub-balance-warn {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.4;
    color: var(--text-muted);
  }

  .wallet-stub-insufficient {
    margin: 0;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--text-primary);
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: rgba(220, 53, 69, 0.08);
  }

  .wallet-stub-error {
    padding: 12px 14px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: rgba(220, 53, 69, 0.08);
  }

  .wallet-stub-error-msg {
    margin: 0 0 8px;
    font-size: 0.875rem;
    color: var(--text-primary);
    line-height: 1.4;
  }

  .wallet-stub-error-msg:last-child {
    margin-bottom: 0;
  }

  .wallet-stub-verify {
    margin-top: 12px;
  }

  .wallet-stub-error-retry-hint {
    margin: 12px 0 0 0;
    font-size: 0.8125rem;
    color: var(--text-muted);
    line-height: 1.4;
  }

  .wallet-stub-retry {
    margin-top: 12px;
    padding: 8px 14px;
    font-size: 0.875rem;
    font-weight: 600;
    font-family: inherit;
    color: var(--text-primary);
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    cursor: pointer;
  }

  .wallet-stub-retry:hover {
    background: var(--bg-hover);
    border-color: var(--border);
  }

  .wallet-stub-retry:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .wallet-stub-tx-hash-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    gap: 10px;
    margin-top: 4px;
  }

  .wallet-stub-tx-hash-code {
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 6px 8px;
    font-size: 0.75rem;
    font-family: ui-monospace, monospace;
    color: var(--text-secondary);
    word-break: break-all;
    background: var(--bg-elevated);
    border-radius: 6px;
    border: 1px solid var(--border-subtle);
  }

  .wallet-stub-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: flex-end;
  }

  .wallet-stub-btn {
    padding: 10px 18px;
    font-size: 0.875rem;
    font-weight: 500;
    border-radius: 8px;
    border: none;
    cursor: pointer;
    font-family: inherit;
  }

  .wallet-stub-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .wallet-stub-btn-secondary {
    background: var(--border);
    color: var(--text-primary);
  }

  .wallet-stub-btn-primary {
    background: var(--brand);
    color: var(--on-brand);
  }
</style>
