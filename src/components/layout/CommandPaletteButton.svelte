<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import { t } from 'svelte-i18n';
  import { requestCommandPalette } from '../../lib/shell/command-palette';
  import { applePlatform, formatSearchShortcut } from '../../lib/shell/shell-shortcuts';

  const shortcut = formatSearchShortcut(
    applePlatform(typeof navigator === 'undefined' ? '' : navigator.platform),
  );
</script>

<button
  type="button"
  class="search-button"
  aria-label={$t('nav.topBar.searchAria', { values: { shortcut } })}
  title={$t('nav.topBar.searchAria', { values: { shortcut } })}
  onclick={() => requestCommandPalette()}
>
  <Search size={16} aria-hidden="true" />
  <span class="search-kbd">{shortcut}</span>
</button>

<style>
  .search-button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 28px;
    padding: 0 10px;
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    background: var(--bg-panel);
    color: var(--text-muted);
    font: inherit;
    font-size: 0.8125rem;
    cursor: pointer;
  }

  .search-button:hover {
    color: var(--text-secondary);
    background: var(--bg-hover);
  }

  .search-button:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  @media (max-width: 720px) {
    .search-kbd {
      display: none;
    }

    .search-button {
      width: 32px;
      padding: 0;
    }
  }
</style>
