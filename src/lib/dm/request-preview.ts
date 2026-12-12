import { resolveDmMessagePresentation } from './resolve-dm-message-presentation';
import type { DmMessage } from '../../stores/dm';

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

/** Text-only request preview: no linkify, no live anchors. */
export function formatRequestPreviewContent(content: string): string {
  if (typeof content !== 'string' || content.length === 0) return '';
  return escapeHtml(content).replace(/\r\n|\r|\n/g, '<br>');
}

export type RequestPreviewKind = 'text' | 'hidden' | 'placeholder';

export function requestPreviewKind(msg: DmMessage): RequestPreviewKind {
  const presentation = resolveDmMessagePresentation(msg);
  if (presentation.kind === 'hidden' || presentation.kind === 'local-announcement') {
    return 'hidden';
  }
  if (presentation.kind !== 'plain') return 'placeholder';
  if (msg.attachments && msg.attachments.length > 0) return 'placeholder';
  return 'text';
}
