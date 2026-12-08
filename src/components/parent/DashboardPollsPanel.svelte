<script lang="ts">
  import { t } from 'svelte-i18n';
  import { get } from 'svelte/store';
  const tFn = get(t);
  import { tick } from 'svelte';
  import CreatePollModal from './CreatePollModal.svelte';
  import PollBallotCard from './PollBallotCard.svelte';
  import {
    dashboardPollReplicaNonceByParentId,
  } from '../../stores/app';
  import {
    listDashboardPolls,
    sendDashboardPollCreate,
    sendDashboardPollVote,
    type DashboardPollDto,
  } from '../../lib/api/nostr';
  import { showToast } from '../../stores/toast';
  import { currentUser } from '../../stores/auth-session';
  import { copyTextToClipboard } from '../../lib/wallet/clipboard-copy';
  import type { ParentPoll, PollVoteMethod } from '../../lib/parent/parent-polls';
  import { getPollBallotMap, pollReferenceToken, setPollBallot } from '../../lib/parent/parent-polls';
  import { getInvokeErrorMessage } from '../../lib/utils/tauri-errors';

  interface Props {
    /** Squad/network id (announcements MLS group id). */
    parentId: string;
    /** MLS group for poll create/vote rumors (`resolvePollsMlsGroupId` — announcements scope). */
    pollsMlsGroupId: string | null;
    /** Dashboard tab vs `#polls` channel chrome. */
    variant?: 'dashboard' | 'channel';
    /** When true in channel variant, fill the parent split pane instead of a fixed max height. */
    fillParent?: boolean;
  }

  let { parentId, pollsMlsGroupId, variant = 'dashboard', fillParent = false }: Props = $props();

  let showCreatePollModal = $state(false);
  let parentPollsList = $state<ParentPoll[]>([]);
  let pollsScrollEl = $state<HTMLDivElement | null>(null);
  let pollBallotRefresh = $state(0);
  let pollVoteSendingPollId = $state<string | null>(null);

  function voteMethodOf(raw: string): PollVoteMethod {
    if (raw === 'multi' || raw === 'ranked') return raw;
    return 'single';
  }

  function rankLimitOf(raw: DashboardPollDto['rank_limit']): 'all' | number | null {
    if (raw === 'all') return 'all';
    if (typeof raw === 'number' && Number.isInteger(raw)) return raw;
    if (typeof raw === 'string' && /^\d+$/.test(raw)) return Number(raw);
    return null;
  }

  function dashboardPollDtoToParentPoll(d: DashboardPollDto): ParentPoll {
    return {
      id: d.id,
      parentId: d.parent_id,
      title: d.title,
      description: d.description ?? '',
      createdAtMs: d.created_at_ms,
      voteMethod: voteMethodOf(d.vote_method),
      rankLimit: rankLimitOf(d.rank_limit),
      maxSelections: d.max_selections ?? null,
      options: d.options.map((o) => ({
        id: o.id,
        label: o.label,
        weight: Number(o.weight),
        supporters: Number(o.supporters),
      })),
    };
  }

  async function refreshDashboardPollsList(): Promise<void> {
    const pid = parentId?.trim();
    if (!pid) {
      parentPollsList = [];
      return;
    }
    try {
      const rows = await listDashboardPolls(pid);
      parentPollsList = rows.map(dashboardPollDtoToParentPoll);
    } catch {
      parentPollsList = [];
      showToast(tFn('governance.polls.errorLoad'));
    }
  }

  const viewerNpub = $derived($currentUser?.npub ?? '');

  const pollReplicaNonceForParent = $derived(
    parentId?.trim() ? ($dashboardPollReplicaNonceByParentId[parentId.trim()] ?? 0) : 0,
  );

  $effect(() => {
    if (!parentId?.trim()) return;
    void pollReplicaNonceForParent;
    void refreshDashboardPollsList();
  });

  const pollsFeedScrollKey = $derived(
    `${parentId ?? ''}:${parentPollsList.length}:${parentPollsList.at(-1)?.id ?? ''}`,
  );

  async function scrollPollsFeedToBottom() {
    await tick();
    const el = pollsScrollEl;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }

  $effect(() => {
    void pollsFeedScrollKey;
    void scrollPollsFeedToBottom();
  });

  const pollBallotMap = $derived.by(() => {
    void pollBallotRefresh;
    if (!viewerNpub || !parentId) return {} as Record<string, string[]>;
    return getPollBallotMap(viewerNpub, parentId);
  });

  function openCreatePollModal() {
    if (!viewerNpub?.trim()) {
      showToast(tFn('governance.polls.errorSignInCreate'));
      return;
    }
    if (!parentId?.trim()) {
      showToast(tFn('governance.polls.errorNotReady'));
      return;
    }
    showCreatePollModal = true;
  }

  function closeCreatePollModal() {
    showCreatePollModal = false;
  }

  async function handlePollCreated(poll: ParentPoll) {
    const gid = pollsMlsGroupId?.trim();
    if (!viewerNpub?.trim() || !parentId?.trim()) {
      const msg = tFn('governance.polls.errorSignInCreate');
      showToast(msg);
      throw new Error(msg);
    }
    if (!gid) {
      const msg =
        variant === 'channel'
          ? tFn('governance.polls.errorNoChannel')
          : tFn('governance.polls.errorNoChannelYet');
      showToast(msg);
      throw new Error(msg);
    }
    try {
      await sendDashboardPollCreate({
        mlsGroupId: gid,
        parentId: parentId.trim(),
        pollId: poll.id,
        title: poll.title,
        description: poll.description,
        options: poll.options.map((o) => ({ id: o.id, label: o.label })),
        voteMethod: poll.voteMethod,
        rankLimit: poll.rankLimit == null ? null : String(poll.rankLimit),
        maxSelections: poll.maxSelections,
      });
      await refreshDashboardPollsList();
      showToast(tFn('governance.polls.published'));
    } catch (e) {
      const msg = getInvokeErrorMessage(e, tFn('governance.polls.errorPublish'));
      showToast(msg);
      throw new Error(msg, { cause: e });
    }
  }

  async function castPollVote(pollId: string, optionIds: string[]) {
    if (!viewerNpub?.trim() || !parentId?.trim()) {
      showToast(tFn('governance.polls.errorSignInVote'));
      return;
    }
    const gid = pollsMlsGroupId?.trim();
    if (!gid) {
      showToast(tFn('governance.polls.errorNoChannel'));
      return;
    }
    if (pollVoteSendingPollId === pollId) return;
    pollVoteSendingPollId = pollId;
    try {
      try {
        await sendDashboardPollVote({
          mlsGroupId: gid,
          parentId: parentId.trim(),
          pollId,
          optionIds,
        });
      } catch (e) {
        showToast(getInvokeErrorMessage(e, tFn('governance.polls.errorBallot')));
        return;
      }
      setPollBallot(viewerNpub, parentId, pollId, optionIds);
      try {
        await refreshDashboardPollsList();
        pollBallotRefresh++;
      } catch (e) {
        showToast(getInvokeErrorMessage(e, tFn('governance.polls.errorLoad')));
      }
    } finally {
      pollVoteSendingPollId = null;
    }
  }

  async function copyPollIdToClipboard(id: string) {
    const ok = await copyTextToClipboard(id);
    showToast(ok ? tFn('governance.polls.copiedId') : tFn('governance.polls.copyFailed'));
  }

  async function copyPollChatReference(id: string) {
    const ok = await copyTextToClipboard(pollReferenceToken(id));
    showToast(ok ? tFn('governance.polls.copiedChatRef') : tFn('governance.polls.copyFailed'));
  }

</script>

<div
  class="dashboard-polls-shell"
  class:dashboard-polls-shell--channel={variant === 'channel'}
  class:dashboard-polls-shell--channel-fill={variant === 'channel' && fillParent}
>
  <div class="dashboard-polls-toolbar">
    <button type="button" class="btn-primary dashboard-polls-create-btn" onclick={openCreatePollModal}>
      {$t('governance.polls.create')}
    </button>
  </div>
  <div class="dashboard-polls-scroll" bind:this={pollsScrollEl} role="feed" aria-label={$t('governance.polls.ariaLabel')}>
    <div class="dashboard-polls-scroll-inner">
      {#if !parentId?.trim()}
        <p class="dashboard-placeholder-text muted dashboard-polls-feed-msg">{$t('governance.polls.loading')}</p>
      {:else}
        {#if !viewerNpub?.trim()}
          <p class="dashboard-placeholder-text muted dashboard-polls-feed-msg">
            {$t('governance.polls.signInHint')}{#if variant === 'channel'} {$t('governance.polls.tallyChannelHint')}{/if}
          </p>
        {/if}
        {#if parentPollsList.length === 0}
          {#if viewerNpub?.trim()}
            <p class="dashboard-placeholder-text muted dashboard-polls-feed-msg">
              {$t('governance.polls.empty')}
            </p>
          {/if}
        {:else}
          <ul class="dashboard-polls-list" role="list">
            {#each parentPollsList as poll (poll.id)}
              <PollBallotCard
                {poll}
                myBallot={pollBallotMap[poll.id] ?? null}
                sending={pollVoteSendingPollId === poll.id}
                canVote={Boolean(viewerNpub?.trim())}
                onCopyId={copyPollIdToClipboard}
                onCopyRef={copyPollChatReference}
                onVote={(optionIds) => castPollVote(poll.id, optionIds)}
              />
            {/each}
          </ul>
        {/if}
      {/if}
    </div>
  </div>
</div>

{#if showCreatePollModal && parentId}
  <CreatePollModal
    open={showCreatePollModal}
    parentId={parentId}
    onClose={closeCreatePollModal}
    onCreate={handlePollCreated}
  />
{/if}

<style>
  .dashboard-polls-shell {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    padding: 0 16px 16px;
  }

  .dashboard-polls-shell--channel {
    flex: 0 1 auto;
    max-height: min(42vh, 360px);
    padding: 8px 12px 12px;
    border-bottom: 1px solid var(--border-subtle);
  }

  .dashboard-polls-shell--channel-fill {
    flex: 1;
    min-height: 0;
    max-height: none;
    border-bottom: none;
    padding: 8px 12px 12px;
  }

  .dashboard-polls-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .dashboard-polls-scroll-inner {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-bottom: 8px;
    box-sizing: border-box;
  }

  .dashboard-polls-feed-msg {
    margin: 0;
    padding: 8px 0;
  }

  .dashboard-polls-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .dashboard-polls-toolbar {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
    padding-bottom: 8px;
    flex-shrink: 0;
  }

  .dashboard-polls-create-btn {
    padding: 6px 12px;
    font-size: 0.875rem;
    flex-shrink: 0;
  }

  .dashboard-placeholder-text {
    font-size: 13px;
    line-height: 1.45;
  }

  .muted {
    color: var(--text-secondary);
  }
</style>
