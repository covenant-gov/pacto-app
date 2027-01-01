import type { LayerCellCopy, LayerSlabCopy } from '../i18n/types';

export const DEFAULT_CELL = 'safe';
export const ISO_W = 640;
export const ISO_D = 280;
export const ISO_T = 30;
export const ISO_STEP = 176;
export const HIT_INSET_U = 2;
export const HIT_INSET_V_NEAR = 4;
export const HIT_INSET_V_FAR = 2;
export const BEVEL_LABEL_Z = -ISO_T + 10;

const KX = 0.86;
const KY = 0.27;
const MX = 0.5;
const MY = 0.34;

export const LAYER_ICONS: Record<string, string> = {
  chat: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6A1.5 1.5 0 0 1 14.5 13H9l-3.5 3v-3H5.5A1.5 1.5 0 0 1 4 11.5z"/>',
  vote: '<rect x="3.5" y="3.5" width="13" height="13" rx="1"/><path d="M6.5 10.2l2.4 2.4 4.8-5"/>',
  vault: '<rect x="3.5" y="4.5" width="13" height="11" rx="1"/><circle cx="10" cy="10" r="2.4"/>',
  shield: '<path d="M10 3l6 2.5v4.8c0 3.4-2.5 5.8-6 6.7-3.5-.9-6-3.3-6-6.7V5.5z"/>',
  lock: '<rect x="4.5" y="9" width="11" height="7.5" rx="1"/><path d="M7 9V6.8a3 3 0 0 1 6 0V9"/>',
  key: '<circle cx="7" cy="10" r="3"/><path d="M10 10h6.5M14 10v2.5M16.5 10v2"/>',
  cpu: '<rect x="6" y="6" width="8" height="8" rx="1"/><path d="M8 3.5V6M12 3.5V6M8 14v2.5M12 14v2.5M3.5 8H6M3.5 12H6M14 8h2.5M14 12h2.5"/>',
  nodes:
    '<circle cx="5" cy="10" r="2"/><circle cx="15" cy="5.5" r="2"/><circle cx="15" cy="14.5" r="2"/><path d="M6.8 9.1l6.4-2.8M6.8 10.9l6.4 2.8"/>',
  mail: '<rect x="3.5" y="5" width="13" height="10" rx="1"/><path d="M4 6l6 4.8L16 6"/>',
  onion: '<circle cx="10" cy="10" r="6.5"/><circle cx="10" cy="10" r="3.8"/><circle cx="10" cy="10" r="1.4"/>',
  broadcast:
    '<circle cx="10" cy="10" r="1.6"/><path d="M6.8 6.8a4.5 4.5 0 0 0 0 6.4M13.2 6.8a4.5 4.5 0 0 1 0 6.4M4.4 4.4a8 8 0 0 0 0 11.2M15.6 4.4a8 8 0 0 1 0 11.2"/>',
  scale: '<path d="M10 4v12M5 16h10M4.5 7h11M6.5 7L4.5 11h4zM13.5 7l-2 4h4z"/>',
  bank: '<path d="M3.5 8h13L10 4zM5 8v6M8.3 8v6M11.7 8v6M15 8v6M3.5 15.5h13"/>',
  link: '<path d="M8.5 11.5l3-3M7 13.5l-1.5 1.5a2.5 2.5 0 0 1-3.5-3.5L3.5 10M13 6.5l1.5-1.5a2.5 2.5 0 0 1 3.5 3.5L16.5 10"/>',
  zap: '<path d="M11 3L5.5 11h4.2L9 17l5.5-8h-4.2z"/>',
};

export type FourLayersPayload = {
  aria: string;
  dtDoes: string;
  dtProtects: string;
  dtHidesNot: string;
  slabs: LayerSlabCopy[];
};

function project(u: number, v: number, z: number, dy: number): [number, number] {
  return [u * KX + v * MX, u * KY - v * MY - z + dy];
}

function points(list: Array<[number, number]>): string {
  return list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
}

export function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}

export function cellAriaLabel(slab: LayerSlabCopy, cell: LayerCellCopy): string {
  return `${slab.label}: ${cell.title}`;
}

export function findLayerCell(slabs: LayerSlabCopy[], id: string) {
  for (const slab of slabs) {
    const cell = slab.cells.find((item) => item.id === id);
    if (cell) return { slab, cell };
  }
  return null;
}

export function countLayerCells(slabs: LayerSlabCopy[]): number {
  return slabs.reduce((sum, slab) => sum + slab.cells.length, 0);
}

export function buildIsoSvg(slabs: LayerSlabCopy[], aria: string, activeId = DEFAULT_CELL): string {
  let svg = `<svg class="iso-svg" viewBox="-14 -128 800 905" role="group" aria-label="${escapeHtml(aria)}">`;
  const corners: Array<[number, number]> = [
    [0, 0],
    [ISO_W, 0],
    [ISO_W, ISO_D],
    [0, ISO_D],
  ];
  for (const corner of corners) {
    const top = project(corner[0], corner[1], 0, -84);
    const bot = project(corner[0], corner[1], -ISO_T, 3 * ISO_STEP + 64);
    svg += `<line class="iso-guide" x1="${top[0].toFixed(1)}" y1="${top[1].toFixed(1)}" x2="${bot[0].toFixed(1)}" y2="${bot[1].toFixed(1)}"/>`;
  }

  for (let i = slabs.length - 1; i >= 0; i--) {
    const slab = slabs[i];
    const dy = i * ISO_STEP;
    const tl = project(0, ISO_D, 0, dy);
    const tr = project(ISO_W, ISO_D, 0, dy);
    const br = project(ISO_W, 0, 0, dy);
    const bl = project(0, 0, 0, dy);
    const blb = project(0, 0, -ISO_T, dy);
    const brb = project(ISO_W, 0, -ISO_T, dy);
    svg += `<g class="slab slab--${slab.id}" data-layer="${slab.id}">`;
    svg += `<polygon class="slab-left" points="${points([tl, bl, blb, project(0, ISO_D, -ISO_T, dy)])}"/>`;
    svg += `<polygon class="slab-front" points="${points([bl, br, brb, blb])}"/>`;
    svg += `<polygon class="slab-top" points="${points([tl, tr, br, bl])}"/>`;
    const n = slab.cells.length;
    for (let k = 1; k < n; k++) {
      const u = (ISO_W * k) / n;
      const a = project(u, 0, 0, dy);
      const b = project(u, ISO_D, 0, dy);
      svg += `<line class="slab-div" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}"/>`;
    }
    slab.cells.forEach((cell, k) => {
      const u0 = (ISO_W * k) / n + HIT_INSET_U;
      const u1 = (ISO_W * (k + 1)) / n - HIT_INSET_U;
      const q = [
        project(u0, ISO_D - HIT_INSET_V_FAR, 0, dy),
        project(u1, ISO_D - HIT_INSET_V_FAR, 0, dy),
        project(u1, HIT_INSET_V_NEAR, 0, dy),
        project(u0, HIT_INSET_V_NEAR, 0, dy),
      ];
      const ctr = project((u0 + u1) / 2, ISO_D / 2, 0, dy);
      const on = cell.id === activeId;
      svg += `<g class="cell${on ? ' is-active' : ''}" data-cell="${cell.id}" role="button" tabindex="0" aria-pressed="${on ? 'true' : 'false'}" aria-label="${escapeHtml(cellAriaLabel(slab, cell))}">`;
      svg += `<polygon class="cell-hit" points="${points(q)}"/>`;
      svg += `<g class="cell-ic" transform="translate(${(ctr[0] - 14).toFixed(1)} ${(ctr[1] - 40).toFixed(1)}) scale(1.4)"><svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${LAYER_ICONS[cell.icon] ?? ''}</svg></g>`;
      svg += `<text class="cell-lbl" text-anchor="middle" x="${ctr[0].toFixed(1)}" y="${(ctr[1] + 16).toFixed(1)}">${escapeHtml(cell.label)}</text>`;
      svg += `</g>`;
    });
    const ang = (Math.atan2(KY, KX) * 180) / Math.PI;
    const lp = project(18, 0, BEVEL_LABEL_Z, dy);
    svg += `<text class="slab-label" transform="translate(${lp[0].toFixed(1)} ${lp[1].toFixed(1)}) rotate(${ang.toFixed(2)})">${escapeHtml(slab.bevel)}</text>`;
    svg += `</g>`;
  }
  svg += `</svg>`;
  return svg;
}

function readPayload(): FourLayersPayload | null {
  const el = document.getElementById('four-layers-data');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as FourLayersPayload;
  } catch {
    return null;
  }
}

function renderPanel(payload: FourLayersPayload, id: string) {
  const found = findLayerCell(payload.slabs, id);
  const panel = document.getElementById('layer-panel');
  if (!found || !panel) return;
  const { slab, cell } = found;
  panel.replaceChildren();

  const meta = document.createElement('p');
  meta.className = 'lp-meta';
  const layer = document.createElement('span');
  layer.className = `lp-layer lp-layer--${slab.id}`;
  layer.textContent = `${slab.num} / ${slab.label}`;
  meta.append(layer);

  const title = document.createElement('h3');
  title.className = 'lp-title';
  title.textContent = cell.title;

  const dl = document.createElement('dl');
  dl.className = 'lp-dl';
  const rows: Array<[string, string, boolean]> = [
    [payload.dtDoes, cell.does, false],
    [payload.dtProtects, cell.protects, false],
    [payload.dtHidesNot, cell.hidesNot, true],
  ];
  for (const [dtText, ddText, limit] of rows) {
    const wrap = document.createElement('div');
    if (limit) wrap.className = 'lp-limit';
    const dt = document.createElement('dt');
    dt.textContent = dtText;
    const dd = document.createElement('dd');
    dd.textContent = ddText;
    wrap.append(dt, dd);
    dl.append(wrap);
  }
  panel.append(meta, title, dl);
}

export function selectLayerCell(id: string, payload?: FourLayersPayload | null) {
  const data = payload ?? readPayload();
  if (!data || !findLayerCell(data.slabs, id)) return;
  document.querySelectorAll('[data-cell]').forEach((el) => {
    const on = el.getAttribute('data-cell') === id;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  renderPanel(data, id);
}

export function initFourLayers() {
  const payload = readPayload();
  const stackEl = document.getElementById('iso-stack');
  const flatEl = document.getElementById('flat-stack');
  const panelEl = document.getElementById('layer-panel');
  if (!payload || !stackEl || !panelEl) return;

  if (!stackEl.querySelector('svg')) {
    stackEl.innerHTML = buildIsoSvg(payload.slabs, payload.aria, DEFAULT_CELL);
  }

  const onActivate = (ev: Event) => {
    const target = (ev.target as Element | null)?.closest('[data-cell]');
    if (!target) return;
    if (ev.type === 'keydown') {
      const key = (ev as KeyboardEvent).key;
      if (key !== 'Enter' && key !== ' ') return;
      ev.preventDefault();
    }
    const id = target.getAttribute('data-cell');
    if (id) selectLayerCell(id, payload);
  };

  stackEl.addEventListener('click', onActivate);
  stackEl.addEventListener('keydown', onActivate);
  flatEl?.addEventListener('click', onActivate);
  selectLayerCell(DEFAULT_CELL, payload);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initFourLayers);
  } else {
    initFourLayers();
  }
}
