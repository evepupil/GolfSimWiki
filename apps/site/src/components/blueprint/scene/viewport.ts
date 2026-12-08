import type { UnitSystem } from "@golfsim/catalog";
import { computeGridLines } from "../blueprint-helpers";
import type { SceneLineItem, SceneTick, SceneWallCollar, ViewportRect } from "./types";

export interface ViewportMargins {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export interface ViewportTransform {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly scale: number;
  readonly roomRect: ViewportRect;
  readonly wallCollar: SceneWallCollar;
  readonly margins: ViewportMargins;
  readonly toX: (mmX: number) => number;
  readonly toY: (mmY: number) => number;
  readonly scaleMm: (mm: number) => number;
}

export interface CreateViewportOptions {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly modelWidthMm: number;
  readonly modelHeightMm: number;
  readonly overshootAboveTopMm?: number;
  readonly compact: boolean;
}

const MIN_LABEL_SEPARATION_PX = 26;

export function createViewportTransform({
  viewWidth,
  viewHeight,
  modelWidthMm,
  modelHeightMm,
  overshootAboveTopMm = 0,
  compact,
}: CreateViewportOptions): ViewportTransform {
  const wallThickness = compact ? 5 : 8;
  const margins: ViewportMargins = compact
    ? { top: 28, right: 14, bottom: 26, left: 14 }
    : { top: 44, right: 20, bottom: 44, left: 38 };

  const safeOvershootMm = Math.max(0, overshootAboveTopMm);
  const safeModelW = Math.max(1, modelWidthMm);
  const safeModelH = Math.max(1, modelHeightMm);
  const totalVerticalMm = safeModelH + safeOvershootMm;

  const innerW = Math.max(60, viewWidth - margins.left - margins.right);
  const innerH = Math.max(60, viewHeight - margins.top - margins.bottom);
  const scale = Math.min(innerW / safeModelW, innerH / totalVerticalMm);

  const drawnRoomW = safeModelW * scale;
  const drawnRoomH = safeModelH * scale;
  const drawnOvershootH = safeOvershootMm * scale;
  const drawnTotalH = drawnRoomH + drawnOvershootH;

  const roomLeftX = margins.left + (innerW - drawnRoomW) / 2;
  const blockTopY = margins.top + (innerH - drawnTotalH) / 2;
  const roomTopY = blockTopY + drawnOvershootH;

  const roomRect: ViewportRect = {
    x: roomLeftX,
    y: roomTopY,
    width: drawnRoomW,
    height: drawnRoomH,
  };

  const wallCollar: SceneWallCollar = {
    outerRect: {
      x: roomLeftX - wallThickness,
      y: roomTopY - wallThickness,
      width: drawnRoomW + wallThickness * 2,
      height: drawnRoomH + wallThickness * 2,
    },
    innerRect: roomRect,
    wallThickness,
  };

  return {
    viewWidth,
    viewHeight,
    scale,
    roomRect,
    wallCollar,
    margins,
    toX: (mmX: number) => roomLeftX + mmX * scale,
    toY: (mmY: number) => roomTopY + mmY * scale,
    scaleMm: (mm: number) => mm * scale,
  };
}

export interface GridAndTicksResult {
  readonly gridLines: readonly SceneLineItem[];
  readonly xTicks: readonly SceneTick[];
  readonly yTicks: readonly SceneTick[];
}

/**
 * Generates interior grid lines and spacing-guarded outer ruler ticks along bottom (X) and left (Y).
 */
export function buildGridAndTicks(
  vp: ViewportTransform,
  xSpanMm: number,
  ySpanMm: number,
  unitSystem: UnitSystem,
  invertYFromBottom: boolean,
  compact: boolean,
  tickFontSize: number,
): GridAndTicksResult {
  const rawXTicks = computeGridLines(xSpanMm, unitSystem);
  const rawYTicks = computeGridLines(ySpanMm, unitSystem);

  const gridLines: SceneLineItem[] = [];
  const xTicks: SceneTick[] = [];
  const yTicks: SceneTick[] = [];

  const xLabelY = vp.roomRect.y + vp.roomRect.height + vp.wallCollar.wallThickness + tickFontSize + 3;
  const yLabelX = vp.roomRect.x - vp.wallCollar.wallThickness - 5;

  let lastXLabelPx = Number.NEGATIVE_INFINITY;
  for (const tick of rawXTicks) {
    const px = vp.toX(tick.positionMm);
    gridLines.push({
      id: `gx-${String(tick.positionMm)}`,
      x1: px,
      y1: vp.roomRect.y,
      x2: px,
      y2: vp.roomRect.y + vp.roomRect.height,
      strokeTone: "grid",
      strokeWidth: tick.isMajor ? 1.4 : 1,
    });

    if (!compact && tick.label !== null && px - lastXLabelPx >= MIN_LABEL_SEPARATION_PX) {
      if (px >= vp.roomRect.x + 8 && px <= vp.roomRect.x + vp.roomRect.width - 6) {
        lastXLabelPx = px;
        xTicks.push({
          pos: px,
          isMajor: tick.isMajor,
          label: tick.label,
          labelPos: { x: px, y: xLabelY },
        });
      }
    }
  }

  let lastYLabelPx = Number.NEGATIVE_INFINITY;
  for (const tick of rawYTicks) {
    const py = invertYFromBottom ? vp.toY(ySpanMm - tick.positionMm) : vp.toY(tick.positionMm);
    gridLines.push({
      id: `gy-${String(tick.positionMm)}`,
      x1: vp.roomRect.x,
      y1: py,
      x2: vp.roomRect.x + vp.roomRect.width,
      y2: py,
      strokeTone: "grid",
      strokeWidth: tick.isMajor ? 1.4 : 1,
    });

    if (!compact && tick.label !== null && Math.abs(py - lastYLabelPx) >= MIN_LABEL_SEPARATION_PX) {
      if (py >= vp.roomRect.y + 8 && py <= vp.roomRect.y + vp.roomRect.height - 6) {
        lastYLabelPx = py;
        yTicks.push({
          pos: py,
          isMajor: tick.isMajor,
          label: tick.label,
          labelPos: { x: yLabelX, y: py + tickFontSize * 0.34 },
        });
      }
    }
  }

  return { gridLines, xTicks, yTicks };
}
