/** In-place Catch up actions derived from kind and source id. Rows stay references only. */

export type CatchUpInlineAction =
  | { kind: 'accept-invite' }
  | { kind: 'share-address'; parentId: string }
  | { kind: 'crew-vote'; parentId: string; proposalId: string; support: boolean }
  | { kind: 'captain-vote'; parentId: string; proposalId: string; support: boolean }
  | { kind: 'mutiny-vote'; parentId: string; mutinyId: string }
  | { kind: 'offboard-vote'; parentId: string; offboardId: string; support: boolean }
  | { kind: 'mint-hat'; parentId: string; candidate: string }
  | { kind: 'execute-treasury'; parentId: string; proposalId: string }
  | { kind: 'execute-mutiny'; parentId: string; mutinyId: string }
  | { kind: 'execute-offboard'; parentId: string; offboardId: string }
  | { kind: 'execute-remove-crew'; parentId: string; crew: string }
  | { kind: 'accept-join'; eventId: string };

export type CatchUpInlineButton = {
  key: string;
  labelKey: string;
  primary: boolean;
  action: CatchUpInlineAction;
};

function pair(
  source: string,
  prefix: string,
): { parentId: string; id: string } | null {
  if (!source.startsWith(prefix)) return null;
  const rest = source.slice(prefix.length);
  const sep = rest.lastIndexOf(':');
  if (sep <= 0 || sep === rest.length - 1) return null;
  const parentId = rest.slice(0, sep).trim();
  const id = rest.slice(sep + 1).trim();
  if (!parentId || !id) return null;
  return { parentId, id };
}

function yeaNay(
  key: string,
  parentId: string,
  id: string,
  kind: 'crew-vote' | 'offboard-vote',
): CatchUpInlineButton[] {
  return [
    {
      key: `${key}-yea`,
      labelKey: 'governance.action.voteYea',
      primary: true,
      action:
        kind === 'crew-vote'
          ? { kind, parentId, proposalId: id, support: true }
          : { kind, parentId, offboardId: id, support: true },
    },
    {
      key: `${key}-nay`,
      labelKey: 'governance.action.voteNay',
      primary: false,
      action:
        kind === 'crew-vote'
          ? { kind, parentId, proposalId: id, support: false }
          : { kind, parentId, offboardId: id, support: false },
    },
  ];
}

/** Primary buttons for one entry. Empty means Open (and dismiss) only. */
export function classifyCatchUpInlineActions(entry: {
  kind: string;
  sourceEventId?: string;
}): CatchUpInlineButton[] {
  if (entry.kind === 'welcome') {
    return [
      {
        key: 'accept-invite',
        labelKey: 'messaging.inviteCard.accept',
        primary: true,
        action: { kind: 'accept-invite' },
      },
    ];
  }
  if (entry.kind !== 'action_prompt') return [];
  const source = entry.sourceEventId?.trim() ?? '';
  if (!source || source.startsWith('gov-delay:')) return [];

  if (source.startsWith('roster-key:')) {
    const parentId = source.slice('roster-key:'.length).trim();
    if (!parentId) return [];
    return [
      {
        key: 'share-address',
        labelKey: 'messaging.squadRosterKey.useDefault',
        primary: true,
        action: { kind: 'share-address', parentId },
      },
    ];
  }

  if (source.startsWith('join-request:')) {
    const eventId = source.slice('join-request:'.length).trim();
    if (!eventId) return [];
    return [
      {
        key: 'accept-join',
        labelKey: 'squad.joinRequests.accept',
        primary: true,
        action: { kind: 'accept-join', eventId },
      },
    ];
  }

  const captain = pair(source, 'gov-vote:treasury-captain:');
  if (captain) {
    return [
      {
        key: 'captain-yea',
        labelKey: 'governance.action.captainApprove',
        primary: true,
        action: {
          kind: 'captain-vote',
          parentId: captain.parentId,
          proposalId: captain.id,
          support: true,
        },
      },
      {
        key: 'captain-nay',
        labelKey: 'governance.action.captainVeto',
        primary: false,
        action: {
          kind: 'captain-vote',
          parentId: captain.parentId,
          proposalId: captain.id,
          support: false,
        },
      },
    ];
  }

  const crew = pair(source, 'gov-vote:treasury:');
  if (crew) return yeaNay('crew', crew.parentId, crew.id, 'crew-vote');

  const mutinyVote = pair(source, 'gov-vote:mutiny:');
  if (mutinyVote) {
    return [
      {
        key: 'mutiny-vote',
        labelKey: 'governance.action.castMutinyVote',
        primary: true,
        action: { kind: 'mutiny-vote', parentId: mutinyVote.parentId, mutinyId: mutinyVote.id },
      },
    ];
  }

  const offboardVote = pair(source, 'gov-vote:crew-offboard:');
  if (offboardVote) return yeaNay('offboard', offboardVote.parentId, offboardVote.id, 'offboard-vote');

  const mint = pair(source, 'gov-execute:crew_add:');
  if (mint) {
    return [
      {
        key: 'mint-hat',
        labelKey: 'notifications.catchup.action.mintHat',
        primary: true,
        action: { kind: 'mint-hat', parentId: mint.parentId, candidate: mint.id },
      },
    ];
  }

  const remove = pair(source, 'gov-execute:crew_remove:');
  if (remove) {
    return [
      {
        key: 'execute-remove',
        labelKey: 'governance.action.executeRemove',
        primary: true,
        action: { kind: 'execute-remove-crew', parentId: remove.parentId, crew: remove.id },
      },
    ];
  }

  const treasuryExec = pair(source, 'gov-execute:treasury:');
  if (treasuryExec) {
    return [
      {
        key: 'execute-treasury',
        labelKey: 'governance.action.execute',
        primary: true,
        action: {
          kind: 'execute-treasury',
          parentId: treasuryExec.parentId,
          proposalId: treasuryExec.id,
        },
      },
    ];
  }

  const mutinyExec = pair(source, 'gov-execute:mutiny:');
  if (mutinyExec) {
    return [
      {
        key: 'execute-mutiny',
        labelKey: 'governance.action.executeMutiny',
        primary: true,
        action: {
          kind: 'execute-mutiny',
          parentId: mutinyExec.parentId,
          mutinyId: mutinyExec.id,
        },
      },
    ];
  }

  const offboardExec = pair(source, 'gov-execute:crew-offboard:');
  if (offboardExec) {
    return [
      {
        key: 'execute-offboard',
        labelKey: 'governance.action.executeOffboard',
        primary: true,
        action: {
          kind: 'execute-offboard',
          parentId: offboardExec.parentId,
          offboardId: offboardExec.id,
        },
      },
    ];
  }

  return [];
}
