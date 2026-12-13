<script lang="ts">
  import { t } from 'svelte-i18n';
  import {
    compactPollRanks,
    comparePollOptionsByStanding,
    isPollRankTaken,
    pollRankChoices,
    type ParentPoll,
  } from '../../lib/parent/parent-polls';

  interface Props {
    poll: ParentPoll;
    myBallot: string[] | null;
    sending: boolean;
    canVote: boolean;
    onCopyId: (id: string) => void;
    onCopyRef: (id: string) => void;
    onVote: (optionIds: string[]) => void;
  }

  let { poll, myBallot, sending, canVote, onCopyId, onCopyRef, onVote }: Props = $props();

  const standings = $derived([...poll.options].sort(comparePollOptionsByStanding));
  const totalWeight = $derived(poll.options.reduce((sum, opt) => sum + opt.weight, 0));
  const rankCap = $derived(
    poll.voteMethod !== 'ranked'
      ? 0
      : poll.rankLimit === 'all' || poll.rankLimit == null
        ? poll.options.length
        : poll.rankLimit
  );
  const methodLabel = $derived(
    poll.voteMethod === 'multi'
      ? $t('governance.polls.methodMulti')
      : poll.voteMethod === 'ranked'
        ? $t('governance.polls.methodRanked')
        : $t('governance.polls.methodSingle')
  );

  let selected = $state<string[]>([]);
  let ranks = $state<Record<string, string>>({});
  let syncedBallot = $state('');

  $effect(() => {
    const key = `${poll.id}:${(myBallot ?? []).join('\0')}`;
    if (key === syncedBallot) return;
    syncedBallot = key;
    selected = [...(myBallot ?? [])];
    const next: Record<string, string> = {};
    (myBallot ?? []).forEach((id, index) => {
      next[id] = String(index + 1);
    });
    ranks = next;
  });

  function pct(weight: number): number {
    if (totalWeight <= 0) return 0;
    return Math.round((weight / totalWeight) * 100);
  }

  function toggle(id: string) {
    if (selected.includes(id)) {
      selected = selected.filter((item) => item !== id);
      return;
    }
    const cap = poll.maxSelections ?? poll.options.length;
    if (selected.length >= cap) return;
    selected = [...selected, id];
  }

  function setRank(id: string, value: string) {
    const next = { ...ranks };
    if (!value) delete next[id];
    else next[id] = value;
    ranks = compactPollRanks(
      poll.options.map((option) => option.id),
      next,
      rankCap,
    );
  }

  function rankedIds(): string[] | null {
    const chosen: { id: string; rank: number }[] = [];
    for (const opt of poll.options) {
      const raw = ranks[opt.id];
      if (!raw) continue;
      const rank = Number(raw);
      if (!Number.isInteger(rank) || rank < 1 || rank > rankCap) return null;
      chosen.push({ id: opt.id, rank });
    }
    const full = poll.rankLimit === 'all' || poll.rankLimit == null;
    if (full) {
      if (chosen.length !== poll.options.length) return null;
    } else if (chosen.length < 1 || chosen.length > rankCap) {
      return null;
    }
    const used = new Set(chosen.map((item) => item.rank));
    for (let i = 1; i <= chosen.length; i += 1) {
      if (!used.has(i)) return null;
    }
    chosen.sort((a, b) => a.rank - b.rank);
    return chosen.map((item) => item.id);
  }

  const multiReady = $derived(selected.length > 0);
  const rankedReady = $derived(poll.voteMethod === 'ranked' && rankedIds() != null);
  const selectionCap = $derived(poll.maxSelections ?? poll.options.length);
</script>

<li class="dashboard-poll-card">
  <div class="dashboard-poll-id-row">
    <span class="dashboard-poll-id-label">{$t('governance.polls.pollId')}</span>
    <code class="dashboard-poll-id" title={poll.id}>{poll.id}</code>
    <div class="dashboard-poll-id-actions">
      <button type="button" class="btn-link dashboard-poll-copy" onclick={() => onCopyId(poll.id)}>
        {$t('governance.polls.copyId')}
      </button>
      <button type="button" class="btn-link dashboard-poll-copy" onclick={() => onCopyRef(poll.id)}>
        {$t('governance.polls.copyChatRef')}
      </button>
    </div>
  </div>
  <div class="dashboard-poll-heading">
    <h3 class="dashboard-poll-title">{poll.title}</h3>
    <span class="dashboard-poll-method">{methodLabel}</span>
  </div>
  {#if poll.description}
    <p class="dashboard-poll-desc">{poll.description}</p>
  {/if}

  {#if poll.voteMethod === 'single'}
    <div class="dashboard-poll-options" role="radiogroup" aria-label={poll.title}>
      {#each poll.options as opt (opt.id)}
        <label class="dashboard-poll-option">
          <input
            type="radio"
            name={`poll-${poll.id}`}
            value={opt.id}
            checked={myBallot?.[0] === opt.id}
            disabled={!canVote || sending}
            onchange={() => {
              if (myBallot?.[0] === opt.id) return;
              onVote([opt.id]);
            }}
          />
          <span class="dashboard-poll-option-label">{opt.label}</span>
        </label>
      {/each}
    </div>
  {:else if poll.voteMethod === 'multi'}
    <div class="dashboard-poll-options" role="group" aria-label={poll.title}>
      {#if poll.maxSelections}
        <span class="dashboard-poll-constraint">
          {$t('governance.polls.maxSelections', { values: { n: poll.maxSelections } })}
        </span>
      {/if}
      {#each poll.options as opt (opt.id)}
        <label class="dashboard-poll-option">
          <input
            type="checkbox"
            checked={selected.includes(opt.id)}
            disabled={!canVote || sending || (!selected.includes(opt.id) && selected.length >= selectionCap)}
            onchange={() => toggle(opt.id)}
          />
          <span class="dashboard-poll-option-label">{opt.label}</span>
        </label>
      {/each}
      <button
        type="button"
        class="dashboard-poll-submit"
        disabled={!canVote || sending || !multiReady}
        onclick={() => onVote([...selected])}
      >
        {sending ? $t('governance.polls.voteSending') : $t('governance.polls.submitBallot')}
      </button>
    </div>
  {:else}
    <div class="dashboard-poll-options" role="group" aria-label={poll.title}>
      <span class="dashboard-poll-constraint">{$t('governance.polls.rankLegend')}</span>
      {#each poll.options as opt (opt.id)}
        <label class="dashboard-poll-option">
          <select
            class="dashboard-poll-rank"
            aria-label={$t('governance.polls.rankAria', { values: { label: opt.label } })}
            value={ranks[opt.id] ?? ''}
            disabled={!canVote || sending}
            onchange={(event) => setRank(opt.id, event.currentTarget.value)}
          >
            <option value=""></option>
            {#each pollRankChoices(opt.id, ranks, rankCap) as rank (rank)}
              <option value={String(rank)} disabled={isPollRankTaken(ranks, rank, opt.id)}>{rank}</option>
            {/each}
          </select>
          <span class="dashboard-poll-option-label">{opt.label}</span>
        </label>
      {/each}
      <button
        type="button"
        class="dashboard-poll-submit"
        disabled={!canVote || sending || !rankedReady}
        onclick={() => {
          const ids = rankedIds();
          if (ids) onVote(ids);
        }}
      >
        {sending ? $t('governance.polls.voteSending') : $t('governance.polls.submitBallot')}
      </button>
    </div>
  {/if}

  <div class="dashboard-poll-standings" role="list" aria-label={$t('governance.polls.results')}>
    {#each standings as opt (opt.id)}
      <div class="dashboard-poll-option" role="listitem">
        <span class="dashboard-poll-option-label">{opt.label}</span>
        <span class="dashboard-poll-option-count">
          {$t('governance.polls.weightPct', { values: { weight: opt.weight, pct: pct(opt.weight) } })}
        </span>
        {#if poll.voteMethod === 'multi'}
          <span class="dashboard-poll-option-meta">
            {$t('governance.polls.supportersSelected', { values: { n: opt.supporters } })}
          </span>
        {:else if poll.voteMethod === 'ranked'}
          <span class="dashboard-poll-option-meta">
            {$t('governance.polls.supportersFirst', { values: { n: opt.supporters } })}
          </span>
        {/if}
      </div>
    {/each}
  </div>
</li>

<style>
  .dashboard-poll-card {
    border: 1px solid var(--border-subtle);
    border-radius: 8px;
    padding: 12px 14px;
    background: var(--bg-elevated);
  }

  .dashboard-poll-id-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  .dashboard-poll-id-label {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .dashboard-poll-id {
    font-size: 12px;
    word-break: break-all;
    flex: 1;
    min-width: 120px;
  }

  .dashboard-poll-id-actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }

  .dashboard-poll-copy {
    font-size: 12px;
  }

  .dashboard-poll-heading {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    margin-bottom: 6px;
  }

  .dashboard-poll-title {
    margin: 0;
    font-size: 16px;
  }

  .dashboard-poll-method {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: var(--text-secondary);
  }

  .dashboard-poll-desc {
    margin: 0 0 10px;
    font-size: 13px;
    color: var(--text-secondary);
  }

  .dashboard-poll-options,
  .dashboard-poll-standings {
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .dashboard-poll-standings {
    margin-top: 12px;
  }

  .dashboard-poll-constraint {
    font-size: 12px;
    color: var(--text-secondary);
  }

  .dashboard-poll-option {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 13px;
  }

  .dashboard-poll-option-label {
    flex: 1;
    min-width: 120px;
  }

  .dashboard-poll-option-count,
  .dashboard-poll-option-meta {
    color: var(--text-secondary);
    font-variant-numeric: tabular-nums;
  }

  .dashboard-poll-rank,
  .dashboard-poll-submit {
    padding: 6px 12px;
    border-radius: 6px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-panel);
    color: var(--text-primary);
    font-size: 12px;
  }

  .dashboard-poll-submit {
    align-self: flex-start;
    cursor: pointer;
  }

  .dashboard-poll-submit:hover:not(:disabled) {
    background: var(--bg-hover);
  }

  .dashboard-poll-submit:disabled {
    opacity: 0.55;
    cursor: default;
  }
</style>
