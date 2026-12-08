/**
 * Splits a string into Unicode code points so surrogate pairs (emoji, extended CJK)
 * are never split in half during truncation.
 */
export function splitCodePoints(text: string): readonly string[] {
  return Array.from(text);
}

/**
 * Truncates `text` at code-point boundaries so its measured width fits within `maxWidth`.
 * Guarantees zero overflow even when `maxWidth` is narrower than one character + ellipsis.
 */
export function truncateTextByWidth(
  text: string,
  maxWidth: number,
  measureWidth: (candidate: string) => number,
): string {
  if (maxWidth <= 0 || text.length === 0) {
    return "";
  }
  if (measureWidth(text) <= maxWidth) {
    return text;
  }

  const ellipsis = "...";
  const ellipsisWidth = measureWidth(ellipsis);
  if (ellipsisWidth > maxWidth) {
    return "";
  }

  const codePoints = splitCodePoints(text);
  let low = 0;
  let high = codePoints.length;

  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${codePoints.slice(0, mid).join("")}${ellipsis}`;
    if (measureWidth(candidate) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  if (low <= 0) {
    return ellipsis;
  }
  return `${codePoints.slice(0, low).join("")}${ellipsis}`;
}

/**
 * Deterministic platform-independent text width estimator tuned for Figtree tabular numerals.
 */
export function estimateTextWidthPx(text: string, fontSizePx: number, fontWeight = 500): number {
  const weightScale = fontWeight >= 600 ? 1.04 : 1;
  let total = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code > 0x2e7f) {
      total += 1.0;
    } else if ("iIl1.,;:'\"|![]() ".includes(ch)) {
      total += 0.34;
    } else if ("fjrt-/\\".includes(ch)) {
      total += 0.44;
    } else if (code >= 48 && code <= 57) {
      total += 0.58;
    } else if ("WMm@#%&—–×".includes(ch)) {
      total += 0.78;
    } else if (code >= 65 && code <= 90) {
      total += 0.66;
    } else {
      total += 0.54;
    }
  }
  return total * fontSizePx * weightScale;
}

export interface SizedPillInput {
  readonly id: string;
  readonly width: number;
}

export interface PositionedPill<T extends SizedPillInput> {
  readonly item: T;
  readonly x: number;
  readonly y: number;
  readonly width: number;
}

export interface PillRowsLayout<T extends SizedPillInput> {
  readonly rows: readonly (readonly PositionedPill<T>[])[];
  readonly totalHeight: number;
}

/**
 * Wraps summary pills across multiple horizontal rows without ever silently dropping trailing pills.
 */
export function layoutPillRows<T extends SizedPillInput>(
  items: readonly T[],
  maxRowWidth: number,
  gapX: number,
  rowHeight: number,
  gapY: number,
): PillRowsLayout<T> {
  if (items.length === 0 || maxRowWidth <= 0) {
    return { rows: [], totalHeight: 0 };
  }

  const rows: PositionedPill<T>[][] = [];
  let currentRow: PositionedPill<T>[] = [];
  let cursorX = 0;

  for (const item of items) {
    const clampedWidth = Math.min(maxRowWidth, Math.max(0, item.width));
    if (currentRow.length > 0 && cursorX + clampedWidth > maxRowWidth) {
      rows.push(currentRow);
      currentRow = [];
      cursorX = 0;
    }
    const rowIndex = rows.length;
    currentRow.push({
      item,
      x: cursorX,
      y: rowIndex * (rowHeight + gapY),
      width: clampedWidth,
    });
    cursorX += clampedWidth + gapX;
  }

  if (currentRow.length > 0) {
    rows.push(currentRow);
  }

  const totalHeight = rows.length === 0 ? 0 : rows.length * rowHeight + (rows.length - 1) * gapY;
  return { rows, totalHeight };
}
