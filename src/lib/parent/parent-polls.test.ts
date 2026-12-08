import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  loadParentPolls,
  saveParentPolls,
  addParentPoll,
  updateParentPoll,
  pollReferenceToken,
  getPollBallotMap,
  getPollBallot,
  setPollBallot,
  compactPollRanks,
  comparePollOptionsByStanding,
  isPollRankTaken,
  pollRankChoices,
  type ParentPoll,
  type ParentPollOption,
} from './parent-polls';

describe('parent-polls', () => {
  const viewerNpub = 'npub1test';
  const parentId = 'parent-1';
  const store = new Map<string, string>();

  const poll: ParentPoll = {
    id: 'poll-1',
    parentId,
    title: 'T',
    description: 'D',
    options: [
      { id: 'opt-1', label: 'A', weight: 0, supporters: 0 },
      { id: 'opt-2', label: 'B', weight: 3, supporters: 3 },
    ],
    createdAtMs: 1000,
    voteMethod: 'single',
    rankLimit: null,
    maxSelections: null,
  };

  const poll2: ParentPoll = {
    id: 'poll-2',
    parentId,
    title: 'T2',
    description: 'D2',
    options: [{ id: 'opt-3', label: 'C', weight: 1, supporters: 1 }],
    createdAtMs: 500,
    voteMethod: 'multi',
    rankLimit: null,
    maxSelections: 2,
  };

  beforeEach(() => {
    store.clear();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size;
      },
    } as Storage;
  });

  afterEach(() => {
    delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
  });

  it('round-trips polls through localStorage', () => {
    saveParentPolls(viewerNpub, parentId, [poll, poll2]);
    const loaded = loadParentPolls(viewerNpub, parentId);
    expect(loaded).toEqual([poll2, poll]);
  });

  it('adds a poll to the stored list', () => {
    addParentPoll(viewerNpub, parentId, poll);
    addParentPoll(viewerNpub, parentId, poll2);
    expect(loadParentPolls(viewerNpub, parentId)).toEqual([poll2, poll]);
  });

  it('updates a poll by id', () => {
    saveParentPolls(viewerNpub, parentId, [poll]);
    updateParentPoll(viewerNpub, parentId, 'poll-1', (p) => ({
      ...p,
      title: 'Updated',
      options: [{ id: 'opt-1', label: 'A', weight: 10, supporters: 10 }],
    }));
    const loaded = loadParentPolls(viewerNpub, parentId)[0];
    expect(loaded?.title).toBe('Updated');
    expect(loaded?.options).toEqual([{ id: 'opt-1', label: 'A', weight: 10, supporters: 10 }]);
  });

  it('ignores updates when poll id is missing', () => {
    saveParentPolls(viewerNpub, parentId, [poll]);
    updateParentPoll(viewerNpub, parentId, 'missing', (p) => ({ ...p, title: 'X' }));
    expect(loadParentPolls(viewerNpub, parentId)[0]?.title).toBe('T');
  });

  it('returns a stable poll reference token', () => {
    expect(pollReferenceToken('poll-1')).toBe('dashboard-poll:poll-1');
    expect(pollReferenceToken('  poll-1  ')).toBe('dashboard-poll:poll-1');
  });

  it('returns empty array when localStorage is missing', () => {
    delete (globalThis as unknown as { localStorage?: Storage }).localStorage;
    expect(loadParentPolls(viewerNpub, parentId)).toEqual([]);
  });

  it('returns empty array for malformed JSON', () => {
    store.set(
      `pacto_parent_polls_v1_${viewerNpub}_${parentId}`,
      'not json'
    );
    expect(loadParentPolls(viewerNpub, parentId)).toEqual([]);
  });

  it('filters invalid poll entries while keeping valid ones', () => {
    store.set(
      `pacto_parent_polls_v1_${viewerNpub}_${parentId}`,
      JSON.stringify([poll, { id: 'bad' }, null])
    );
    const loaded = loadParentPolls(viewerNpub, parentId);
    expect(loaded).toEqual([poll]);
  });

  it('returns empty array for non-array JSON', () => {
    store.set(
      `pacto_parent_polls_v1_${viewerNpub}_${parentId}`,
      JSON.stringify({ foo: 'bar' })
    );
    expect(loadParentPolls(viewerNpub, parentId)).toEqual([]);
  });

  it('ignores localStorage quota errors when saving polls', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => saveParentPolls(viewerNpub, parentId, [poll])).not.toThrow();
  });

  it('round-trips ballots', () => {
    setPollBallot(viewerNpub, parentId, 'poll-1', ['opt-1']);
    setPollBallot(viewerNpub, parentId, 'poll-2', ['opt-3', 'opt-1']);
    expect(getPollBallot(viewerNpub, parentId, 'poll-1')).toEqual(['opt-1']);
    expect(getPollBallot(viewerNpub, parentId, 'poll-2')).toEqual(['opt-3', 'opt-1']);
    expect(getPollBallotMap(viewerNpub, parentId)).toEqual({
      'poll-1': ['opt-1'],
      'poll-2': ['opt-3', 'opt-1'],
    });
  });

  it('reads a v1 single option id as a one-element ballot', () => {
    store.set(
      `pacto_parent_poll_ballots_v1_${viewerNpub}_${parentId}`,
      JSON.stringify({ 'poll-1': 'opt-1', 'poll-2': 123 })
    );
    expect(getPollBallot(viewerNpub, parentId, 'poll-1')).toEqual(['opt-1']);
    expect(getPollBallotMap(viewerNpub, parentId)).toEqual({ 'poll-1': ['opt-1'] });
  });

  it('returns null for missing ballot', () => {
    expect(getPollBallot(viewerNpub, parentId, 'unknown')).toBeNull();
  });

  it('ignores ballot writes when keys are missing', () => {
    setPollBallot('', parentId, 'poll-1', ['opt-1']);
    expect(getPollBallot('', parentId, 'poll-1')).toBeNull();
  });

  it('ignores malformed ballot JSON', () => {
    store.set(
      `pacto_parent_poll_ballots_v2_${viewerNpub}_${parentId}`,
      'not json'
    );
    expect(getPollBallotMap(viewerNpub, parentId)).toEqual({});
  });

  it('ignores localStorage quota errors when saving ballots', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(() => setPollBallot(viewerNpub, parentId, 'poll-1', ['opt-1'])).not.toThrow();
  });

  it('filters non-string ballot values', () => {
    store.set(
      `pacto_parent_poll_ballots_v2_${viewerNpub}_${parentId}`,
      JSON.stringify({ 'poll-1': ['opt-1'], 'poll-2': 123 })
    );
    expect(getPollBallotMap(viewerNpub, parentId)).toEqual({ 'poll-1': ['opt-1'] });
  });

  it('compacts ranks into a dense prefix and honors the cap', () => {
    const ids = ['a', 'b', 'c'];
    expect(compactPollRanks(ids, { a: '3' }, 3)).toEqual({ a: '1' });
    expect(compactPollRanks(ids, { a: '1', c: '3' }, 3)).toEqual({ a: '1', c: '2' });
    expect(compactPollRanks(ids, { a: '2', c: '3' }, 3)).toEqual({ a: '1', c: '2' });
    expect(compactPollRanks(ids, { a: '1', b: '2', c: '3' }, 2)).toEqual({ a: '1', b: '2' });
    expect(compactPollRanks(ids, { a: '' }, 3)).toEqual({});
  });

  it('offers only the next rank', () => {
    expect(pollRankChoices('a', {}, 3)).toEqual([1]);
    expect(pollRankChoices('b', { a: '1' }, 3)).toEqual([1, 2]);
    expect(pollRankChoices('c', { a: '1', b: '2' }, 2)).toEqual([1, 2]);
    expect(isPollRankTaken({ a: '1', b: '2' }, 1, 'b')).toBe(true);
    expect(isPollRankTaken({ a: '1', b: '2' }, 2, 'b')).toBe(false);
  });

  it('sorts standings by weight, then label, then id', () => {
    const alpha: ParentPollOption = { id: 'a', label: 'Alpha', weight: 1, supporters: 1 };
    const beta: ParentPollOption = { id: 'b', label: 'Beta', weight: 2, supporters: 2 };
    const betaLater: ParentPollOption = { id: 'c', label: 'Beta', weight: 2, supporters: 2 };
    expect(comparePollOptionsByStanding(beta, alpha)).toBeLessThan(0);
    expect(comparePollOptionsByStanding(alpha, beta)).toBeGreaterThan(0);
    expect(comparePollOptionsByStanding(beta, betaLater)).toBeLessThan(0);
    expect(
      [alpha, betaLater, beta].sort(comparePollOptionsByStanding).map((option) => option.id),
    ).toEqual(['b', 'c', 'a']);
  });
});
