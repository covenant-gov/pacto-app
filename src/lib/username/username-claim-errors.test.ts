import { describe, expect, it } from 'vitest';
import { usernameClaimErrorMessage } from './username-claim-errors';

describe('usernameClaimErrorMessage', () => {
  it('points bundler config at Settings → EVM → Sponsored gas (Pimlico)', () => {
    expect(usernameClaimErrorMessage('{"code":"BUNDLER_CONFIG","message":"x"}')).toBe(
      'Sponsored gas is not configured. Add a Pimlico key in Settings → EVM → Sponsored gas (Pimlico).',
    );
  });
});
