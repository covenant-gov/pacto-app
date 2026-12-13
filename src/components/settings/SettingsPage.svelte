<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { t } from 'svelte-i18n';
  import backIcon from '../../icons/chevron-double-left.svg';
  import {
    setSettingsSectionCollapsed,
    settingsSectionCollapsed,
    type SettingsSectionId,
  } from '../../lib/settings/settings-section-collapse';
  import { openSecurityBackupSection, requestedSettingsSection } from '../../stores/sensitive-export';

  let { onBack, children }: { onBack: () => void; children: Snippet } = $props();

  const SECTION_LINKS = [
    { id: 'settings-nostr', labelKey: 'nav.settings.sections.nostr' },
    { id: 'settings-evm', labelKey: 'nav.settings.sections.evm' },
    { id: 'settings-app', labelKey: 'nav.settings.sections.app' },
    { id: 'settings-notifications', labelKey: 'nav.settings.sections.notifications' },
    { id: 'settings-commons', labelKey: 'nav.settings.sections.commons' },
    { id: 'settings-experimental', labelKey: 'nav.settings.sections.experimental' },
    { id: 'settings-dangerzone', labelKey: 'nav.settings.sections.dangerzone' },
  ] as const satisfies ReadonlyArray<{ id: SettingsSectionId; labelKey: string }>;

  const SCROLL_MARKER_OFFSET_PX = 48;

  let activeSectionId: SettingsSectionId = $state(SECTION_LINKS[0].id);
  let settingsMainEl: HTMLElement | undefined;

  function openSection(sectionId: SettingsSectionId) {
    setSettingsSectionCollapsed(sectionId, false);
    activeSectionId = sectionId;
  }

  $effect(() => {
    const sectionId = $requestedSettingsSection;
    if (!sectionId) return;
    openSection(sectionId);
    requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView({ block: 'start' });
      requestedSettingsSection.set(null);
    });
  });

  function updateActiveSection() {
    const scrollRoot = settingsMainEl;
    if (!scrollRoot) return;

    scrollRoot.style.setProperty('--settings-main-height', `${scrollRoot.clientHeight}px`);

    const markerY = scrollRoot.getBoundingClientRect().top + SCROLL_MARKER_OFFSET_PX;
    let next: SettingsSectionId = SECTION_LINKS[0].id;

    for (const link of SECTION_LINKS) {
      const el = document.getElementById(link.id);
      if (!el) continue;
      if (el.getBoundingClientRect().top <= markerY) {
        next = link.id;
      }
    }

    activeSectionId = next;
  }

  onMount(() => {
    const scrollRoot = settingsMainEl;
    if (!scrollRoot) return;

    updateActiveSection();

    const onScroll = () => updateActiveSection();
    scrollRoot.addEventListener('scroll', onScroll, { passive: true });

    const resizeObserver = new ResizeObserver(() => updateActiveSection());
    resizeObserver.observe(scrollRoot);
    for (const link of SECTION_LINKS) {
      const el = document.getElementById(link.id);
      if (el) resizeObserver.observe(el);
    }

    const unsubscribeCollapse = settingsSectionCollapsed.subscribe(() => {
      requestAnimationFrame(updateActiveSection);
    });

    return () => {
      scrollRoot.removeEventListener('scroll', onScroll);
      resizeObserver.disconnect();
      unsubscribeCollapse();
    };
  });
</script>

<div class="settings-page">
  <header class="settings-page-header">
    <button type="button" class="settings-back" onclick={onBack} aria-label={$t('nav.settings.backAria')}>
      <img src={backIcon} alt="" class="settings-back-icon" />
      <span>{$t('nav.settings.back')}</span>
    </button>
    <h1 class="settings-page-title">{$t('nav.settings.title')}</h1>
  </header>

  <div class="settings-body">
    <nav class="settings-sidebar" aria-label={$t('nav.settings.sectionsAria')}>
      <ul class="settings-sidebar-list">
        {#each SECTION_LINKS as link (link.id)}
          <li>
            <a
              class="settings-sidebar-link"
              class:active={activeSectionId === link.id}
              href={`#${link.id}`}
              aria-current={activeSectionId === link.id ? 'location' : undefined}
              onclick={() => openSection(link.id)}
            >
              {$t(link.labelKey)}
            </a>
          </li>
          {#if link.id === 'settings-experimental'}
            <li>
              <button
                type="button"
                class="settings-sidebar-link"
                onclick={() => openSecurityBackupSection()}
              >
                {$t('nav.settings.sections.securityBackup')}
              </button>
            </li>
          {/if}
        {/each}
      </ul>
    </nav>

    <div class="settings-main" bind:this={settingsMainEl}>
      <div class="settings-sections">
        {@render children()}
      </div>
    </div>
  </div>
</div>

<style>
  .settings-page {
    width: 100%;
    height: 100%;
    min-height: 0;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
  }

  .settings-page-header {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 24px 24px 20px;
    min-width: 0;
    border-bottom: 1px solid var(--border-subtle);
    flex-shrink: 0;
  }

  .settings-back {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 12px;
    background: var(--bg-elevated);
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    color: var(--text-secondary);
    font-size: 0.875rem;
    font-family: inherit;
    cursor: pointer;
    flex-shrink: 0;
    outline: none;
  }

  .settings-back:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings-back:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .settings-back-icon {
    width: 18px;
    height: 18px;
    display: block;
    filter: var(--icon-dropdown-filter);
  }

  .settings-page-title {
    margin: 0;
    font-size: 1.5rem;
    font-weight: 600;
    color: var(--text-primary);
    min-width: 0;
  }

  .settings-body {
    display: flex;
    align-items: stretch;
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow: hidden;
  }

  .settings-sidebar {
    width: 200px;
    flex-shrink: 0;
    padding: 20px 12px 32px 16px;
    border-right: 1px solid var(--border-subtle);
    box-sizing: border-box;
  }

  .settings-sidebar-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .settings-sidebar-link {
    display: block;
    width: 100%;
    padding: 10px 12px;
    border: none;
    border-radius: 8px;
    background: transparent;
    font-family: inherit;
    font-size: 0.9375rem;
    font-weight: 500;
    color: var(--text-secondary);
    text-align: left;
    text-decoration: none;
    cursor: pointer;
    outline: none;
    transition: background-color 0.15s, color 0.15s;
  }

  .settings-sidebar-link:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }

  .settings-sidebar-link:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .settings-sidebar-link.active {
    background: var(--bg-elevated);
    color: var(--text-primary);
    box-shadow: inset 0 0 0 1px var(--border-subtle);
  }

  .settings-main {
    flex: 1;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
    padding: 16px 24px 48px;
    box-sizing: border-box;
  }

  .settings-sections {
    display: flex;
    flex-direction: column;
    gap: 16px;
    width: 100%;
    /* Short trailing sections can scroll up to the sidebar marker. */
    padding-bottom: max(0px, calc(var(--settings-main-height, 0px) - 4rem));
  }

  :global(.settings-section) {
    scroll-margin-top: 24px;
    width: 100%;
    box-sizing: border-box;
  }

  :global(.settings-section-stub) {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.9375rem;
    line-height: 1.5;
  }
</style>
