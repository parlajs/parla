/** Escape hides a tooltip without moving focus or the pointer (WCAG 1.4.13). */
export function dismissOnEscape(): void {
  document.addEventListener('keydown', ({ key }) => {
    if (key === 'Escape') {
      for (const icon of document.querySelectorAll<HTMLElement>(
        '.cell-tip-icon:is(:hover, :focus)',
      )) {
        icon.dataset.dismissed = '';
      }
    }
  });
  for (const type of ['focusout', 'pointerleave']) {
    document.addEventListener(
      type,
      ({ target }) => {
        if (target instanceof HTMLElement) {
          delete target.dataset.dismissed;
        }
      },
      true,
    );
  }
}
