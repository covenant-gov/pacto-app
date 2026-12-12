<script lang="ts">
  import { t } from 'svelte-i18n';

  let { nip17 = false }: { nip17?: boolean } = $props();
</script>

<p class="composer-hint">
  <span>{$t('messaging.messageInput.enterHint')}</span>
  <span>
    {$t(nip17 ? 'messaging.messageInput.encryptedNip17' : 'messaging.messageInput.encrypted')}
  </span>
</p>

<style>
  .composer-hint {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 12px;
    margin: 6px 4px 0;
    font-size: 0.6875rem;
    line-height: 1.4;
    color: var(--text-muted);
    min-width: 0;
  }
</style>
