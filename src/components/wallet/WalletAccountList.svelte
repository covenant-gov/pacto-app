<script lang="ts">
  import { t } from 'svelte-i18n';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import EditIconButton from '../ui/EditIconButton.svelte';

  export type WalletAccountSquadChip = {
    parentId: string;
    name: string;
  };

  export type WalletAccountListRow = {
    id: string;
    name: string;
    address: string;
    primary: boolean;
    fiatLabel: string;
    ethLabel: string;
    squads: WalletAccountSquadChip[];
    error: string | null;
  };

  let {
    rows,
    loading,
    onAdd,
    onEdit,
    onSetPrimary,
    onOpenSquad,
  }: {
    rows: WalletAccountListRow[];
    loading: boolean;
    onAdd: () => void;
    onEdit: (id: string) => void;
    onSetPrimary: (id: string) => void;
    onOpenSquad: (parentId: string) => void;
  } = $props();
</script>

<section class="accounts" aria-labelledby="wallet-accounts-heading">
  <div class="accounts-head">
    <h2 id="wallet-accounts-heading">
      {$t('wallet.accountCount', { values: { count: rows.length } })}
    </h2>
    <button type="button" class="accounts-add" onclick={onAdd}>
      {$t('wallet.addAccount')}
    </button>
  </div>

  {#if loading && rows.length === 0}
    <p class="accounts-empty" role="status">{$t('wallet.loadingAccounts')}</p>
  {:else if rows.length === 0}
    <p class="accounts-empty">{$t('wallet.noSquadEvmAccounts')}</p>
  {:else}
    <ul class="accounts-list">
      {#each rows as row (row.id)}
        <li class="account-row">
          <div class="account-main">
            <div class="account-title">
              <span class="account-name">{row.name}</span>
              {#if row.primary}
                <span class="primary-badge">{$t('wallet.primaryBadge')}</span>
              {/if}
            </div>
            <CopyableKeyPill value={row.address} ariaLabel={$t('wallet.copyAddressToClipboard')} />
            <div class="account-squads">
              <span class="used-by">{$t('wallet.usedBy')}</span>
              {#if row.squads.length === 0}
                <span class="squad-empty">{$t('wallet.noneAssigned')}</span>
              {:else}
                {#each row.squads as squad (squad.parentId)}
                  <button type="button" class="squad-chip" onclick={() => onOpenSquad(squad.parentId)}>
                    {squad.name}
                  </button>
                {/each}
              {/if}
              {#if !row.primary}
                <button type="button" class="squad-chip" onclick={() => onSetPrimary(row.id)}>
                  {$t('wallet.setPrimary')}
                </button>
              {/if}
            </div>
            {#if row.error}
              <p class="account-error" role="status">{$t('wallet.couldNotRefreshBalances')}</p>
            {/if}
          </div>
          <div class="account-side">
            <div class="account-balance">
              <span class="account-fiat">{row.fiatLabel}</span>
              <span class="account-eth">{row.ethLabel}</span>
            </div>
            <EditIconButton ariaLabel={$t('wallet.editAccountName')} onclick={() => onEdit(row.id)} />
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .accounts-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 12px;
  }

  .accounts-head h2 {
    margin: 0;
    font-size: 1.125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .accounts-add,
  .squad-chip {
    min-height: 40px;
    border-radius: 8px;
    font: inherit;
    cursor: pointer;
  }

  .accounts-add {
    padding: 0 12px;
    border: 1px solid var(--border);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.875rem;
    font-weight: 600;
  }

  .accounts-add:hover,
  .squad-chip:hover {
    background: var(--bg-hover);
  }

  .accounts-add:focus-visible,
  .squad-chip:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .accounts-empty {
    margin: 0;
    font-size: 0.875rem;
    color: var(--text-muted);
  }

  .accounts-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .account-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 12px;
    background: var(--bg-elevated);
  }

  .account-main {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .account-title {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .account-name {
    font-size: 0.9375rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .primary-badge {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--brand);
    color: var(--on-brand);
    font-size: 0.75rem;
    font-weight: 600;
  }

  .account-squads {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  .used-by,
  .squad-empty {
    font-size: 0.75rem;
    color: var(--text-muted);
  }

  .squad-chip {
    padding: 0 10px;
    border: 1px solid var(--border);
    background: transparent;
    color: var(--text-primary);
    font-size: 0.8125rem;
  }

  .account-error {
    margin: 0;
    font-size: 0.75rem;
    color: var(--danger);
  }

  .account-side {
    display: flex;
    flex-shrink: 0;
    align-items: flex-start;
    gap: 4px;
  }

  .account-balance {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    min-width: 0;
  }

  .account-fiat {
    font-size: 0.9375rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-primary);
  }

  .account-eth {
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    color: var(--text-secondary);
  }
</style>
