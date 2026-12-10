<script lang="ts">
  import { t } from 'svelte-i18n';
  import type { CommonsBroadcastDto } from '../../lib/commons/types';
  import { commonsSlotOf } from '../../lib/commons/types';
  import {
    broadcastRingProgress,
    jitterRemainingMinutes,
  } from '../../lib/commons/commons-live-square';
  import { profiles } from '../../stores/profiles';
  import { getProfileAvatarSrc } from '../../lib/utils/profile';

  interface Props {
    broadcasts: CommonsBroadcastDto[];
    focusedEventId?: string | null;
    onSelect?: (broadcast: CommonsBroadcastDto) => void;
  }

  let { broadcasts, focusedEventId = null, onSelect = () => {} }: Props = $props();

  function labelFor(broadcast: CommonsBroadcastDto): string {
    if (broadcast.subject === 'squad') {
      const name = broadcast.squadName?.trim() || $t('commons.card.squadDefault');
      if (commonsSlotOf(broadcast) === 'recruiting') {
        return $t('commons.liveSquare.hereNowRecruitingAria', { values: { name } });
      }
      return $t('commons.liveSquare.hereNowSquadAria', { values: { name } });
    }
    const profile = $profiles[broadcast.authorNpub];
    const name =
      profile?.display_name || profile?.name || broadcast.authorNpub.slice(0, 12);
    return $t('commons.liveSquare.hereNowUserAria', { values: { name } });
  }

  function avatarFor(broadcast: CommonsBroadcastDto): string | null {
    if (broadcast.subject === 'squad') {
      return broadcast.squadIconUrl?.trim() || null;
    }
    return getProfileAvatarSrc($profiles[broadcast.authorNpub]);
  }

  function remainingLabel(broadcast: CommonsBroadcastDto): string {
    const ms = broadcast.expiresAt * 1000 - Date.now();
    if (ms <= 0) return $t('commons.duration.expired');
    const totalMinutes = Math.floor(ms / 60000);
    if (totalMinutes < 60) {
      const jittered = jitterRemainingMinutes(broadcast.eventId, Math.max(totalMinutes, 1));
      return $t('commons.duration.minutesLeft', { values: { minutes: jittered } });
    }
    const h = Math.floor(totalMinutes / 60);
    if (h < 24) return $t('commons.duration.hoursLeft', { values: { hours: h } });
    return $t('commons.duration.daysLeft', { values: { days: Math.floor(h / 24) } });
  }
</script>

<section class="here-now" aria-labelledby="here-now-heading">
  <h2 id="here-now-heading" class="here-now-title">{$t('commons.liveSquare.hereNow')}</h2>
  {#if broadcasts.length === 0}
    <p class="here-now-empty muted" role="status">{$t('commons.liveSquare.hereNowEmpty')}</p>
  {:else}
    <ul class="here-now-list" role="list">
      {#each broadcasts as broadcast (broadcast.eventId)}
        {@const progress = broadcastRingProgress(broadcast)}
        {@const deg = Math.round(progress * 360)}
        {@const src = avatarFor(broadcast)}
        <li>
          <button
            type="button"
            class="here-now-ring"
            class:focused={focusedEventId === broadcast.eventId}
            style={`--ring-deg: ${deg}deg`}
            aria-label={`${labelFor(broadcast)}. ${remainingLabel(broadcast)}`}
            title={remainingLabel(broadcast)}
            onclick={() => onSelect(broadcast)}
          >
            <span class="here-now-avatar" aria-hidden="true">
              {#if src}
                <img src={src} alt="" />
              {:else}
                <span class="here-now-fallback">{(broadcast.squadName ?? broadcast.authorNpub).slice(0, 1).toUpperCase()}</span>
              {/if}
            </span>
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .here-now {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .here-now-title {
    margin: 0;
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }

  .here-now-empty {
    margin: 0;
    font-size: 0.8125rem;
  }

  .here-now-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    gap: 10px;
    overflow-x: auto;
    padding-bottom: 4px;
  }

  .here-now-ring {
    --ring-deg: 360deg;
    position: relative;
    width: 56px;
    height: 56px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: conic-gradient(
      var(--brand) 0deg var(--ring-deg),
      var(--border-subtle) var(--ring-deg) 360deg
    );
    cursor: pointer;
    flex-shrink: 0;
  }

  .here-now-ring::before {
    content: '';
    position: absolute;
    inset: 3px;
    border-radius: 50%;
    background: var(--bg-panel);
  }

  .here-now-ring.focused {
    outline: 2px solid var(--brand);
    outline-offset: 2px;
  }

  .here-now-avatar {
    position: absolute;
    inset: 5px;
    border-radius: 50%;
    overflow: hidden;
    display: grid;
    place-items: center;
    background: var(--bg-elevated);
  }

  .here-now-avatar img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .here-now-fallback {
    font-size: 0.875rem;
    font-weight: 700;
    color: var(--text-secondary);
  }

  .muted {
    color: var(--text-muted);
  }
</style>
