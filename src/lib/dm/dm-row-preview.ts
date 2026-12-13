import { writable } from 'svelte/store';

export const DM_ROW_PREVIEW_CHARS = 80;

export const DM_ROW_PREVIEW_TOKENS = ['photo', 'file', 'gif', 'wallet'] as const;
export type DmRowPreviewToken = (typeof DM_ROW_PREVIEW_TOKENS)[number];

const TOKEN_KEYS: Record<DmRowPreviewToken, string> = {
  photo: 'messaging.dm.row.photo',
  file: 'messaging.dm.row.file',
  gif: 'messaging.dm.row.gif',
  wallet: 'messaging.dm.row.wallet',
};

export type DmRowPreviewRole = 'last' | 'request';

export type DmRowPreviewInput = {
  content?: string | null;
  attachments?: ReadonlyArray<{ extension?: string; url?: string }> | null;
  rumor_kind?: number | null;
};

export type DmRowTime =
  | { kind: 'now' }
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  | { kind: 'yesterday' }
  | { kind: 'date'; text: string };

/** One clock for every row. */
export const dmRowNow = writable(Date.now());

let clockStarted = false;

export function ensureDmRowClock(): void {
  if (clockStarted || typeof window === 'undefined') return;
  if (import.meta.env?.VITEST) return;
  clockStarted = true;
  window.setInterval(() => dmRowNow.set(Date.now()), 30_000);
}

export function dmRowTimeMs(at: number): number {
  if (at > 0 && at < 1_000_000_000_000) return at * 1000;
  return at;
}

export function formatDmRowTime(at: number, now: number, locale: string): DmRowTime {
  const atMs = dmRowTimeMs(at);
  const diff = now - atMs;
  if (diff < 60_000) return { kind: 'now' };
  if (diff < 3_600_000) return { kind: 'minutes', count: Math.floor(diff / 60_000) };
  if (diff < 86_400_000) return { kind: 'hours', count: Math.floor(diff / 3_600_000) };
  const atDay = new Date(atMs);
  const nowDay = new Date(now);
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  if (start(nowDay) - start(atDay) === 86_400_000) return { kind: 'yesterday' };
  return {
    kind: 'date',
    text: new Intl.DateTimeFormat(locale || undefined, { month: 'short', day: 'numeric' }).format(atDay),
  };
}

export function dmRowPreviewLabel(preview: string, translate: (key: string) => string): string {
  if ((DM_ROW_PREVIEW_TOKENS as readonly string[]).includes(preview)) {
    return translate(TOKEN_KEYS[preview as DmRowPreviewToken]);
  }
  return preview;
}

export function dmRowPreviewText(message: DmRowPreviewInput, role: DmRowPreviewRole): string | null {
  const attachment = message.attachments?.[0];
  if (attachment || message.rumor_kind === 15) {
    return attachmentToken(attachment?.extension ?? '', attachment?.url ?? '', message.content ?? '');
  }
  if (message.rumor_kind != null && message.rumor_kind !== 14) return null;
  return classifyText(message.content ?? '', role === 'last');
}

function attachmentToken(extension: string, url: string, content: string): string {
  const ext = extension.trim().replace(/^\./, '').toLowerCase();
  const hay = `${url} ${content}`.toLowerCase();
  if (ext === 'gif' || hay.includes('image/gif') || isKlipyUrl(hay)) return 'gif';
  if (['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'bmp'].includes(ext)) return 'photo';
  return 'file';
}

function isKlipyUrl(lower: string): boolean {
  return (
    lower.includes('://static.klipy.com') ||
    lower.includes('://static1.klipy.com') ||
    lower.includes('://static2.klipy.com')
  );
}

function classifyText(content: string, stripUrls: boolean): string | null {
  const trimmed = content.trim();
  if (!trimmed || trimmed === '[Decryption failed]') return null;
  if (trimmed.startsWith('{')) {
    try {
      const value = JSON.parse(trimmed) as Record<string, unknown>;
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        if (value.kind === 'pacto.mentions.envelope.v1') {
          const body = typeof value.body === 'string' ? value.body : '';
          if (body === trimmed) return null;
          return classifyText(body, stripUrls);
        }
        if (typeof value.type === 'string') {
          if (value.type === 'wallet_peer_info_remind' || value.type === 'wallet_tx_request_cancel') {
            return null;
          }
          if (value.type.startsWith('wallet_')) return 'wallet';
          return null;
        }
        if (typeof value.schema === 'string') return null;
      }
    } catch {
      /* plain text that starts with a brace */
    }
  }
  const text = (stripUrls ? stripUrlsAndCollapse(trimmed) : collapseWs(trimmed)).trim();
  if (!text) return null;
  return [...text].slice(0, DM_ROW_PREVIEW_CHARS).join('');
}

function collapseWs(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function stripUrlsAndCollapse(input: string): string {
  const withoutMarkdown = input.replace(/\[([^\]]+)\]\((https?:\/\/|www\.)[^)\s]+\)/g, '$1');
  const withoutUrls = withoutMarkdown.replace(/\b(?:https?:\/\/|www\.)\S+/g, ' ');
  return collapseWs(withoutUrls);
}
