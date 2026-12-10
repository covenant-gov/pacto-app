import { describe, expect, it } from 'vitest';
import { formatRequestPreviewContent } from './request-preview';

describe('formatRequestPreviewContent', () => {
  it('emits no live href or anchor for URLs and markdown links', () => {
    const cases = [
      'see https://evil.test now',
      '[hi](https://evil.test)',
      '<a href="https://evil.test">x</a>',
    ];
    for (const input of cases) {
      const html = formatRequestPreviewContent(input);
      expect(html).not.toMatch(/<a\b/i);
      expect(html).not.toMatch(/<[^>]+href\s*=/i);
    }
  });

  it('keeps plain text and line breaks', () => {
    expect(formatRequestPreviewContent('a\nb')).toBe('a<br>b');
    expect(formatRequestPreviewContent('a < b')).toBe('a &lt; b');
  });
});
