export const COMMONS_NEW_TAG = 'new';
export const RESERVED_COMMONS_TAGS: readonly string[] = [COMMONS_NEW_TAG];
export const COMMONS_MAX_AUTHOR_TAGS = 5;

const LETTER = /\p{L}/u;
const TAG_CHAR = /^[\p{L}\p{Nd}_]$/u;

const LETTER_SCRIPTS = [
  'Latin',
  'Cyrillic',
  'Greek',
  'Arabic',
  'Hebrew',
  'Han',
  'Hiragana',
  'Katakana',
  'Hangul',
  'Devanagari',
  'Thai',
  'Armenian',
  'Georgian',
  'Ethiopic',
  'Bengali',
  'Gurmukhi',
  'Gujarati',
  'Oriya',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Sinhala',
  'Lao',
  'Tibetan',
  'Myanmar',
  'Khmer',
  'Mongolian',
] as const;

const SCRIPT_RES = LETTER_SCRIPTS.map(
  (name) => [name, new RegExp(`^\\p{Script=${name}}$`, 'u')] as const
);

function letterScript(ch: string): string | null {
  if (!LETTER.test(ch)) return null;
  for (const [name, re] of SCRIPT_RES) {
    if (re.test(ch)) return name;
  }
  return 'Other';
}

function hasMixedScripts(value: string): boolean {
  let found: string | null = null;
  for (const ch of value) {
    const script = letterScript(ch);
    if (!script) continue;
    if (found === null) found = script;
    else if (found !== script) return true;
  }
  return false;
}

export function normalizeCommonsTag(raw: string): string | null {
  const stripped = raw.trim().replace(/^#+/, '');
  if (!stripped) return null;
  const t = stripped.normalize('NFKC').toLowerCase();
  const scalars = [...t];
  if (scalars.length === 0 || scalars.length > 32) return null;
  for (const ch of t) {
    if (!TAG_CHAR.test(ch)) return null;
  }
  if (hasMixedScripts(t)) return null;
  return t;
}

export function isReservedCommonsTag(raw: string): boolean {
  const t = normalizeCommonsTag(raw);
  return t !== null && RESERVED_COMMONS_TAGS.includes(t);
}

/** Unique author-selectable tags, 1–5. Reserved tags (e.g. `#new`) are rejected. */
export function normalizeCommonsTags(raw: string[]): string[] | null {
  if (raw.length === 0 || raw.length > COMMONS_MAX_AUTHOR_TAGS) return null;
  const out: string[] = [];
  for (const item of raw) {
    const t = normalizeCommonsTag(item);
    if (!t || RESERVED_COMMONS_TAGS.includes(t)) return null;
    if (!out.includes(t)) out.push(t);
  }
  if (out.length === 0 || out.length > COMMONS_MAX_AUTHOR_TAGS) return null;
  return out;
}

/** Squad broadcasts use the same 1–5 author-tag rule as personal broadcasts. */
export function normalizeSquadBroadcastTags(raw: string[]): string[] | null {
  return normalizeCommonsTags(raw);
}
