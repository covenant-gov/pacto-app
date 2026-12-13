import { describe, expect, it } from 'vitest';
import { pactoIdQrSvg } from './pacto-id-qr';
import { pactoIdUri } from './pacto-id';

describe('pactoIdUri', () => {
  it('trims and prefixes nostr:', () => {
    expect(pactoIdUri('  npub1abc  ')).toBe('nostr:npub1abc');
  });
});

describe('pactoIdQrSvg', () => {
  it('encodes nostr:npub and returns svg', () => {
    let seen = '';
    const svg = pactoIdQrSvg('npub1example', (data) => {
      seen = data;
      return '<svg></svg>';
    });
    expect(seen).toBe('nostr:npub1example');
    expect(svg.startsWith('<svg')).toBe(true);
  });

  it('default renderer returns an svg document', () => {
    const svg = pactoIdQrSvg('npub1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq');
    expect(svg.startsWith('<svg')).toBe(true);
    expect(svg).toContain('fill="#000000"');
    expect(svg).toContain('fill="#ffffff"');
  });
});
