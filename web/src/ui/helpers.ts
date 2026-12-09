// Small UI rules kept free of React so they can be tested.

/**
 * A press-and-release counts as a click on the dialog's backdrop only if both
 * happened on the dialog element itself, not when a text selection started
 * inside the form and the mouse was let go outside it.
 */
export function isBackdropClick(downTarget: unknown, upTarget: unknown, dialog: unknown): boolean {
  return downTarget === dialog && upTarget === dialog;
}

/** Numbers requests so an answer that arrives after a newer request started can be ignored. */
export function latestOnly() {
  let current = 0;
  return {
    start: () => ++current,
    isCurrent: (token: number) => token === current,
  };
}
