<script lang="ts">
  import CalendarDays from '@lucide/svelte/icons/calendar-days';
  import { t } from 'svelte-i18n';
  import { activeView, openMyCalendar } from '../../stores/navigation';

  const open = $derived($activeView === 'calendar');
</script>

<button
  type="button"
  class="calendar-nav"
  class:open
  aria-label={$t('nav.topBar.calendarAria')}
  title={$t('nav.topNavbar.tabs.calendar')}
  aria-pressed={open}
  onclick={() => openMyCalendar()}
>
  <CalendarDays size={18} aria-hidden="true" />
</button>

<style>
  .calendar-nav {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    border-radius: 8px;
    background: transparent;
    color: var(--text-muted);
    cursor: pointer;
  }

  .calendar-nav:hover,
  .calendar-nav.open {
    color: var(--text-primary);
    background: var(--bg-hover);
  }

  .calendar-nav:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }
</style>
