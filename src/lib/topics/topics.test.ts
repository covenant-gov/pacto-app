import { describe, expect, it } from 'vitest';
import { DEFAULT_TOPIC_ICON } from './topics';

describe('DEFAULT_TOPIC_ICON', () => {
  it('is hash', () => {
    expect(DEFAULT_TOPIC_ICON).toBe('hash');
  });
});
