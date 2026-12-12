<script lang="ts">
  import { t } from 'svelte-i18n';
  import {
    applePlatform,
    formatLockShortcut,
    formatSearchShortcut,
    formatSpaceShortcut,
  } from '../../lib/shell/shell-shortcuts';

  const apple = applePlatform(typeof navigator === 'undefined' ? '' : navigator.platform);
  const alt = apple ? '⌥' : 'Alt+';

  const rows = [
    { keys: formatSearchShortcut(apple), labelKey: 'commandPalette.shortcut.palette' },
    { keys: formatSpaceShortcut('dms', apple), labelKey: 'commandPalette.shortcut.dms' },
    { keys: formatSpaceShortcut('squads', apple), labelKey: 'commandPalette.shortcut.squads' },
    { keys: formatSpaceShortcut('commons', apple), labelKey: 'commandPalette.shortcut.commons' },
    { keys: formatLockShortcut(apple), labelKey: 'commandPalette.shortcut.lock' },
    { keys: `${alt}↑`, labelKey: 'commandPalette.shortcut.previous' },
    { keys: `${alt}↓`, labelKey: 'commandPalette.shortcut.next' },
    { keys: '/', labelKey: 'commandPalette.shortcut.dmSearch' },
    { keys: '?', labelKey: 'commandPalette.shortcut.sheet' },
  ];
</script>

<h2 id="shortcut-sheet-title">{$t('commandPalette.shortcutSheetTitle')}</h2>
<ul class="shortcut-list">
  {#each rows as row (row.labelKey)}
    <li>
      <span>{$t(row.labelKey)}</span>
      <kbd>{row.keys}</kbd>
    </li>
  {/each}
</ul>

<style>
  .shortcut-list {
    list-style: none;
    margin: 12px 0 0;
    padding: 0;
  }

  .shortcut-list li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 0;
    border-top: 1px solid var(--border-subtle);
    color: var(--text-primary);
    font-size: 0.875rem;
  }

  kbd {
    color: var(--text-muted);
    font-family: inherit;
    font-size: 0.75rem;
  }
</style>
