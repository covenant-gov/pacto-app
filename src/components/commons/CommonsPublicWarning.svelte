<script lang="ts">
  import { t } from 'svelte-i18n';

  let { squad = false, region = false }: { squad?: boolean; region?: boolean } = $props();
</script>

<p class="commons-public-warning" role="note">
  {$t('commons.publicWarning.body')}{#if squad}<span> {$t('commons.publicWarning.squadExtra')}</span>{/if}{#if region}<span> {$t('commons.publicWarning.region')}</span>{/if}
</p>

<style>
  .commons-public-warning {
    margin: 0 0 16px;
    font-size: 0.8125rem;
    line-height: 1.45;
    color: var(--text-secondary);
  }
</style>
