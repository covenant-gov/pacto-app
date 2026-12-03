<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  const tFn = get(t);
  import { onMount, tick, untrack } from 'svelte';
  import { invoke } from '@tauri-apps/api/core';
  import Modal from '../ui/Modal.svelte';
  import { getMlsGroupMembers } from '../../lib/api/nostr';
  import { resolveSquadRosterEvmAddress } from '../../lib/squad/squad-roster-binding';
  import type { SupportedChainId } from '../../lib/wallet/chains';
  import SquadDeployNetworkField from './governance/SquadDeployNetworkField.svelte';
  import {
    safeDeployProxy,
    userFacingDeploySafeMessage,
    parseWalletOpError,
  } from '../../lib/wallet/backend-wallet';
  import { profiles } from '../../stores/profiles';
  import { currentUser } from '../../stores/auth-session';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';
  import { resolveShownName } from '../../lib/username/shown-name';
  import VerifiedName from '../profile/VerifiedName.svelte';
  import { peerUsernameClaims } from '../../stores/peer-username';
  import { usernameState } from '../../stores/username';
  import { TREASURY_SAFE_UI_CAP } from '../../lib/treasury/treasury-safes';
  import { appConfig } from '../../stores/app-config';
  import { listSquadMemberEvmInvokeArgs } from '../../lib/squad/squad-member-evm-share';
  import { runOnChainInBackground } from '../../lib/evm/on-chain-background';
  import { shortEvmAddress as shortAddress } from '../../lib/governance/hats-tree-annotations';

  let {
    parentId,
    announcementsGroupId,
    treasurySafeCount,
    squadNetwork = null,
    onClose,
    onSuccess,
  }: {
    parentId: string;
    announcementsGroupId: string | null;
    treasurySafeCount: number;
    /** Established squad network; when set the picker is pinned to it. */
    squadNetwork?: SupportedChainId | null;
    onClose: () => void;
    onSuccess: (params: {
      safeAddress: string;
      chain: string;
      label: string;
      entryId: string;
      txHash?: string;
    }) => Promise<void>;
  } = $props();

  const titleId = 'deploy-safe-title';
  const descId = 'deploy-safe-desc';

  let loading = $state(true);
  let channelMembers = $state<string[]>([]);
  type SquadMemberEvmRow = { memberNpub: string; evmAddress: string; updatedAtMs: number };
  let roster = $state<Record<string, string>>({});
  let myEvm = $state<string | null>(null);

  let deployNetwork = $state<SupportedChainId | ''>(untrack(() => squadNetwork ?? ''));
  let selectedMemberNpubs = $state<string[]>([]);
  let includeMeAsOwner = $state(true);
  let deployLabel = $state('');
  let thresholdInput = $state('1');
  let deployError = $state('');

  function rosterEvm(npub: string): string | undefined {
    return roster[npub];
  }

  function effectiveEvm(npub: string): string | undefined {
    const shared = roster[npub];
    if (shared?.trim()) return shared.trim();
    return undefined;
  }

  /** Accepts optional `0x`; must be 20 bytes hex. */
  function normalizeMyWalletAddress(raw: string | null | undefined): string | null {
    if (raw == null) return null;
    const t = raw.trim();
    const hex = t.startsWith('0x') || t.startsWith('0X') ? t.slice(2) : t;
    if (hex.length !== 40 || !/^[a-fA-F0-9]+$/.test(hex)) return null;
    return `0x${hex.toLowerCase()}`;
  }

  function shownName(npub: string): string {
    return resolveShownName({
      npub,
      profile: $profiles[npub] ?? null,
      chain: {
        selfNpub: $currentUser?.npub,
        usernameState: $usernameState,
        peerClaims: $peerUsernameClaims,
      },
    }).name;
  }

  function sortedMemberNpubs(members: string[]): string[] {
    return [...members].sort((a, b) => {
      const na = shownName(a) || a;
      const nb = shownName(b) || b;
      return na.localeCompare(nb, undefined, { sensitivity: 'base' });
    });
  }

  const sortedMembers = $derived(sortedMemberNpubs(channelMembers));
  /** #announcements peers who shared a squad roster address (excludes you; use "Include me"). */
  const signersListNpubs = $derived(
    sortedMembers.filter((n) => {
      if (n === ($currentUser?.npub ?? '')) return false;
      return !!roster[n]?.trim();
    }),
  );

  const ownerAddresses = $derived.by(() => {
    const m = new Map<string, string>();
    for (const n of selectedMemberNpubs) {
      const a = effectiveEvm(n);
      if (a) m.set(a.toLowerCase(), a);
    }
    if (includeMeAsOwner && myEvm) {
      m.set(myEvm.toLowerCase(), myEvm);
    }
    return [...m.values()];
  });
  const ownerCount = $derived(ownerAddresses.length);
  const thresholdNum = $derived(Math.max(1, parseInt(thresholdInput, 10) || 1));
  const thresholdValid = $derived(ownerCount > 0 && thresholdNum >= 1 && thresholdNum <= ownerCount);
  const maxSafeSigners = $derived($appConfig.deploySafeMaxSigners);
  const ownerOverMax = $derived(ownerCount > maxSafeSigners);

  function toggleMember(npub: string): void {
    const evm = effectiveEvm(npub);
    if (!evm) return;
    if (selectedMemberNpubs.includes(npub)) {
      selectedMemberNpubs = selectedMemberNpubs.filter((x) => x !== npub);
      return;
    }
    const would = new Map<string, string>();
    for (const n of selectedMemberNpubs) {
      const a = effectiveEvm(n);
      if (a) would.set(a.toLowerCase(), a);
    }
    would.set(evm.toLowerCase(), evm);
    if (includeMeAsOwner && myEvm) would.set(myEvm.toLowerCase(), myEvm);
    if (would.size > maxSafeSigners) return;
    selectedMemberNpubs = [...selectedMemberNpubs, npub];
  }

  /** Load roster-bound address for this parent (per-squad binding when set). */
  async function loadMyWalletAddress(): Promise<void> {
    try {
      const me = get(currentUser)?.npub;
      let normalized: string | null = null;
      if (parentId.trim() && me) {
        normalized = normalizeMyWalletAddress(await resolveSquadRosterEvmAddress(parentId, me));
      }
      myEvm = normalized;
      await tick();
    } catch {
      myEvm = null;
      await tick();
    }
  }

  async function loadAll(): Promise<void> {
    loading = true;
    deployError = '';
    await loadMyWalletAddress();

    let r: Record<string, string> = {};
    try {
      if (parentId.trim() || announcementsGroupId?.trim()) {
        const q = listSquadMemberEvmInvokeArgs(parentId, announcementsGroupId);
        if (q.parentId) {
          const evmRows = await invoke<SquadMemberEvmRow[]>('list_squad_member_evm', q);
          for (const row of evmRows) r[row.memberNpub] = row.evmAddress;
        }
      }
    } catch {
      deployError = tFn('governance.deploySafe.errorRoster');
    }

    try {
      if (announcementsGroupId) {
        const result = await getMlsGroupMembers(announcementsGroupId);
        channelMembers = (result.members ?? []) as string[];
      } else {
        channelMembers = [];
      }
    } catch {
      channelMembers = [];
      if (!deployError) deployError = tFn('governance.deploySafe.errorMembers');
    }

    roster = r;
    selectedMemberNpubs = [];
    thresholdInput = '1';
    loading = false;
  }

  onMount(() => {
    loadAll();
  });

  async function confirmDeploy(): Promise<void> {
    if (treasurySafeCount >= TREASURY_SAFE_UI_CAP) {
      deployError = tFn('governance.deploySafe.errorSafeCap', { values: { max: TREASURY_SAFE_UI_CAP } });
      return;
    }
    if (!announcementsGroupId) {
      deployError = tFn('governance.deploySafe.errorNoChannel');
      return;
    }
    if (includeMeAsOwner && !myEvm) {
      deployError = tFn('governance.deploySafe.errorNoWalletInclude');
      return;
    }
    const owners = ownerAddresses;
    if (owners.length === 0) {
      deployError = tFn('governance.deploySafe.errorNoSigners');
      return;
    }
    if (owners.length > maxSafeSigners) {
      deployError = tFn('governance.deploySafe.errorMaxOwners', { values: { max: maxSafeSigners } });
      return;
    }
    const th = Math.max(1, parseInt(thresholdInput, 10) || 1);
    if (th < 1 || th > owners.length) {
      deployError = tFn('governance.deploySafe.errorThreshold', { values: { max: owners.length } });
      return;
    }
    if (!deployNetwork) {
      deployError = tFn('governance.deploySafe.errorNoNetwork');
      return;
    }

    deployError = '';
    const label = deployLabel.trim();
    const entryId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `de-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const network = deployNetwork;
    onClose();
    runOnChainInBackground({
      startedToast: tFn('governance.deploySafe.toastSubmitted'),
      subject: tFn('governance.deploySafe.subject'),
      parentId: parentId.trim(),
      chainId: network,
      job: async () => {
        const out = await safeDeployProxy(network, owners, th, null, parentId);
        if (!out.ok) {
          const parsed = out.parsed ?? parseWalletOpError(out.message);
          let msg = parsed ? userFacingDeploySafeMessage(parsed) : out.message;
          if (parsed?.txHash) {
            msg = tFn('governance.deploySafe.errorWithTxHash', { values: { message: msg, txHash: parsed.txHash } });
          }
          throw new Error(msg);
        }
        return { out, label, entryId };
      },
      onSuccess: async ({ out, label, entryId }) => {
        await onSuccess({
          safeAddress: out.result!.safeAddress,
          chain: out.result!.chain,
          label,
          entryId,
          txHash: out.result!.txHash,
        });
      },
    });
  }
</script>

<Modal
  {titleId}
  descriptionId={descId}
  {onClose}
  dismissible
  contentClass="deploy-safe-modal-panel"
>
  <h2 id={titleId}>{$t('governance.deploySafe.title')}</h2>
  <p id={descId} class="deploy-safe-desc">{$t('governance.deploySafe.lead')}</p>

  {#if loading}
    <p class="deploy-safe-loading">{$t('governance.deploySafe.loadingMembers')}</p>
  {:else}
    <SquadDeployNetworkField
      id="deploy-safe-network"
      {squadNetwork}
      bind:value={deployNetwork}
      labelClass="modal-field-label"
      selectClass="input-select"
    />

    <p class="deploy-safe-signers-caption">{$t('governance.deploySafe.signersCaption')}</p>
    <p class="deploy-safe-signers-hint muted">
      {$t('governance.deploySafe.signersHint', { values: { max: maxSafeSigners } })}
    </p>
    <ul class="deploy-safe-member-list" role="list">
      {#each signersListNpubs as npub (npub)}
        {@const addr = rosterEvm(npub)}
        <li class="deploy-safe-member-row">
          <input
            id={`deploy-m-${npub.slice(0, 12)}`}
            type="checkbox"
            checked={selectedMemberNpubs.includes(npub)}
            disabled={!addr}
            aria-label={$t('governance.deploySafe.signerAriaLabel', { values: { name: shownName(npub) } })}
            onchange={() => toggleMember(npub)}
          />
          {#if getProfileAvatarSrc($profiles[npub])}
            <img src={getProfileAvatarSrc($profiles[npub])} alt="" class="deploy-safe-avatar" />
          {:else}
            <div class="deploy-safe-avatar deploy-safe-avatar-ph" aria-hidden="true"></div>
          {/if}
          <div class="deploy-safe-member-meta deploy-safe-member-meta--grow">
            <span class="deploy-safe-member-name"><VerifiedName {npub} /></span>
            <span class="deploy-safe-member-evm muted">{#if addr}{shortAddress(addr)}{/if}</span>
          </div>
        </li>
      {/each}
    </ul>

    {#if channelMembers.length === 0}
      <p class="muted deploy-safe-empty">{$t('governance.deploySafe.emptyNoMembers')}</p>
    {:else if signersListNpubs.length === 0}
      <p class="muted deploy-safe-empty">{$t('governance.deploySafe.emptyNoSigners')}</p>
    {/if}

    <label class="deploy-safe-checkbox">
      <input
        type="checkbox"
        checked={includeMeAsOwner}
        onchange={(e) => {
          includeMeAsOwner = (e.currentTarget as HTMLInputElement).checked;
          if (includeMeAsOwner && !myEvm) void loadMyWalletAddress();
        }}
      />
      <span>{$t('governance.deploySafe.includeMe')}</span>
    </label>
    {#if includeMeAsOwner && !myEvm}
      <p class="deploy-safe-warn muted">{$t('governance.deploySafe.noWalletWarning')}</p>
    {/if}

    <label class="modal-field-label" for="deploy-safe-threshold">{$t('governance.deploySafe.thresholdLabel')}</label>
    <input
      id="deploy-safe-threshold"
      type="number"
      class="input-address"
      min="1"
      max={Math.max(1, ownerCount)}
      bind:value={thresholdInput}
      disabled={ownerCount === 0}
      aria-invalid={ownerCount > 0 && !thresholdValid ? 'true' : undefined}
    />
    <p class="deploy-safe-owner-count muted">{$t('governance.deploySafe.ownerCount', { values: { count: ownerCount } })}</p>
    {#if ownerOverMax}
      <p class="input-error" role="alert">
        {$t('governance.deploySafe.ownerOverMax', { values: { max: maxSafeSigners } })}
      </p>
    {/if}

    <label class="modal-field-label" for="deploy-safe-label">{$t('governance.deploySafe.labelLabel')}</label>
    <input
      id="deploy-safe-label"
      type="text"
      class="input-address"
      placeholder={$t('governance.deploySafe.labelPlaceholder')}
      bind:value={deployLabel}
    />

    {#if deployError}
      <p class="input-error" role="alert">{deployError}</p>
    {/if}

    <div class="modal-actions">
      <button type="button" class="btn-secondary" onclick={onClose}>{$t('governance.deploySafe.cancel')}</button>
      <button
        type="button"
        class="btn-primary"
        onclick={confirmDeploy}
        disabled={ownerCount === 0 || !thresholdValid || ownerOverMax || !deployNetwork}
        >{$t('governance.deploySafe.deploy')}</button
      >
    </div>
  {/if}
</Modal>

<style>
  .deploy-safe-desc {
    font-size: 0.875rem;
    color: var(--text-secondary);
    margin: 0 0 16px 0;
    line-height: 1.45;
  }

  .deploy-safe-loading {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.875rem;
  }

  .modal-field-label {
    display: block;
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-muted);
    margin: 12px 0 6px 0;
  }

  .input-address {
    width: 100%;
    box-sizing: border-box;
    padding: 10px 12px;
    border-radius: 8px;
    border: 1px solid var(--border);
    background: var(--bg-panel);
    color: var(--text-primary);
    font-size: 0.875rem;
  }

  .deploy-safe-signers-caption {
    font-size: 0.75rem;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    color: var(--text-muted);
    margin: 16px 0 4px 0;
  }

  .deploy-safe-signers-hint {
    font-size: 0.75rem;
    margin: 0 0 8px 0;
    line-height: 1.4;
  }

  .muted {
    color: var(--text-muted);
  }

  .deploy-safe-member-list {
    list-style: none;
    margin: 0;
    padding: 0;
    max-height: 220px;
    overflow-y: auto;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
  }

  .deploy-safe-member-row {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border-subtle);
    font-size: 0.8125rem;
  }

  .deploy-safe-member-row > input[type='checkbox'] {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin: 8px 0 0 0;
    cursor: pointer;
    accent-color: var(--brand);
  }

  .deploy-safe-member-row:last-child {
    border-bottom: none;
  }

  .deploy-safe-avatar {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
  }

  .deploy-safe-avatar-ph {
    background: var(--border);
  }

  .deploy-safe-member-meta {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1;
  }

  .deploy-safe-member-meta--grow {
    flex: 1;
    min-width: 0;
  }

  .deploy-safe-member-name {
    font-weight: 500;
    color: var(--text-primary);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .deploy-safe-member-evm {
    font-family: ui-monospace, monospace;
    font-size: 0.7rem;
  }

  .deploy-safe-checkbox {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 14px 0 4px 0;
    font-size: 0.875rem;
    color: var(--text-primary);
    cursor: pointer;
  }

  .deploy-safe-checkbox input[type='checkbox'] {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    margin: 0;
    cursor: pointer;
    accent-color: var(--brand);
  }

  .deploy-safe-warn {
    font-size: 0.8125rem;
    margin: 0 0 8px 0;
  }

  .deploy-safe-owner-count {
    font-size: 0.75rem;
    margin: 4px 0 0 0;
  }

  .deploy-safe-empty {
    font-size: 0.8125rem;
    margin: 8px 0;
  }

  .input-error {
    color: var(--danger, #e85d5d);
    font-size: 0.8125rem;
    margin: 10px 0 0 0;
  }

  .modal-actions {
    display: flex;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 20px;
  }

  .btn-primary,
  .btn-secondary {
    padding: 8px 16px;
    border-radius: 8px;
    font-size: 0.875rem;
    font-weight: 500;
    cursor: pointer;
  }

  .btn-primary {
    background: var(--brand);
    color: var(--on-brand);
    border: none;
  }

  .btn-primary:hover:not(:disabled) {
    background: var(--brand-hover);
  }

  .btn-primary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .btn-secondary {
    background: var(--bg-elevated);
    color: var(--text-secondary);
    border: 1px solid var(--border-subtle);
  }

  .btn-secondary:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .btn-secondary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  :global(.deploy-safe-modal-panel) {
    max-width: 520px;
  }
</style>
