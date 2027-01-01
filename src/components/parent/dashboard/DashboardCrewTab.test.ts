import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

describe('DashboardCrewTab sponsored marks', () => {
  it('exposes localized sponsored yes/no as visually hidden text', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(join(here, 'DashboardCrewTab.svelte'), 'utf8');
    expect(source).toContain(`class="sr-only">{$t('governance.crew.sponsoredYes')}</span>`);
    expect(source).toContain(`class="sr-only">{$t('governance.crew.sponsoredNo')}</span>`);
    expect(source).toMatch(/aria-hidden="true">✓<\/span>/);
    expect(source).toMatch(/aria-hidden="true">✕<\/span>/);
    expect(source).not.toMatch(/roles-col-mark--yes"[^>]*aria-label=/);
    expect(source).not.toMatch(/roles-col-mark--no"[^>]*aria-label=/);
  });
});
