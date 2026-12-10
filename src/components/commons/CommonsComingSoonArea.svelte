<script lang="ts">
  import { t } from 'svelte-i18n';
  import { openCommonsArea } from '../../lib/commons/open-commons-area';
  import type { CommonsArea } from '../../stores/commons-ui';

  interface Props {
    area: Exclude<CommonsArea, 'explorer' | 'broadcasts' | 'map'>;
  }

  let { area }: Props = $props();
</script>

<header class="commons-coming-header">
  <h1 id="commons-feed-heading" class="commons-coming-title">{$t(`commons.areas.${area}`)}</h1>
</header>

<p class="commons-coming-body" role="status">{$t(`commons.comingSoon.${area}`)}</p>

<button type="button" class="commons-coming-back" onclick={() => openCommonsArea('explorer')}>
  {$t('commons.comingSoon.backToExplorer')}
</button>

<style>
  .commons-coming-header {
    margin: 0;
  }

  .commons-coming-title {
    margin: 0;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--text-primary);
  }

  .commons-coming-body {
    margin: 24px 0 0;
    font-size: 0.9375rem;
    color: var(--text-muted);
    text-align: center;
  }

  .commons-coming-back {
    align-self: center;
    margin-top: 16px;
    padding: 8px 16px;
    border-radius: 8px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .commons-coming-back:hover {
    background: var(--bg-hover);
  }

  .commons-coming-back:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
</style>
