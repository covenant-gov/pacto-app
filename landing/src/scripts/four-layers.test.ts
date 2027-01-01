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
  PHONE_DEFAULT_CELL,
  buildElevatorSvg,
  buildFloorSvg,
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

  it('defaults phone selection to squads', () => {
    expect(PHONE_DEFAULT_CELL).toBe('squads');
  });

  it('builds each phone floor with cells, bevel after cells, and selection', () => {
    const slabs = getMessages('en').home.layerSlabs;
    slabs.forEach((slab, index) => {
      const activeId = slab.cells[0].id;
      const svg = buildFloorSvg(slabs, index, `Floor ${index + 1} of 4`, activeId);
      expect(svg.match(/data-cell="/g)?.length).toBe(slab.cells.length);
      for (const cell of slab.cells) {
        expect(svg).toContain(`data-cell="${cell.id}"`);
      }
      expect(svg).toContain(`data-cell="${activeId}"`);
      expect(svg).toContain('aria-pressed="true"');
      expect(svg).toContain(slab.bevel);
      const lastCell = svg.lastIndexOf('data-cell=');
      const bevel = svg.indexOf('slab-label');
      expect(lastCell).toBeGreaterThan(-1);
      expect(bevel).toBeGreaterThan(lastCell);
    });
  });

  it('builds an elevator with four slabs', () => {
    const slabs = getMessages('en').home.layerSlabs;
    const svg = buildElevatorSvg(slabs, 0);
    expect(svg.match(/elev-slab/g)?.length).toBe(4);
    expect(svg).toContain('is-current');
    expect(svg).not.toContain('slab-label');
  });
});
