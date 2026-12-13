/** Controls that must not start a window drag when pressed (or when their descendants are). */
export const TITLEBAR_NO_DRAG_SELECTOR =
  'button, a, input, textarea, select, [role="button"], [role="tab"], [contenteditable="true"]';

type ClosestEl = { closest: (selectors: string) => unknown };

/**
 * True when the event target is (or is inside) a title-bar control.
 * Uses Element.closest — works for SVGIcon clicks where target is SVGElement, not HTMLElement.
 */
export function titleBarInteractiveTarget(target: EventTarget | null): boolean {
  if (target == null || typeof target !== 'object') return false;
  const el = target as unknown as ClosestEl;
  if (typeof el.closest !== 'function') return false;
  return !!el.closest(TITLEBAR_NO_DRAG_SELECTOR);
}
