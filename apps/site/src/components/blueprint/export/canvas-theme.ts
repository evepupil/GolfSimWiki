import type { SafetyStatus } from "@golfsim/sim-core";
import { truncateTextByWidth, type PathCommand, type SemanticTone, type StatusIconKind } from "../scene";

export interface CanvasThemePalette {
  readonly background: string;
  readonly card: string;
  readonly foreground: string;
  readonly mutedForeground: string;
  readonly border: string;
  readonly input: string;
  readonly secondary: string;
  readonly brand: string;
  readonly brandForeground: string;
  readonly safeFg: string;
  readonly safeBg: string;
  readonly safeStroke: string;
  readonly warnFg: string;
  readonly warnBg: string;
  readonly warnStroke: string;
  readonly dangerFg: string;
  readonly dangerBg: string;
  readonly dangerStroke: string;
  readonly opticsFg: string;
  readonly opticsBg: string;
  readonly opticsStroke: string;
  readonly grid: string;
}

export const FONT_STACK = 'Figtree, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

function readCssToken(styles: CSSStyleDeclaration, varName: string, fallbackRgb: string): string {
  const raw = styles.getPropertyValue(varName).trim();
  return raw.length > 0 ? raw : fallbackRgb;
}

export function resolveCanvasPalette(): CanvasThemePalette {
  const styles = window.getComputedStyle(document.documentElement);
  return {
    background: readCssToken(styles, "--background", "rgb(245, 245, 245)"),
    card: readCssToken(styles, "--card", "rgb(255, 255, 255)"),
    foreground: readCssToken(styles, "--foreground", "rgb(34, 34, 34)"),
    mutedForeground: readCssToken(styles, "--muted-foreground", "rgb(106, 106, 106)"),
    border: readCssToken(styles, "--border", "rgb(232, 232, 232)"),
    input: readCssToken(styles, "--input", "rgb(221, 221, 221)"),
    secondary: readCssToken(styles, "--secondary", "rgb(235, 235, 235)"),
    brand: readCssToken(styles, "--brand", "rgb(21, 128, 61)"),
    brandForeground: readCssToken(styles, "--brand-foreground", "rgb(255, 255, 255)"),
    safeFg: readCssToken(styles, "--status-safe-fg", "rgb(22, 101, 52)"),
    safeBg: readCssToken(styles, "--status-safe-bg", "rgb(220, 252, 231)"),
    safeStroke: readCssToken(styles, "--status-safe-stroke", "rgb(22, 163, 74)"),
    warnFg: readCssToken(styles, "--status-warn-fg", "rgb(146, 64, 14)"),
    warnBg: readCssToken(styles, "--status-warn-bg", "rgb(254, 243, 199)"),
    warnStroke: readCssToken(styles, "--status-warn-stroke", "rgb(217, 119, 6)"),
    dangerFg: readCssToken(styles, "--status-danger-fg", "rgb(185, 28, 28)"),
    dangerBg: readCssToken(styles, "--status-danger-bg", "rgb(254, 226, 226)"),
    dangerStroke: readCssToken(styles, "--status-danger-stroke", "rgb(220, 38, 38)"),
    opticsFg: readCssToken(styles, "--optics-fg", "rgb(29, 78, 216)"),
    opticsBg: readCssToken(styles, "--optics-bg", "rgba(37, 99, 235, 0.10)"),
    opticsStroke: readCssToken(styles, "--optics-stroke", "rgb(37, 99, 235)"),
    grid: readCssToken(styles, "--blueprint-grid", "rgb(237, 237, 237)"),
  };
}

export function createDiagonalHatchPattern(
  ctx: CanvasRenderingContext2D,
  bgColor: string,
  bgAlpha: number,
  lineColor: string,
  lineAlpha: number,
  spacing = 10,
  lineWidth = 1.75,
): CanvasPattern | string {
  const tile = document.createElement("canvas");
  tile.width = spacing;
  tile.height = spacing;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) {
    return bgColor;
  }

  if (bgAlpha > 0) {
    tileCtx.save();
    tileCtx.globalAlpha = bgAlpha;
    tileCtx.fillStyle = bgColor;
    tileCtx.fillRect(0, 0, spacing, spacing);
    tileCtx.restore();
  }

  tileCtx.save();
  tileCtx.globalAlpha = lineAlpha;
  tileCtx.strokeStyle = lineColor;
  tileCtx.lineWidth = lineWidth;
  tileCtx.beginPath();
  tileCtx.moveTo(-2, spacing + 2);
  tileCtx.lineTo(spacing + 2, -2);
  tileCtx.moveTo(-spacing - 2, spacing + 2);
  tileCtx.lineTo(2, -2);
  tileCtx.moveTo(spacing - 2, spacing + 2);
  tileCtx.lineTo(spacing * 2 + 2, -2);
  tileCtx.stroke();
  tileCtx.restore();

  return ctx.createPattern(tile, "repeat") ?? bgColor;
}

/**
 * Draws a rounded rectangle path with arcTo fallback for browsers lacking `ctx.roundRect` (1208-41).
 */
export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const safeW = Math.max(0, w);
  const safeH = Math.max(0, h);
  const r = Math.max(0, Math.min(radius, safeW / 2, safeH / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, safeW, safeH, r);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + safeW - r, y);
  ctx.arcTo(x + safeW, y, x + safeW, y + r, r);
  ctx.lineTo(x + safeW, y + safeH - r);
  ctx.arcTo(x + safeW, y + safeH, x + safeW - r, y + safeH, r);
  ctx.lineTo(x + r, y + safeH);
  ctx.arcTo(x, y + safeH, x, y + safeH - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function truncateCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  return truncateTextByWidth(text, maxWidth, (candidate) => ctx.measureText(candidate).width);
}

export function toneColorsFor(
  tone: SemanticTone,
  palette: CanvasThemePalette,
): { readonly fg: string; readonly bg: string; readonly stroke: string } {
  switch (tone) {
    case "safe":
      return { fg: palette.safeFg, bg: palette.safeBg, stroke: palette.safeStroke };
    case "warn":
      return { fg: palette.warnFg, bg: palette.warnBg, stroke: palette.warnStroke };
    case "danger":
      return { fg: palette.dangerFg, bg: palette.dangerBg, stroke: palette.dangerStroke };
    case "optics":
      return { fg: palette.opticsFg, bg: palette.opticsBg, stroke: palette.opticsStroke };
    case "neutral":
      return { fg: palette.foreground, bg: palette.card, stroke: palette.input };
  }
}

export function statusBadgeLabel(status: SafetyStatus): string {
  switch (status) {
    case "safe":
      return "PASS";
    case "warn":
      return "WARN";
    case "danger":
      return "CONFLICT";
  }
}

export function statusIconKind(status: SafetyStatus): StatusIconKind {
  switch (status) {
    case "safe":
      return "check";
    case "warn":
      return "warn";
    case "danger":
      return "danger";
  }
}

/**
 * Draws crisp vector check / triangle / X status icons without relying on Unicode glyphs (1208-24).
 */
export function drawCanvasVectorStatusIcon(
  ctx: CanvasRenderingContext2D,
  icon: StatusIconKind,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  if (icon === "none" || icon === "optics") {
    return;
  }
  const s = size / 10;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (icon === "check") {
    ctx.lineWidth = 1.6 / s;
    ctx.beginPath();
    ctx.moveTo(1.4, 5.2);
    ctx.lineTo(3.8, 7.6);
    ctx.lineTo(8.6, 2.4);
    ctx.stroke();
  } else if (icon === "warn") {
    ctx.lineWidth = 1.3 / s;
    ctx.beginPath();
    ctx.moveTo(5, 1.2);
    ctx.lineTo(9, 8.6);
    ctx.lineTo(1, 8.6);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(5, 3.8);
    ctx.lineTo(5, 6.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(5, 7.4, 0.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (icon === "danger") {
    ctx.lineWidth = 1.5 / s;
    ctx.beginPath();
    ctx.moveTo(2.2, 2.2);
    ctx.lineTo(7.8, 7.8);
    ctx.moveTo(7.8, 2.2);
    ctx.lineTo(2.2, 7.8);
    ctx.stroke();
  }
  ctx.restore();
}

export function colorWithAlpha(cssColor: string, alpha: number): string {
  const trimmed = cssColor.trim();
  const hexMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch && hexMatch[1]) {
    const num = Number.parseInt(hexMatch[1], 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${String(r)}, ${String(g)}, ${String(b)}, ${String(alpha)})`;
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch && rgbMatch[1] && rgbMatch[2] && rgbMatch[3]) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${String(alpha)})`;
  }
  return cssColor;
}

export function traceCanvasPathCommands(ctx: CanvasRenderingContext2D, commands: readonly PathCommand[]): void {
  ctx.beginPath();
  for (const cmd of commands) {
    switch (cmd.type) {
      case "M":
        ctx.moveTo(cmd.x, cmd.y);
        break;
      case "L":
        ctx.lineTo(cmd.x, cmd.y);
        break;
      case "C":
        ctx.bezierCurveTo(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd.x, cmd.y);
        break;
      case "Q":
        ctx.quadraticCurveTo(cmd.cx, cmd.cy, cmd.x, cmd.y);
        break;
      case "Z":
        ctx.closePath();
        break;
    }
  }
}
