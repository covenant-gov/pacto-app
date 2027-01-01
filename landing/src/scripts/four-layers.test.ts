import { describe, expect, it } from 'vitest';
import { getMessages } from '../i18n';
import {
  BEVEL_LABEL_Z,
  DEFAULT_CELL,
  HIT_INSET_U,
  HIT_INSET_V_FAR,
  HIT_INSET_V_NEAR,
  ISO_D,
  ISO_STEP,
  ISO_T,
  ISO_W,
  buildIsoSvg,
  countLayerCells,
} from './four-layers';

describe('four layers helpers', () => {
  it('defaults to the finance cell and keeps the slab geometry', () => {
    expect(DEFAULT_CELL).toBe('safe');
    expect(ISO_W).toBe(640);
    expect(ISO_D).toBe(280);
    expect(ISO_T).toBe(30);
    expect(ISO_STEP).toBe(176);
    expect(HIT_INSET_U).toBe(2);
    expect(HIT_INSET_V_NEAR).toBe(4);
    expect(HIT_INSET_V_FAR).toBe(2);
    expect(BEVEL_LABEL_Z).toBe(-20);
  });

  it('builds fifteen cells and draws bevel labels after cells', () => {
    const slabs = getMessages('en').home.layerSlabs;
    expect(countLayerCells(slabs)).toBe(15);
    const svg = buildIsoSvg(slabs, getMessages('en').home.layersStackAria);
    expect(svg.match(/data-cell="/g)?.length).toBe(15);
    expect(svg).toContain('data-cell="safe"');
    expect(svg).toContain('aria-pressed="true"');
    expect(svg).toContain('01 APP');
    expect(svg).toContain('04 DISTRIBUTED LEDGER');
    for (const slab of slabs) {
      const start = svg.indexOf(`data-layer="${slab.id}"`);
      const end = svg.indexOf('</g>', svg.indexOf('slab-label', start));
      const group = svg.slice(start, end);
      const lastCell = group.lastIndexOf('data-cell=');
      const bevel = group.indexOf('slab-label');
      expect(start).toBeGreaterThan(-1);
      expect(lastCell).toBeGreaterThan(-1);
      expect(bevel).toBeGreaterThan(lastCell);
    }
  });
});
