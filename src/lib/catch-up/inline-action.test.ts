import { describe, expect, it } from 'vitest';
import { classifyCatchUpInlineActions } from './inline-action';

function kinds(entry: { kind: string; sourceEventId?: string }) {
  return classifyCatchUpInlineActions(entry).map((button) => button.action.kind);
}

describe('classifyCatchUpInlineActions', () => {
  it('accepts a welcome and ignores review-only kinds', () => {
    expect(kinds({ kind: 'welcome' })).toEqual(['accept-invite']);
    expect(kinds({ kind: 'mention', sourceEventId: 'e1' })).toEqual([]);
    expect(kinds({ kind: 'direct_message', sourceEventId: 'e1' })).toEqual([]);
    expect(kinds({ kind: 'event_reminder', sourceEventId: 'e1:1' })).toEqual([]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-delay:crew_add:squad-1:0xabc' })).toEqual([]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'unknown' })).toEqual([]);
  });

  it('maps roster, join, vote, and execute ids', () => {
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'roster-key:squad-1' })).toEqual(['share-address']);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'join-request:evt-1' })).toEqual(['accept-join']);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-vote:treasury:squad-1:7' })).toEqual([
      'crew-vote',
      'crew-vote',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-vote:treasury-captain:squad-1:7' })).toEqual([
      'captain-vote',
      'captain-vote',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-vote:mutiny:squad-1:9' })).toEqual(['mutiny-vote']);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-vote:crew-offboard:squad-1:4' })).toEqual([
      'offboard-vote',
      'offboard-vote',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-execute:crew_add:squad-1:0xabc' })).toEqual([
      'mint-hat',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-execute:crew_remove:squad-1:0xabc' })).toEqual([
      'execute-remove-crew',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-execute:treasury:squad-1:1' })).toEqual([
      'execute-treasury',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-execute:mutiny:squad-1:9' })).toEqual([
      'execute-mutiny',
    ]);
    expect(kinds({ kind: 'action_prompt', sourceEventId: 'gov-execute:crew-offboard:squad-1:4' })).toEqual([
      'execute-offboard',
    ]);
  });

  it('keeps the parent id when it contains a colon', () => {
    const [yea] = classifyCatchUpInlineActions({
      kind: 'action_prompt',
      sourceEventId: 'gov-vote:treasury:squad:one:12',
    });
    expect(yea?.action).toEqual({
      kind: 'crew-vote',
      parentId: 'squad:one',
      proposalId: '12',
      support: true,
    });
  });
});
