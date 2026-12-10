import { describe, expect, it } from 'vitest';
import {
  dmRowPreviewLabel,
  dmRowPreviewText,
  formatDmRowTime,
} from './dm-row-preview';

const labels: Record<string, string> = {
  'messaging.dm.row.photo': 'Photo',
  'messaging.dm.row.file': 'File',
  'messaging.dm.row.gif': 'GIF',
  'messaging.dm.row.wallet': 'Wallet request',
};

describe('dmRowPreviewText', () => {
  it('maps media and wallet cards to tokens and strips friend urls', () => {
    expect(dmRowPreviewText({ content: 'see https://example.com/a later', attachments: [] }, 'last')).toBe(
      'see later',
    );
    expect(
      dmRowPreviewText(
        { content: 'https://static.klipy.com/hd.gif', attachments: [{ extension: 'gif', url: 'https://static.klipy.com/hd.gif' }] },
        'last',
      ),
    ).toBe('gif');
    expect(dmRowPreviewText({ content: 'cap', attachments: [{ extension: 'png' }] }, 'last')).toBe('photo');
    expect(dmRowPreviewText({ content: 'cap', attachments: [{ extension: 'pdf' }] }, 'last')).toBe('file');
    expect(
      dmRowPreviewText(
        { content: '{"version":1,"type":"wallet_tx_announcement","request_id":"r"}' },
        'last',
      ),
    ).toBe('wallet');
    expect(
      dmRowPreviewText({ content: '{"version":1,"type":"wallet_peer_info_remind","request_id":"r"}' }, 'last'),
    ).toBeNull();
  });

  it('keeps a request url as text', () => {
    expect(dmRowPreviewText({ content: 'see https://example.com/a' }, 'request')).toBe(
      'see https://example.com/a',
    );
  });
});

describe('dmRowPreviewLabel', () => {
  it('translates tokens and leaves plain text', () => {
    const t = (key: string) => labels[key] ?? key;
    expect(dmRowPreviewLabel('photo', t)).toBe('Photo');
    expect(dmRowPreviewLabel('wallet', t)).toBe('Wallet request');
    expect(dmRowPreviewLabel('hello', t)).toBe('hello');
  });
});

describe('formatDmRowTime', () => {
  const now = Date.UTC(2026, 5, 15, 15, 0, 0);

  it('buckets now, minutes, hours, yesterday, and a date', () => {
    expect(formatDmRowTime(now - 10_000, now, 'en').kind).toBe('now');
    expect(formatDmRowTime(now - 5 * 60_000, now, 'en')).toEqual({ kind: 'minutes', count: 5 });
    expect(formatDmRowTime(now - 3 * 3_600_000, now, 'en')).toEqual({ kind: 'hours', count: 3 });
    expect(formatDmRowTime(now - 24 * 3_600_000, now, 'en').kind).toBe('yesterday');
    const older = formatDmRowTime(now - 3 * 24 * 3_600_000, now, 'en');
    expect(older.kind).toBe('date');
  });
});
