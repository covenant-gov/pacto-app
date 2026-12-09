const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusableElements(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute('disabled'),
  );
}

/** Tab cycle inside `root`. Teardown restores focus to whatever was active before. */
export function bindFocusTrap(root: HTMLElement): () => void {
  const previouslyFocused = document.activeElement;

  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const active = document.activeElement;
    if (!(active instanceof Node) || !root.contains(active)) return;
    const nodes = focusableElements(root);
    if (nodes.length === 0) {
      e.preventDefault();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey) {
      if (active === first || active === root) {
        e.preventDefault();
        last?.focus();
      }
    } else if (active === last) {
      e.preventDefault();
      first?.focus();
    }
  }

  document.addEventListener('keydown', onKey, true);
  focusableElements(root)[0]?.focus();

  return () => {
    document.removeEventListener('keydown', onKey, true);
    if (previouslyFocused instanceof HTMLElement && document.contains(previouslyFocused)) {
      previouslyFocused.focus();
    }
  };
}
