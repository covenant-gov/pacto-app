<script lang="ts">
  import { t } from 'svelte-i18n';
  import InfoTip from '../../ui/InfoTip.svelte';
  import { commonsLists, setCommonsRegionFollowed } from '../../../lib/commons/commons-lists';
  import { mergeCommonsBroadcastsByRegion } from '../../../lib/commons/commons-prefetch';
  import { isRegionFollowed, untilUnixFromDate } from '../../../lib/commons/followed-regions';

  interface Props {
    code: string;
  }

  let { code }: Props = $props();

  let untilDate = $state('');
  let busy = $state(false);

  const followed = $derived(isRegionFollowed($commonsLists.followedRegions, code));

  async function toggle() {
    if (busy) return;
    busy = true;
    try {
      if (followed) {
        untilDate = '';
        await setCommonsRegionFollowed(code, false);
      } else {
        const until = untilDate ? untilUnixFromDate(untilDate) : null;
        await setCommonsRegionFollowed(code, true, until);
        void mergeCommonsBroadcastsByRegion(code);
      }
    } finally {
      busy = false;
    }
  }
</script>

<div class="follow-row">
  <button
    type="button"
    class="follow-btn"
    class:following={followed}
    disabled={busy}
    aria-pressed={followed}
    onclick={() => void toggle()}
  >
    {followed ? $t('commons.follow.following') : $t('commons.follow.follow')}
  </button>

  {#if !followed}
    <label class="ui-field ui-field--flush follow-until">
      <span class="ui-field-label">{$t('commons.follow.untilLabel')}</span>
      <input
        class="ui-input"
        type="date"
        bind:value={untilDate}
        aria-label={$t('commons.follow.untilAria')}
        disabled={busy}
      />
    </label>
  {/if}

  <InfoTip text={$t('commons.follow.privacyTip')} ariaLabel={$t('commons.follow.privacyTipAria')} />
</div>

<style>
  .follow-row {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 10px 12px;
  }

  .follow-btn {
    min-height: 40px;
    padding: 8px 14px;
    border-radius: 8px;
    border: 1px solid var(--brand-line, var(--brand));
    background: var(--bg-elevated);
    color: var(--text-primary);
    font-size: 0.875rem;
    font-weight: 600;
    cursor: pointer;
  }

  .follow-btn.following {
    background: var(--brand-soft);
    color: var(--text-primary);
  }

  .follow-btn:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .follow-btn:focus-visible {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .follow-btn:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .follow-until {
    flex: 0 1 160px;
  }
</style>
