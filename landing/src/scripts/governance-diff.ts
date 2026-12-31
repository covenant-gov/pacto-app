export const DEFAULT_STEP = 2;
export const PLAY_DELAY_MS = 1800;
export const PLAY_DELAY_REDUCED_MS = 2600;

export type GovDiffRow = {
  cap: string;
  prev: string;
  next: string;
  cls: 'diff-hold' | 'diff-new';
  struck?: boolean;
};

export type GovDiffStep = {
  stamp: string;
  tally: string;
  rows: GovDiffRow[];
  foot: string;
};

export type GovDiffPayload = {
  play: string;
  pause: string;
  steps: GovDiffStep[];
};

export function playDelayMs(reducedMotion: boolean): number {
  return reducedMotion ? PLAY_DELAY_REDUCED_MS : PLAY_DELAY_MS;
}

export function nextPlayStep(current: number, length = 3): number {
  return (current + 1) % length;
}

function readPayload(): GovDiffPayload | null {
  const el = document.getElementById('gov-diff-data');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as GovDiffPayload;
  } catch {
    return null;
  }
}

function renderRows(tbody: HTMLElement, rows: GovDiffRow[]) {
  tbody.replaceChildren();
  for (const row of rows) {
    const tr = document.createElement('tr');
    const cap = document.createElement('td');
    cap.className = 'diff-cap';
    cap.textContent = row.cap;
    const prev = document.createElement('td');
    prev.className = row.struck ? 'diff-old' : 'diff-hold';
    prev.textContent = row.prev;
    const next = document.createElement('td');
    next.className = row.cls;
    next.textContent = row.next;
    tr.append(cap, prev, next);
    tbody.append(tr);
  }
}

export function initGovernanceDiff() {
  const payload = readPayload();
  if (!payload?.steps.length) return;

  const playBtn = document.getElementById('s4b-play');
  const stamp = document.getElementById('s4b-stamp');
  const tally = document.getElementById('s4b-tally');
  const tbody = document.getElementById('s4b-tbody');
  const foot = document.getElementById('s4b-foot');
  const stepBtns = [...document.querySelectorAll<HTMLButtonElement>('[data-step4b]')];
  if (!stamp || !tally || !tbody || !foot) return;

  let step = DEFAULT_STEP;
  let playTimer: ReturnType<typeof setInterval> | null = null;

  const render = (idx: number) => {
    const current = payload.steps[idx];
    if (!current) return;
    step = idx;
    for (const btn of stepBtns) {
      const on = Number(btn.getAttribute('data-step4b')) === idx;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    stamp.textContent = current.stamp;
    tally.textContent = current.tally;
    renderRows(tbody, current.rows);
    foot.textContent = current.foot;
  };

  const stopPlay = () => {
    if (playTimer) {
      clearInterval(playTimer);
      playTimer = null;
    }
    if (playBtn) {
      playBtn.textContent = payload.play;
      playBtn.setAttribute('aria-pressed', 'false');
    }
  };

  for (const btn of stepBtns) {
    btn.addEventListener('click', () => {
      stopPlay();
      render(Number(btn.getAttribute('data-step4b')));
    });
  }

  if (playBtn) {
    playBtn.addEventListener('click', () => {
      if (playTimer) {
        stopPlay();
        return;
      }
      playBtn.textContent = payload.pause;
      playBtn.setAttribute('aria-pressed', 'true');
      render(0);
      const delay = playDelayMs(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      playTimer = setInterval(() => {
        render(nextPlayStep(step, payload.steps.length));
      }, delay);
    });
  }

  render(DEFAULT_STEP);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGovernanceDiff);
  } else {
    initGovernanceDiff();
  }
}
