// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { bindFocusTrap } from './focus-trap';

afterEach(() => {
  document.body.replaceChildren();
});

describe('bindFocusTrap', () => {
  it('leaves shift-tab alone when focus is outside the trap', () => {
    const root = document.createElement('div');
    const inside = document.createElement('button');
    inside.textContent = 'inside';
    root.append(inside);
    document.body.append(root);

    const other = document.createElement('div');
    other.setAttribute('role', 'dialog');
    const outside = document.createElement('button');
    outside.textContent = 'outside';
    other.append(outside);
    document.body.append(other);

    const release = bindFocusTrap(root);
    outside.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(outside);
    release();
  });

  it('wraps shift-tab from the first control inside the trap', () => {
    const root = document.createElement('div');
    const first = document.createElement('button');
    const last = document.createElement('button');
    first.textContent = 'first';
    last.textContent = 'last';
    root.append(first, last);
    document.body.append(root);

    const release = bindFocusTrap(root);
    expect(document.activeElement).toBe(first);
    const event = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    release();
  });
});
