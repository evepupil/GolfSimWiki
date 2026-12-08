import type { SceneCallout, SceneLineItem, SceneRectItem, SceneTick, SceneWallCollar } from "../scene";
import {
  FONT_STACK,
  createDiagonalHatchPattern,
  drawCanvasVectorStatusIcon,
  drawRoundedRect,
  toneColorsFor,
  type CanvasThemePalette,
} from "./canvas-theme";

export interface CanvasHatchPatterns {
  readonly wall: CanvasPattern | string;
  readonly buffer: CanvasPattern | string;
  readonly danger: CanvasPattern | string;
  readonly warn: CanvasPattern | string;
}

export function createCanvasPatterns(ctx: CanvasRenderingContext2D, palette: CanvasThemePalette): CanvasHatchPatterns {
  return {
    wall: createDiagonalHatchPattern(ctx, palette.secondary, 0.65, palette.foreground, 0.24, 8, 1.25),
    buffer: createDiagonalHatchPattern(ctx, palette.card, 0, palette.mutedForeground, 0.28, 10, 1.5),
    danger: createDiagonalHatchPattern(ctx, palette.dangerBg, 0.55, palette.dangerStroke, 0.65, 9, 2),
    warn: createDiagonalHatchPattern(ctx, palette.warnBg, 0.45, palette.warnStroke, 0.5, 10, 1.5),
  };
}

export function resolveStrokeColor(
  tone: SceneLineItem["strokeTone"] | SceneRectItem["strokeTone"],
  palette: CanvasThemePalette,
): string {
  switch (tone) {
    case "brand":
      return palette.brand;
    case "input":
      return palette.input;
    case "grid":
      return palette.grid;
    case "foreground":
      return palette.foreground;
    case "muted":
      return palette.mutedForeground;
    case "none":
    case undefined:
      return "transparent";
    default:
      return toneColorsFor(tone, palette).stroke;
  }
}

function resolveRectFill(
  item: SceneRectItem,
  palette: CanvasThemePalette,
  patterns: CanvasHatchPatterns,
): string | CanvasPattern {
  if (item.hatch === "danger") return patterns.danger;
  if (item.hatch === "warn") return patterns.warn;
  if (item.hatch === "buffer") return patterns.buffer;
  if (item.hatch === "wall") return patterns.wall;

  switch (item.fillTone) {
    case "buffer":
      return patterns.buffer;
    case "secondary":
      return palette.secondary;
    case "card":
      return palette.card;
    case "mat":
      return palette.safeBg;
    case "matStrip":
      return palette.brand;
    default:
      return toneColorsFor(item.fillTone, palette).bg;
  }
}

export function drawWallCollar(
  ctx: CanvasRenderingContext2D,
  collar: SceneWallCollar,
  palette: CanvasThemePalette,
  patterns: CanvasHatchPatterns,
  offsetX: number,
  offsetY: number,
): void {
  const { outerRect: o, innerRect: i } = collar;
  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.beginPath();
  ctx.rect(o.x, o.y, o.width, o.height);
  ctx.rect(i.x, i.y, i.width, i.height);
  ctx.fillStyle = patterns.wall;
  ctx.fill("evenodd");

  ctx.strokeStyle = palette.foreground;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(o.x, o.y, o.width, o.height);
  ctx.restore();
}

export function drawSceneLine(ctx: CanvasRenderingContext2D, line: SceneLineItem, palette: CanvasThemePalette): void {
  ctx.save();
  if (line.strokeOpacity !== undefined) {
    ctx.globalAlpha = line.strokeOpacity;
  }
  if (line.strokeDash && line.strokeDash.length > 0) {
    ctx.setLineDash([...line.strokeDash]);
  }
  const color = resolveStrokeColor(line.strokeTone, palette);
  ctx.strokeStyle = color;
  ctx.lineWidth = line.strokeWidth;
  ctx.beginPath();
  ctx.moveTo(line.x1, line.y1);
  ctx.lineTo(line.x2, line.y2);
  ctx.stroke();

  if (line.arrowEnd) {
    const angle = Math.atan2(line.y2 - line.y1, line.x2 - line.x1);
    const len = 7.5;
    ctx.setLineDash([]);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(line.x2, line.y2);
    ctx.lineTo(line.x2 - len * Math.cos(angle - Math.PI / 6), line.y2 - len * Math.sin(angle - Math.PI / 6));
    ctx.lineTo(line.x2 - len * Math.cos(angle + Math.PI / 6), line.y2 - len * Math.sin(angle + Math.PI / 6));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawSceneRect(
  ctx: CanvasRenderingContext2D,
  item: SceneRectItem,
  palette: CanvasThemePalette,
  patterns: CanvasHatchPatterns,
): void {
  const { x, y, width, height } = item.rect;
  if (width <= 0 || height <= 0) return;

  ctx.save();
  if (item.radius !== undefined && item.radius > 0) {
    drawRoundedRect(ctx, x, y, width, height, item.radius);
  } else {
    ctx.beginPath();
    ctx.rect(x, y, width, height);
  }

  ctx.save();
  if (item.fillOpacity !== undefined) {
    ctx.globalAlpha = item.fillOpacity;
  }
  ctx.fillStyle = resolveRectFill(item, palette, patterns);
  ctx.fill();
  ctx.restore();

  if (item.strokeTone && item.strokeTone !== "none" && item.strokeWidth !== undefined && item.strokeWidth > 0) {
    if (item.strokeOpacity !== undefined) {
      ctx.globalAlpha = item.strokeOpacity;
    }
    if (item.strokeDash && item.strokeDash.length > 0) {
      ctx.setLineDash([...item.strokeDash]);
    }
    ctx.strokeStyle = resolveStrokeColor(item.strokeTone, palette);
    ctx.lineWidth = item.strokeWidth;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawRulerTicks(
  ctx: CanvasRenderingContext2D,
  xTicks: readonly SceneTick[],
  yTicks: readonly SceneTick[],
  fontSize: number,
  palette: CanvasThemePalette,
): void {
  ctx.save();
  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 ${String(fontSize)}px ${FONT_STACK}`;

  ctx.textAlign = "center";
  for (const tick of xTicks) {
    if (tick.label !== null) {
      ctx.fillText(tick.label, tick.labelPos.x, tick.labelPos.y);
    }
  }
  ctx.textAlign = "right";
  for (const tick of yTicks) {
    if (tick.label !== null) {
      ctx.fillText(tick.label, tick.labelPos.x, tick.labelPos.y);
    }
  }
  ctx.restore();
}

export function drawCalloutsLayer(
  ctx: CanvasRenderingContext2D,
  callouts: readonly SceneCallout[],
  palette: CanvasThemePalette,
): void {
  for (const callout of callouts) {
    const colors = toneColorsFor(callout.status, palette);
    const l0 = callout.leaderPoints[0];
    const l1 = callout.leaderPoints[1];

    if (l0 && l1) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.strokeStyle = colors.stroke;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([2.5, 2.5]);
      ctx.beginPath();
      ctx.moveTo(l0.x, l0.y);
      ctx.lineTo(l1.x, l1.y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = colors.stroke;
      ctx.beginPath();
      ctx.arc(l1.x, l1.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const lines = callout.lines && callout.lines.length > 0 ? callout.lines : [callout.text];
    const isMultiline = lines.length > 1;
    const cornerRadius = Math.min(10, callout.pillRect.height / 2);

    drawRoundedRect(
      ctx,
      callout.pillRect.x,
      callout.pillRect.y,
      callout.pillRect.width,
      callout.pillRect.height,
      cornerRadius,
    );
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.fillStyle = colors.bg;
    ctx.fill();

    ctx.save();
    if (callout.dashedBorder) {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeStyle = colors.stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    const hasIcon = callout.icon !== "none";
    const iconSize = callout.fontSize * 0.86;
    const leftPad = 6.5;
    const rightPad = 6.5;
    const iconGap = 4.5;
    const lineHeight = callout.fontSize * 1.24;
    const iconX = callout.pillRect.x + leftPad;
    const iconY = isMultiline
      ? callout.pillRect.y + 5.5
      : callout.pillRect.y + (callout.pillRect.height - iconSize) / 2;

    if (hasIcon) {
      drawCanvasVectorStatusIcon(ctx, callout.icon, iconX, iconY, iconSize, colors.fg);
    }

    const textCenterX = hasIcon
      ? callout.pillRect.x +
        leftPad +
        iconSize +
        iconGap +
        (callout.pillRect.width - leftPad - iconSize - iconGap - rightPad) / 2
      : callout.pillRect.x + callout.pillRect.width / 2;
    const blockHeight = lines.length * lineHeight;
    const firstLineY = isMultiline
      ? callout.pillRect.y + (callout.pillRect.height - blockHeight) / 2 + callout.fontSize * 0.92
      : callout.pillRect.y + callout.pillRect.height / 2 + callout.fontSize * 0.34;

    ctx.save();
    ctx.fillStyle = colors.fg;
    ctx.font = `600 ${String(callout.fontSize)}px ${FONT_STACK}`;
    ctx.textAlign = "center";
    lines.forEach((line, idx) => {
      ctx.fillText(line, textCenterX, firstLineY + idx * lineHeight);
    });
    ctx.restore();
  }
}
