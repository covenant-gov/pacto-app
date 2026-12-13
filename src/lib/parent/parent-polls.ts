/**
 * Dashboard polls (per squad/network parent): list + tallies come from the Tauri SQLite replica
 * (`list_dashboard_polls`); localStorage here only stores the signed-in user’s last ballot
 * hint per poll (`getPollBallot` / `setPollBallot`).
 */

export type PollVoteMethod = 'single' | 'multi' | 'ranked';

export type ParentPollOption = {
  id: string;
  label: string;
  weight: number;
  supporters: number;
};

export type ParentPoll = {
  id: string;
  parentId: string;
  title: string;
  description: string;
  options: ParentPollOption[];
  createdAtMs: number;
  voteMethod: PollVoteMethod;
  /** Ranked only: `all` or top N. */
  rankLimit: 'all' | number | null;
  /** Multi only. Null means no cap. */
  maxSelections: number | null;
};

const STORAGE_VERSION = 'v1';
const BALLOT_VERSION = 'v2';

function key(viewerNpub: string, parentId: string): string {
  return `pacto_parent_polls_${STORAGE_VERSION}_${viewerNpub}_${parentId}`;
}

export function loadParentPolls(viewerNpub: string, parentId: string): ParentPoll[] {
  if (typeof localStorage === 'undefined' || !viewerNpub?.trim() || !parentId?.trim()) return [];
  try {
    const raw = localStorage.getItem(key(viewerNpub, parentId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(isParentPoll)
      .sort((a, b) => a.createdAtMs - b.createdAtMs);
  } catch {
    return [];
  }
}

export function saveParentPolls(viewerNpub: string, parentId: string, polls: ParentPoll[]): void {
  if (typeof localStorage === 'undefined' || !viewerNpub?.trim() || !parentId?.trim()) return;
  try {
    localStorage.setItem(key(viewerNpub, parentId), JSON.stringify(polls));
  } catch {
    /* ignore quota */
  }
}

export function addParentPoll(viewerNpub: string, parentId: string, poll: ParentPoll): void {
  const list = loadParentPolls(viewerNpub, parentId);
  list.push(poll);
  saveParentPolls(viewerNpub, parentId, list);
}

export function updateParentPoll(
  viewerNpub: string,
  parentId: string,
  pollId: string,
  updater: (p: ParentPoll) => ParentPoll
): void {
  const list = loadParentPolls(viewerNpub, parentId);
  const i = list.findIndex((p) => p.id === pollId);
  if (i < 0) return;
  list[i] = updater(list[i]);
  saveParentPolls(viewerNpub, parentId, list);
}

/** Stable token others can paste in chat: `dashboard-poll:<id>` */
export function pollReferenceToken(pollId: string): string {
  return `dashboard-poll:${pollId.trim()}`;
}

/** Standings order: weight, then label, then id. Ballot rows stay in create order. */
export function comparePollOptionsByStanding(a: ParentPollOption, b: ParentPollOption): number {
  if (b.weight !== a.weight) return b.weight - a.weight;
  const byLabel = a.label.localeCompare(b.label);
  if (byLabel !== 0) return byLabel;
  return a.id.localeCompare(b.id);
}

/** Rewrite assigned ranks as 1..m, dropping anything past `rankCap`. */
export function compactPollRanks(
  optionIds: string[],
  ranks: Record<string, string>,
  rankCap: number,
): Record<string, string> {
  if (rankCap < 1) return {};
  const order = new Map(optionIds.map((id, index) => [id, index]));
  const chosen = optionIds
    .filter((id) => {
      const rank = Number(ranks[id]);
      return Boolean(ranks[id]?.trim()) && Number.isInteger(rank) && rank >= 1;
    })
    .sort((a, b) => {
      const byRank = Number(ranks[a]) - Number(ranks[b]);
      if (byRank !== 0) return byRank;
      return (order.get(a) ?? 0) - (order.get(b) ?? 0);
    })
    .slice(0, rankCap);
  const out: Record<string, string> = {};
  chosen.forEach((id, index) => {
    out[id] = String(index + 1);
  });
  return out;
}

/** Blank plus 1..next. The next number appears only after the previous one is used. */
export function pollRankChoices(
  optionId: string,
  ranks: Record<string, string>,
  rankCap: number,
): number[] {
  if (rankCap < 1) return [];
  const others = Object.entries(ranks).filter(
    ([id, value]) => id !== optionId && value.trim(),
  ).length;
  const max = Math.min(rankCap, others + 1);
  return Array.from({ length: max }, (_, index) => index + 1);
}

export function isPollRankTaken(
  ranks: Record<string, string>,
  rank: number,
  exceptId: string,
): boolean {
  return Object.entries(ranks).some(([id, value]) => id !== exceptId && Number(value) === rank);
}

type BallotMap = Record<string, string[]>;

function ballotKey(viewerNpub: string, parentId: string): string {
  return `pacto_parent_poll_ballots_${BALLOT_VERSION}_${viewerNpub}_${parentId}`;
}

function legacyBallotKey(viewerNpub: string, parentId: string): string {
  return `pacto_parent_poll_ballots_v1_${viewerNpub}_${parentId}`;
}

function asIdList(value: unknown): string[] | null {
  if (typeof value === 'string' && value.trim()) return [value];
  if (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((id) => typeof id === 'string' && id.trim())
  ) {
    return value;
  }
  return null;
}

function parseBallotMap(raw: string): BallotMap {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const map: BallotMap = {};
  for (const [pollId, value] of Object.entries(parsed as Record<string, unknown>)) {
    const ids = asIdList(value);
    if (ids) map[pollId] = ids;
  }
  return map;
}

function loadBallots(viewerNpub: string, parentId: string): BallotMap {
  if (typeof localStorage === 'undefined' || !viewerNpub?.trim() || !parentId?.trim()) return {};
  try {
    const current = localStorage.getItem(ballotKey(viewerNpub, parentId));
    if (current) return parseBallotMap(current);
    const legacy = localStorage.getItem(legacyBallotKey(viewerNpub, parentId));
    if (!legacy) return {};
    return parseBallotMap(legacy);
  } catch {
    return {};
  }
}

function saveBallots(viewerNpub: string, parentId: string, map: BallotMap): void {
  if (typeof localStorage === 'undefined' || !viewerNpub?.trim() || !parentId?.trim()) return;
  try {
    localStorage.setItem(ballotKey(viewerNpub, parentId), JSON.stringify(map));
  } catch {
    /* ignore quota */
  }
}

export function getPollBallotMap(viewerNpub: string, parentId: string): BallotMap {
  const map = loadBallots(viewerNpub, parentId);
  const copy: BallotMap = {};
  for (const [pollId, ids] of Object.entries(map)) copy[pollId] = [...ids];
  return copy;
}

export function getPollBallot(viewerNpub: string, parentId: string, pollId: string): string[] | null {
  const ids = loadBallots(viewerNpub, parentId)[pollId];
  return ids ? [...ids] : null;
}

export function setPollBallot(
  viewerNpub: string,
  parentId: string,
  pollId: string,
  optionIds: string[]
): void {
  const map = loadBallots(viewerNpub, parentId);
  map[pollId] = [...optionIds];
  saveBallots(viewerNpub, parentId, map);
}

function isVoteMethod(value: unknown): value is PollVoteMethod {
  return value === 'single' || value === 'multi' || value === 'ranked';
}

function isParentPoll(x: unknown): x is ParentPoll {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.parentId !== 'string') return false;
  if (typeof o.title !== 'string' || typeof o.description !== 'string') return false;
  if (typeof o.createdAtMs !== 'number') return false;
  if (!isVoteMethod(o.voteMethod)) return false;
  if (o.rankLimit !== null && o.rankLimit !== 'all' && typeof o.rankLimit !== 'number') return false;
  if (o.maxSelections !== null && typeof o.maxSelections !== 'number') return false;
  if (!Array.isArray(o.options)) return false;
  for (const opt of o.options) {
    if (!opt || typeof opt !== 'object') return false;
    const op = opt as Record<string, unknown>;
    if (typeof op.id !== 'string' || typeof op.label !== 'string') return false;
    if (typeof op.weight !== 'number' || typeof op.supporters !== 'number') return false;
  }
  return true;
}
