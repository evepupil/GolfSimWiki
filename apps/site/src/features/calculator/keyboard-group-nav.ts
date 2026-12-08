import type { KeyboardEvent } from "react";

/**
 * Shared WAI-ARIA roving-tabindex keyboard handler for horizontal/vertical `radiogroup` and `tablist` controls.
 * Supports ArrowRight/ArrowDown (next), ArrowLeft/ArrowUp (prev), Home (first), and End (last),
 * wrapping around boundaries and moving focus synchronously to the newly activated button.
 */
export function handleRovingGroupKeyDown<T>(
  event: KeyboardEvent<HTMLButtonElement>,
  items: readonly T[],
  currentIndex: number,
  buttonRefs: readonly (HTMLButtonElement | null)[],
  onSelect: (nextItem: T) => void,
): void {
  if (items.length === 0) {
    return;
  }

  let nextIndex: number | null = null;
  switch (event.key) {
    case "ArrowRight":
    case "ArrowDown":
      nextIndex = (currentIndex + 1) % items.length;
      break;
    case "ArrowLeft":
    case "ArrowUp":
      nextIndex = (currentIndex - 1 + items.length) % items.length;
      break;
    case "Home":
      nextIndex = 0;
      break;
    case "End":
      nextIndex = items.length - 1;
      break;
    default:
      return;
  }

  const nextItem = items[nextIndex];
  if (nextItem === undefined) {
    return;
  }

  event.preventDefault();
  onSelect(nextItem);
  buttonRefs[nextIndex]?.focus();
}
