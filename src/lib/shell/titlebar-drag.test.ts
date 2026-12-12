import { describe, expect, it } from 'vitest';
import { TITLEBAR_NO_DRAG_SELECTOR, titleBarInteractiveTarget } from './titlebar-drag';

function withClosest(result: unknown) {
  return {
    closest: (sel: string) => {
      expect(sel).toBe(TITLEBAR_NO_DRAG_SELECTOR);
      return result;
    },
  };
}

describe('titleBarInteractiveTarget', () => {
  it('is false for null and non-elements', () => {
    expect(titleBarInteractiveTarget(null)).toBe(false);
    expect(titleBarInteractiveTarget('x' as unknown as EventTarget)).toBe(false);
    expect(titleBarInteractiveTarget({} as EventTarget)).toBe(false);
  });

  it('is true when closest finds a button (svg/path icon click inside a control)', () => {
    const button = { tagName: 'BUTTON' };
    // SVGElement is not HTMLElement — regression for icon mousedown starting a drag.
    expect(titleBarInteractiveTarget(withClosest(button) as unknown as EventTarget)).toBe(true);
  });

  it('is false when closest finds no interactive ancestor (empty bar / gutter)', () => {
    expect(titleBarInteractiveTarget(withClosest(null) as unknown as EventTarget)).toBe(false);
  });
});
