<script lang="ts">
  import { t } from 'svelte-i18n';
  import RefreshIconButton from '../ui/RefreshIconButton.svelte';
  import { catchUpLoading, hydrateCatchUp } from '../../stores/catch-up';
  import CatchUpList from './CatchUpList.svelte';
</script>

<div class="catch-up-view">
  <div class="catch-up-header">
    <h2 class="catch-up-title">{$t('notifications.catchup.title')}</h2>
    <RefreshIconButton
      spinning={$catchUpLoading}
      ariaLabel={$t('notifications.catchup.refreshAria')}
      title={$t('notifications.catchup.refreshAria')}
      onclick={() => hydrateCatchUp()}
    />
  </div>
  <CatchUpList />
</div>

<style>
  .catch-up-view {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    background-color: var(--border-subtle);
  }

  .catch-up-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    background: var(--bg-elevated);
    border-bottom: 1px solid var(--border-subtle);
  }

  .catch-up-title {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 600;
    color: var(--text-primary);
  }
</style>
