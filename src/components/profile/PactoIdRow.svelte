<script lang="ts">
  import { QrCode, Share2 } from '@lucide/svelte';
  import { t } from 'svelte-i18n';
  import { pactoIdQrSvg } from '../../lib/profile/pacto-id-qr';
  import { pactoIdUri } from '../../lib/profile/pacto-id';
  import { copyTextToClipboard } from '../../lib/utils/clipboard-copy';
  import { openSecurityBackupExport } from '../../stores/sensitive-export';
  import { showToast } from '../../stores/toast';
  import CopyableKeyPill from '../ui/CopyableKeyPill.svelte';
  import InfoTip from '../ui/InfoTip.svelte';
  import Modal from '../ui/Modal.svelte';
  import MoreActionsMenu from '../ui/MoreActionsMenu.svelte';

  let {
    npub,
    displayName = '',
  }: {
    npub: string;
    displayName?: string;
  } = $props();

  let qrOpen = $state(false);

  const id = $derived(npub.trim());
  const uri = $derived(id ? pactoIdUri(id) : '');
  const qrSrc = $derived(
    id && qrOpen
      ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pactoIdQrSvg(id))}`
      : '',
  );
  const name = $derived(displayName.trim());

  async function share() {
    if (!uri) return;
    const ok = await copyTextToClipboard(uri);
    showToast($t(ok ? 'ui.copied' : 'ui.couldNotCopy'));
  }

  async function copyNpub() {
    if (!id) return;
    const ok = await copyTextToClipboard(id);
    showToast($t(ok ? 'ui.copied' : 'ui.couldNotCopy'));
  }
</script>

{#if id}
  <div class="pacto-id">
    <div class="pacto-id-label">
      <span>{$t('profile.pactoIdLabel')}</span>
      <InfoTip text={$t('profile.pactoIdTip')} ariaLabel={$t('profile.pactoIdLabel')} />
    </div>
    <div class="pacto-id-actions">
      <CopyableKeyPill value={id} ariaLabel={$t('profile.copyAccountId')} />
      <button type="button" class="id-btn" onclick={() => (qrOpen = true)}>
        <QrCode size={16} aria-hidden="true" />
        {$t('profile.showQr')}
      </button>
      <button type="button" class="id-btn id-btn-ghost" onclick={() => void share()}>
        <Share2 size={16} aria-hidden="true" />
        {$t('profile.sharePactoId')}
      </button>
      <MoreActionsMenu
        ariaLabel={$t('profile.accountIdActions')}
        items={[
          {
            id: 'export-key',
            label: $t('profile.exportInSettings'),
            onSelect: () => openSecurityBackupExport({ kind: 'nostr' }),
          },
        ]}
      />
    </div>
  </div>
{/if}

{#if qrOpen}
  <Modal titleId="pacto-id-qr-title" onClose={() => (qrOpen = false)}>
    <h2 id="pacto-id-qr-title">{$t('profile.qrTitle')}</h2>
    {#if name}
      <p class="qr-name">{name}</p>
    {/if}
    <div class="qr-tile">
      <img class="qr-img" src={qrSrc} alt={$t('profile.qrAria')} width="220" height="220" />
    </div>
    <p class="qr-npub">{id}</p>
    <div class="qr-actions">
      <button type="button" class="id-btn" onclick={() => void copyNpub()}>{$t('profile.copy')}</button>
      <button type="button" class="id-btn id-btn-primary" onclick={() => (qrOpen = false)}>
        {$t('profile.qrDone')}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .pacto-id {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .pacto-id-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .pacto-id-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
    width: 100%;
  }

  .id-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-height: 40px;
    padding: 0 12px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-elevated);
    color: var(--text-primary);
    font: inherit;
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .id-btn:hover {
    background: var(--bg-hover);
  }

  .id-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .id-btn-ghost {
    background: transparent;
  }

  .id-btn-primary {
    border: none;
    background: var(--brand);
    color: var(--on-brand);
  }

  .id-btn-primary:hover {
    background: var(--brand-hover);
  }

  .qr-name {
    margin: 0 0 12px;
    font-size: 1rem;
    font-weight: 600;
    color: var(--text-primary);
  }

  .qr-tile {
    width: fit-content;
    padding: 12px;
    border-radius: 8px;
    background: #ffffff;
  }

  .qr-img {
    display: block;
    width: 220px;
    height: 220px;
  }

  .qr-npub {
    margin: 12px 0 0;
    font-family: var(--font-mono-family), ui-monospace, monospace;
    font-size: 0.8125rem;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }

  .qr-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 16px;
  }
</style>
