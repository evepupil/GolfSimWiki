import { formatUsd, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import {
  formatProductDisplayName,
  type BlueprintPoint,
  type BlueprintRect,
  type BuildCompatibilityReport,
  type RoomEvaluationResult,
  type SafetyStatus,
} from "@golfsim/sim-core";
import { BRAND_LOGO_ARC_PATH, BRAND_LOGO_BALL, BRAND_LOGO_G_PATH } from "@/components/shell/brand-logo-mark";
import {
  computeGridLines,
  formatBlueprintDimension,
  formatBlueprintSmallLength,
  formatHandednessLabel,
  formatUnitAwareSummaryPill,
  resolveBuildDisplayRoomEvaluation,
} from "./blueprint-helpers";

export interface ExportShareCardOptions {
  readonly report: BuildCompatibilityReport;
  readonly unitSystem: UnitSystem;
  readonly fileNamePrefix?: string | undefined;
}

interface CanvasThemePalette {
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

const CANVAS_WIDTH = 1600;
const CANVAS_HEIGHT = 1000;
const FONT_STACK = 'Figtree, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

function readCssToken(styles: CSSStyleDeclaration, varName: string, fallbackRgb: string): string {
  const raw = styles.getPropertyValue(varName).trim();
  return raw.length > 0 ? raw : fallbackRgb;
}

function resolveCanvasPalette(): CanvasThemePalette {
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

function createDiagonalHatchPattern(
  ctx: CanvasRenderingContext2D,
  bgColor: string,
  lineColor: string,
  spacing = 10,
  lineWidth = 2,
): CanvasPattern | string {
  const tile = document.createElement("canvas");
  tile.width = spacing;
  tile.height = spacing;
  const tileCtx = tile.getContext("2d");
  if (!tileCtx) {
    return bgColor;
  }

  tileCtx.fillStyle = bgColor;
  tileCtx.fillRect(0, 0, spacing, spacing);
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

  return ctx.createPattern(tile, "repeat") ?? bgColor;
}

function drawRoundedRect(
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
  ctx.roundRect(x, y, safeW, safeH, r);
}

function truncateCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) {
    return "";
  }
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  const ellipsis = "...";
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${text.slice(0, mid)}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${text.slice(0, Math.max(1, low))}${ellipsis}`;
}

function statusPaletteFor(
  status: SafetyStatus,
  palette: CanvasThemePalette,
): { readonly fg: string; readonly bg: string; readonly stroke: string; readonly badgeText: string } {
  switch (status) {
    case "safe":
      return { fg: palette.safeFg, bg: palette.safeBg, stroke: palette.safeStroke, badgeText: "✓ PASS" };
    case "warn":
      return { fg: palette.warnFg, bg: palette.warnBg, stroke: palette.warnStroke, badgeText: "⚠ WARN" };
    case "danger":
      return {
        fg: palette.dangerFg,
        bg: palette.dangerBg,
        stroke: palette.dangerStroke,
        badgeText: "✕ CONFLICT",
      };
  }
}

interface ViewportMapper {
  readonly toX: (mmX: number) => number;
  readonly toY: (mmY: number) => number;
  readonly scale: (mm: number) => number;
}

function createViewportMapper(
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  modelWidthMm: number,
  modelHeightMm: number,
): ViewportMapper {
  const padPx = 22;
  const innerW = Math.max(40, boxW - padPx * 2);
  const innerH = Math.max(40, boxH - padPx * 2);
  const ratio = Math.min(innerW / Math.max(1, modelWidthMm), innerH / Math.max(1, modelHeightMm));
  const drawnW = modelWidthMm * ratio;
  const drawnH = modelHeightMm * ratio;
  const originX = boxX + (boxW - drawnW) / 2;
  const originY = boxY + (boxH - drawnH) / 2;

  return {
    toX: (mmX: number) => originX + mmX * ratio,
    toY: (mmY: number) => originY + mmY * ratio,
    scale: (mm: number) => mm * ratio,
  };
}

function drawPolygonMm(ctx: CanvasRenderingContext2D, points: readonly BlueprintPoint[], mapper: ViewportMapper): void {
  const first = points[0];
  if (!first) {
    return;
  }
  ctx.beginPath();
  ctx.moveTo(mapper.toX(first.xMm), mapper.toY(first.yMm));
  for (let i = 1; i < points.length; i += 1) {
    const pt = points[i];
    if (pt) {
      ctx.lineTo(mapper.toX(pt.xMm), mapper.toY(pt.yMm));
    }
  }
  ctx.closePath();
}

function rectToPx(
  rect: BlueprintRect,
  mapper: ViewportMapper,
): { readonly x: number; readonly y: number; readonly w: number; readonly h: number } {
  return {
    x: mapper.toX(rect.xMm),
    y: mapper.toY(rect.yMm),
    w: Math.max(0, mapper.scale(rect.widthMm)),
    h: Math.max(0, mapper.scale(rect.heightMm)),
  };
}

function drawDualBlueprintsOnCanvas(
  ctx: CanvasRenderingContext2D,
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
  panelX: number,
  panelY: number,
  panelW: number,
  panelH: number,
): void {
  const { room, swing, optics, blueprint } = evaluation;
  const { topView, sideView } = blueprint;

  const bufferPattern = createDiagonalHatchPattern(ctx, palette.card, palette.input, 10, 1.5);
  const dangerPattern = createDiagonalHatchPattern(ctx, palette.dangerBg, palette.dangerStroke, 9, 2);
  const warnPattern = createDiagonalHatchPattern(ctx, palette.warnBg, palette.warnStroke, 10, 1.5);

  const subGap = 18;
  const subW = (panelW - subGap) / 2;
  const headerH = 34;
  const drawH = panelH - headerH;

  // --- SUB-PANEL A: TOP VIEW ---
  const topBoxX = panelX;
  const topBoxY = panelY;

  ctx.fillStyle = palette.foreground;
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText("TOP VIEW (PLAN)", topBoxX + 4, topBoxY + 20);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 12px ${FONT_STACK}`;
  const topDimText = `${formatBlueprintDimension(room.widthMm, unitSystem)} W × ${formatBlueprintDimension(room.depthMm, unitSystem)} D`;
  ctx.fillText(topDimText, topBoxX + subW - ctx.measureText(topDimText).width - 4, topBoxY + 20);

  drawRoundedRect(ctx, topBoxX, topBoxY + headerH, subW, drawH, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const topMap = createViewportMapper(topBoxX, topBoxY + headerH, subW, drawH, room.widthMm, room.depthMm);
  const topRoomPx = rectToPx(topView.roomBoundary, topMap);

  ctx.save();
  ctx.beginPath();
  ctx.rect(topRoomPx.x, topRoomPx.y, topRoomPx.w, topRoomPx.h);
  ctx.clip();

  // Grid lines
  const topXTicks = computeGridLines(room.widthMm, unitSystem);
  const topYTicks = computeGridLines(room.depthMm, unitSystem);
  ctx.strokeStyle = palette.grid;
  for (const tick of topXTicks) {
    ctx.lineWidth = tick.isMajor ? 1.5 : 1;
    const x = topMap.toX(tick.positionMm);
    ctx.beginPath();
    ctx.moveTo(x, topRoomPx.y);
    ctx.lineTo(x, topRoomPx.y + topRoomPx.h);
    ctx.stroke();
  }
  for (const tick of topYTicks) {
    ctx.lineWidth = tick.isMajor ? 1.5 : 1;
    const y = topMap.toY(tick.positionMm);
    ctx.beginPath();
    ctx.moveTo(topRoomPx.x, y);
    ctx.lineTo(topRoomPx.x + topRoomPx.w, y);
    ctx.stroke();
  }

  // Rear buffer
  const topBuf = rectToPx(topView.rearBufferZone, topMap);
  ctx.fillStyle = bufferPattern;
  ctx.fillRect(topBuf.x, topBuf.y, topBuf.w, topBuf.h);

  // Side clearance zones
  for (const zone of topView.sideClearanceZones) {
    const z = rectToPx(zone, topMap);
    ctx.fillStyle = warnPattern;
    ctx.fillRect(z.x, z.y, z.w, z.h);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.warnStroke;
    ctx.strokeRect(z.x, z.y, z.w, z.h);
    ctx.restore();
  }

  // Projector cone
  drawPolygonMm(ctx, topView.projectorCone.points, topMap);
  ctx.fillStyle = palette.opticsBg;
  ctx.fill();
  ctx.strokeStyle = palette.opticsStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Enclosure outer frame & screen line
  const topEnc = rectToPx(topView.enclosureOuterRect, topMap);
  ctx.fillStyle = palette.secondary;
  ctx.globalAlpha = 0.4;
  ctx.fillRect(topEnc.x, topEnc.y, topEnc.w, topEnc.h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.mutedForeground;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(topEnc.x, topEnc.y, topEnc.w, topEnc.h);

  ctx.strokeStyle = palette.brand;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(topMap.toX(topView.screenLine.x1Mm), topMap.toY(topView.screenLine.y1Mm));
  ctx.lineTo(topMap.toX(topView.screenLine.x2Mm), topMap.toY(topView.screenLine.y2Mm));
  ctx.stroke();

  // Swing envelope ellipse
  const envColors = statusPaletteFor(topView.swingEnvelope.status, palette);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    topMap.toX(topView.swingEnvelope.centerXMm),
    topMap.toY(topView.swingEnvelope.centerYMm),
    Math.max(4, topMap.scale(topView.swingEnvelope.radiusXMm)),
    Math.max(4, topMap.scale(topView.swingEnvelope.radiusYMm)),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = topView.swingEnvelope.status === "danger" ? dangerPattern : envColors.bg;
  ctx.globalAlpha = topView.swingEnvelope.status === "danger" ? 0.8 : 0.35;
  ctx.fill();
  ctx.globalAlpha = 1;
  if (topView.swingEnvelope.status === "warn") {
    ctx.setLineDash([6, 4]);
  }
  ctx.strokeStyle = envColors.stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();

  // Hitting mat (two-tone stance turf + replaceable hitting strip)
  const topMat = rectToPx(topView.hittingMatRect, topMap);
  drawRoundedRect(ctx, topMat.x, topMat.y, topMat.w, topMat.h, 4);
  ctx.fillStyle = palette.safeBg;
  ctx.globalAlpha = 0.78;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.safeStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (topView.hittingMatRect.widthMm >= 650) {
    const stripLeftMm = Math.max(
      topView.hittingMatRect.xMm + 40,
      Math.min(topView.hittingMatRect.xMm + topView.hittingMatRect.widthMm - 320, topView.hittingBallPoint.xMm - 140),
    );
    drawRoundedRect(
      ctx,
      topMap.toX(stripLeftMm),
      topMap.toY(topView.hittingMatRect.yMm + 70),
      Math.max(6, topMap.scale(280)),
      Math.max(10, topMap.scale(Math.max(120, topView.hittingMatRect.heightMm - 140))),
      3,
    );
    ctx.fillStyle = palette.brand;
    ctx.globalAlpha = 0.18;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Top-down architectural golfer silhouette
  const topDir = room.handedness === "left" ? -1 : 1;
  const topStanceXMm = Math.max(
    210,
    Math.min(Math.max(210, room.widthMm - 210), topView.hittingBallPoint.xMm - topDir * 500),
  );
  const tsx = topMap.toX(topStanceXMm - topDir * 12);
  const tsy = topMap.toY(topView.hittingBallPoint.yMm + 65);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(tsx, tsy, Math.max(4, topMap.scale(126)), Math.max(7, topMap.scale(238)), 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.2;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Driver shaft to ball
  ctx.beginPath();
  ctx.moveTo(topMap.toX(topStanceXMm + topDir * 225), topMap.toY(topView.hittingBallPoint.yMm + 48));
  ctx.lineTo(topMap.toX(topView.hittingBallPoint.xMm - topDir * 10), topMap.toY(topView.hittingBallPoint.yMm + 72));
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.75;
  ctx.stroke();

  // Cap visor + head crown
  ctx.beginPath();
  ctx.arc(
    topMap.toX(topStanceXMm + topDir * 68),
    topMap.toY(topView.hittingBallPoint.yMm + 62),
    Math.max(2.5, topMap.scale(62)),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.72;
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.beginPath();
  ctx.arc(
    topMap.toX(topStanceXMm + topDir * 22),
    topMap.toY(topView.hittingBallPoint.yMm + 62),
    Math.max(3.5, topMap.scale(96)),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // Top-down ceiling projector chassis icon
  const projTopPt = topView.projectorCone.points[0];
  if (projTopPt) {
    drawRoundedRect(
      ctx,
      topMap.toX(projTopPt.xMm - 140),
      topMap.toY(projTopPt.yMm - 95),
      Math.max(8, topMap.scale(280)),
      Math.max(6, topMap.scale(190)),
      3,
    );
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.strokeStyle = palette.opticsStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // Launch monitor zone (with warn dash & hatch support)
  const topLm = rectToPx(topView.launchMonitorZone.rect, topMap);
  const lmColors = statusPaletteFor(topView.launchMonitorZone.status, palette);
  ctx.save();
  drawRoundedRect(ctx, topLm.x, topLm.y, topLm.w, topLm.h, 3);
  ctx.fillStyle =
    topView.launchMonitorZone.status === "danger"
      ? dangerPattern
      : topView.launchMonitorZone.status === "warn"
        ? warnPattern
        : palette.card;
  ctx.fill();
  if (topView.launchMonitorZone.status === "warn") {
    ctx.setLineDash([4, 4]);
  }
  ctx.strokeStyle = lmColors.stroke;
  ctx.lineWidth = 1.75;
  ctx.stroke();
  ctx.restore();

  // Obstacles
  for (const obs of topView.obstacleShapes) {
    const oRect = rectToPx(obs.rect, topMap);
    ctx.fillStyle = obs.severity === "danger" ? dangerPattern : warnPattern;
    ctx.fillRect(oRect.x, oRect.y, oRect.w, oRect.h);
    ctx.save();
    if (obs.severity === "warn") {
      ctx.setLineDash([4, 4]);
    }
    ctx.strokeStyle = obs.severity === "danger" ? palette.dangerStroke : palette.warnStroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(oRect.x, oRect.y, oRect.w, oRect.h);
    ctx.restore();
  }

  // Offset arrow (branched by swing.lateralStatus danger vs warn)
  const offsetStatus: SafetyStatus = swing.lateralStatus === "danger" ? "danger" : "warn";
  const offsetColors = statusPaletteFor(offsetStatus, palette);
  if (topView.hittingOffsetArrow !== null) {
    const fx = topMap.toX(topView.hittingOffsetArrow.fromXMm);
    const tx = topMap.toX(topView.hittingOffsetArrow.toXMm);
    const ay = topMap.toY(topView.hittingOffsetArrow.yMm);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = offsetColors.stroke;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(fx, ay);
    ctx.lineTo(tx, ay);
    ctx.stroke();
    ctx.restore();

    const dirSign = tx >= fx ? 1 : -1;
    ctx.fillStyle = offsetColors.stroke;
    ctx.beginPath();
    ctx.moveTo(tx, ay);
    ctx.lineTo(tx - dirSign * 8, ay - 5);
    ctx.lineTo(tx - dirSign * 8, ay + 5);
    ctx.closePath();
    ctx.fill();
  }

  // Ball dot
  ctx.beginPath();
  ctx.arc(topMap.toX(topView.hittingBallPoint.xMm), topMap.toY(topView.hittingBallPoint.yMm), 5.5, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.restore();

  // Crisp 0px room wall border
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.75;
  ctx.strokeRect(topRoomPx.x, topRoomPx.y, topRoomPx.w, topRoomPx.h);

  // Top View bottom caption pill inside sub-panel (branched by swing.lateralStatus)
  if (topView.hittingOffsetArrow !== null) {
    const dirLabel =
      topView.hittingOffsetArrow.direction === "right"
        ? "Right"
        : topView.hittingOffsetArrow.direction === "left"
          ? "Left"
          : "Split";
    const glyph = offsetStatus === "danger" ? "✕" : "⚠";
    ctx.font = `600 11px ${FONT_STACK}`;
    const rawBadgeLabel = `${glyph} Offset ${formatBlueprintSmallLength(topView.hittingOffsetArrow.offsetMm, unitSystem, 0)} ${dirLabel}`;
    const badgeLabel = truncateCanvasText(ctx, rawBadgeLabel, subW - 36);
    const bw = ctx.measureText(badgeLabel).width + 16;
    const bx = topBoxX + (subW - bw) / 2;
    const by = topBoxY + headerH + drawH - 28;
    drawRoundedRect(ctx, bx, by, bw, 20, 10);
    ctx.fillStyle = offsetColors.bg;
    ctx.fill();
    ctx.save();
    if (offsetStatus === "warn") {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeStyle = offsetColors.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = offsetColors.fg;
    ctx.fillText(badgeLabel, bx + 8, by + 14);
  }

  // --- SUB-PANEL B: SIDE VIEW ---
  const sideBoxX = panelX + subW + subGap;
  const sideBoxY = panelY;

  ctx.fillStyle = palette.foreground;
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText("SIDE VIEW (ELEVATION)", sideBoxX + 4, sideBoxY + 20);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 12px ${FONT_STACK}`;
  const sideDimText = `${formatBlueprintDimension(room.depthMm, unitSystem)} D × ${formatBlueprintDimension(room.ceilingMm, unitSystem)} H`;
  ctx.fillText(sideDimText, sideBoxX + subW - ctx.measureText(sideDimText).width - 4, sideBoxY + 20);

  drawRoundedRect(ctx, sideBoxX, sideBoxY + headerH, subW, drawH, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const sideMap = createViewportMapper(sideBoxX, sideBoxY + headerH, subW, drawH, room.depthMm, room.ceilingMm);
  const sideRoomPx = rectToPx(sideView.roomBoundary, sideMap);

  ctx.save();
  ctx.beginPath();
  ctx.rect(sideRoomPx.x, sideRoomPx.y, sideRoomPx.w, sideRoomPx.h);
  ctx.clip();

  // Grid lines
  const sideXTicks = computeGridLines(room.depthMm, unitSystem);
  const sideYTicks = computeGridLines(room.ceilingMm, unitSystem);
  ctx.strokeStyle = palette.grid;
  for (const tick of sideXTicks) {
    ctx.lineWidth = tick.isMajor ? 1.5 : 1;
    const x = sideMap.toX(tick.positionMm);
    ctx.beginPath();
    ctx.moveTo(x, sideRoomPx.y);
    ctx.lineTo(x, sideRoomPx.y + sideRoomPx.h);
    ctx.stroke();
  }
  for (const tick of sideYTicks) {
    ctx.lineWidth = tick.isMajor ? 1.5 : 1;
    const y = sideMap.toY(room.ceilingMm - tick.positionMm);
    ctx.beginPath();
    ctx.moveTo(sideRoomPx.x, y);
    ctx.lineTo(sideRoomPx.x + sideRoomPx.w, y);
    ctx.stroke();
  }

  // Rear buffer & enclosure
  const sideBuf = rectToPx(sideView.rearBufferZone, sideMap);
  ctx.fillStyle = bufferPattern;
  ctx.fillRect(sideBuf.x, sideBuf.y, sideBuf.w, sideBuf.h);

  const sideEnc = rectToPx(sideView.enclosureOuterRect, sideMap);
  ctx.fillStyle = palette.secondary;
  ctx.globalAlpha = 0.4;
  ctx.fillRect(sideEnc.x, sideEnc.y, sideEnc.w, sideEnc.h);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.mutedForeground;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sideEnc.x, sideEnc.y, sideEnc.w, sideEnc.h);

  // Projector cone
  drawPolygonMm(ctx, sideView.projectorCone.points, sideMap);
  ctx.fillStyle = palette.opticsBg;
  ctx.fill();
  ctx.strokeStyle = palette.opticsStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Shadow zone (branched by optics.shadowStatus === "danger" vs "warn")
  if (sideView.shadowZone !== null) {
    const isHardShadow = optics.shadowStatus === "danger";
    drawPolygonMm(ctx, sideView.shadowZone.points, sideMap);
    ctx.fillStyle = isHardShadow ? dangerPattern : warnPattern;
    ctx.fill();
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = isHardShadow ? palette.dangerStroke : palette.warnStroke;
    ctx.lineWidth = 1.75;
    ctx.stroke();
    ctx.restore();
  }

  // Screen plane
  ctx.strokeStyle = palette.brand;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(sideMap.toX(sideView.screenLine.x1Mm), sideMap.toY(sideView.screenLine.y1Mm));
  ctx.lineTo(sideMap.toX(sideView.screenLine.x2Mm), sideMap.toY(sideView.screenLine.y2Mm));
  ctx.stroke();

  // Hitting mat
  const sideMat = rectToPx(sideView.hittingMatRect, sideMap);
  ctx.fillStyle = palette.safeStroke;
  ctx.fillRect(sideMat.x, sideMat.y, sideMat.w, Math.max(4, sideMat.h));

  // Obstacles
  for (const obs of sideView.obstacleShapes) {
    const oRect = rectToPx(obs.rect, sideMap);
    ctx.fillStyle = obs.severity === "danger" ? dangerPattern : warnPattern;
    ctx.fillRect(oRect.x, oRect.y, oRect.w, oRect.h);
    ctx.save();
    if (obs.severity === "warn") {
      ctx.setLineDash([4, 4]);
    }
    ctx.strokeStyle = obs.severity === "danger" ? palette.dangerStroke : palette.warnStroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(oRect.x, oRect.y, oRect.w, oRect.h);
    ctx.restore();
  }

  // 55-degree high-lofted lob wedge launch trajectory ray
  const wedgeStart = sideView.wedgeTrajectory.startPoint;
  const wedgeEnd = sideView.wedgeTrajectory.endPoint;
  if (wedgeStart.xMm > wedgeEnd.xMm + 120) {
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = sideView.wedgeTrajectory.hitsProjector ? palette.warnStroke : palette.brand;
    ctx.lineWidth = 1.75;
    ctx.beginPath();
    ctx.moveTo(sideMap.toX(wedgeStart.xMm), sideMap.toY(wedgeStart.yMm));
    ctx.lineTo(sideMap.toX(wedgeEnd.xMm), sideMap.toY(wedgeEnd.yMm));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillStyle = sideView.wedgeTrajectory.hitsProjector ? palette.warnFg : palette.brand;
    const wMidX = sideMap.toX(Math.round(wedgeStart.xMm * 0.58 + wedgeEnd.xMm * 0.42));
    const wMidY = Math.max(sideRoomPx.y + 18, sideMap.toY(Math.round(wedgeStart.yMm * 0.58 + wedgeEnd.yMm * 0.42)) - 6);
    ctx.fillText(`${String(sideView.wedgeTrajectory.launchAngleDeg)}° Wedge`, wMidX - 58, wMidY);
    ctx.restore();
  }

  // Asymmetric biomechanical driver swing envelope & low-ceiling collision band
  const ballSideXMm = sideView.golferSilhouette.xMm;
  const golferHMm = Math.max(600, sideView.golferSilhouette.footYMm - sideView.golferSilhouette.headTopYMm);
  const stanceCenterMm = Math.min(
    Math.max(optics.screenPlaneYMm + 240, room.depthMm - 260),
    ballSideXMm + Math.round(golferHMm * 0.115),
  );
  const arcColors = statusPaletteFor(sideView.swingArc.status, palette);
  const fwdReachMm = Math.min(1180, Math.round(room.depthMm * 0.22));
  const rearReachMm = Math.min(1420, Math.round(room.depthMm * 0.27));
  const maxSafeStartMm = Math.max(0, room.depthMm - 80);
  const startMm = Math.min(maxSafeStartMm, Math.max(optics.screenPlaneYMm + 90, ballSideXMm - fwdReachMm));
  const endMm = Math.max(startMm, Math.min(Math.max(startMm, room.depthMm - 70), stanceCenterMm + rearReachMm));
  const apexXMm = Math.min(Math.max(startMm + 120, endMm - 120), stanceCenterMm + Math.round(golferHMm * 0.075));

  const sx1 = sideMap.toX(startMm);
  const sx2 = Math.max(sx1, sideMap.toX(endMm));
  const sxApex = sideMap.toX(apexXMm);
  const syFront = sideMap.toY(Math.min(room.ceilingMm - 220, sideView.golferSilhouette.shoulderYMm + 180));
  const syRear = sideMap.toY(Math.min(room.ceilingMm - 180, sideView.golferSilhouette.shoulderYMm + 360));
  const syPeak = sideMap.toY(sideView.swingArc.peakYMm);

  if (!swing.canSwingDriver && sx2 > sx1) {
    const bandHeightPx = Math.max(0, sideMap.scale(Math.min(420, Math.max(140, Math.abs(swing.driverMarginMm) + 120))));
    const bandWidthPx = Math.max(0, sx2 - sx1);
    ctx.fillStyle = dangerPattern;
    ctx.fillRect(sx1, sideRoomPx.y, bandWidthPx, bandHeightPx);
    ctx.strokeStyle = palette.dangerStroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx1, sideRoomPx.y, bandWidthPx, bandHeightPx);
  }

  ctx.save();
  if (sideView.swingArc.status !== "safe") {
    ctx.setLineDash([5, 4]);
  }
  ctx.strokeStyle = arcColors.stroke;
  ctx.lineWidth = 2.25;
  ctx.beginPath();
  ctx.moveTo(sx1, syFront);
  ctx.bezierCurveTo(sx1, syPeak + (syFront - syPeak) * 0.34, sxApex - (sxApex - sx1) * 0.48, syPeak, sxApex, syPeak);
  ctx.bezierCurveTo(sxApex + (sx2 - sxApex) * 0.54, syPeak, sx2, syPeak + (syRear - syPeak) * 0.38, sx2, syRear);
  ctx.stroke();
  ctx.restore();

  // Proportional Architectural Golfer Silhouette (replaces stickman on exported PNG)
  const gx = sideMap.toX(stanceCenterMm);
  const gFootY = sideMap.toY(sideView.golferSilhouette.footYMm);
  const gHeadTopY = sideMap.toY(sideView.golferSilhouette.headTopYMm);
  const gHeightPx = Math.max(24, gFootY - gHeadTopY);
  const s = gHeightPx / 1000;

  ctx.save();
  ctx.translate(gx, gHeadTopY);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Trousers & stance legs
  ctx.beginPath();
  ctx.moveTo(-72 * s, 488 * s);
  ctx.lineTo(-150 * s, 956 * s);
  ctx.lineTo(-80 * s, 956 * s);
  ctx.lineTo(-8 * s, 594 * s);
  ctx.lineTo(76 * s, 956 * s);
  ctx.lineTo(144 * s, 956 * s);
  ctx.lineTo(76 * s, 488 * s);
  ctx.closePath();
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.2;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Shoes
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.8;
  ctx.fillRect(-190 * s, 956 * s, 118 * s, 40 * s);
  ctx.fillRect(72 * s, 956 * s, 98 * s, 40 * s);
  ctx.globalAlpha = 1;

  // Polo torso
  ctx.beginPath();
  ctx.moveTo(-92 * s, 206 * s);
  ctx.quadraticCurveTo(0, 174 * s, 90 * s, 198 * s);
  ctx.lineTo(76 * s, 488 * s);
  ctx.lineTo(-72 * s, 488 * s);
  ctx.closePath();
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.3;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Head & golf cap visor
  ctx.beginPath();
  ctx.arc(-10 * s, 98 * s, Math.max(3, 58 * s), 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(-10 * s, 84 * s, Math.max(3, 56 * s), Math.PI, 0);
  ctx.lineTo(-116 * s, 96 * s);
  ctx.closePath();
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.8;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Raised swing arm + driver shaft + 460cc driver head
  ctx.beginPath();
  ctx.moveTo(-82 * s, 218 * s);
  ctx.lineTo(74 * s, 88 * s);
  ctx.lineTo(98 * s, 108 * s);
  ctx.lineTo(-48 * s, 250 * s);
  ctx.closePath();
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.fillStyle = palette.foreground;
  ctx.globalAlpha = 0.26;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(88 * s, 94 * s);
  ctx.lineTo(395 * s, 278 * s);
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(402 * s, 304 * s, Math.max(3, 28 * s), Math.max(2, 18 * s), 0.45, 0, Math.PI * 2);
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();

  // Golf ball on mat
  ctx.beginPath();
  ctx.arc(
    sideMap.toX(ballSideXMm),
    gFootY - Math.max(2.5, sideMap.scale(26)),
    Math.max(2.5, sideMap.scale(32)),
    0,
    Math.PI * 2,
  );
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.8;
  ctx.stroke();

  // Ceiling-mounted short-throw projector bracket & housing
  const pLensX = sideMap.toX(sideView.projectorLensPoint.xMm);
  const pLensY = sideMap.toY(sideView.projectorLensPoint.yMm);
  const pBodyW = Math.max(14, sideMap.scale(280));
  const pBodyH = Math.max(7, sideMap.scale(114));
  const pBodyX = pLensX + Math.max(1, sideMap.scale(8));
  const pBodyY = Math.max(sideRoomPx.y + 3, pLensY - pBodyH * 0.56);
  // Ceiling plate & vertical drop mast
  ctx.fillStyle = palette.foreground;
  ctx.fillRect(pBodyX + pBodyW * 0.2, sideRoomPx.y, pBodyW * 0.6, Math.max(2.5, sideMap.scale(24)));
  ctx.fillStyle = palette.mutedForeground;
  ctx.fillRect(
    pBodyX + pBodyW * 0.43,
    sideRoomPx.y + 2,
    Math.max(2.5, sideMap.scale(34)),
    Math.max(2, pBodyY - sideRoomPx.y),
  );
  // Projector body & front lens
  drawRoundedRect(ctx, pBodyX, pBodyY, pBodyW, pBodyH, 3);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = palette.opticsStroke;
  ctx.fillRect(pLensX - 3, pLensY - Math.max(2.5, pBodyH * 0.24), 5, Math.max(5, pBodyH * 0.48));

  ctx.restore();

  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.75;
  ctx.strokeRect(sideRoomPx.x, sideRoomPx.y, sideRoomPx.w, sideRoomPx.h);

  // Throw distance pill inside Side View
  ctx.font = `600 11px ${FONT_STACK}`;
  const rawThrowLabel = `Throw ${formatBlueprintDimension(optics.throwMinMm, unitSystem)}–${formatBlueprintDimension(optics.throwMaxMm, unitSystem)}`;
  const throwLabel = truncateCanvasText(ctx, rawThrowLabel, subW - 36);
  const tw = ctx.measureText(throwLabel).width + 16;
  const txBox = sideBoxX + (subW - tw) / 2;
  const tyBox = sideBoxY + headerH + drawH - 28;
  drawRoundedRect(ctx, txBox, tyBox, tw, 20, 10);
  ctx.fillStyle = !optics.throwFitsRoomDepth ? palette.dangerBg : palette.opticsBg;
  ctx.fill();
  ctx.strokeStyle = !optics.throwFitsRoomDepth ? palette.dangerStroke : palette.opticsStroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = !optics.throwFitsRoomDepth ? palette.dangerFg : palette.opticsFg;
  ctx.fillText(throwLabel, txBox + 8, tyBox + 14);
}

function formatSlotCostText(product: CatalogProduct | null): string {
  if (product === null) {
    return "—";
  }
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return "$0/yr";
    }
    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      return `${formatUsd(product.softwareAnnualUsd)}/yr`;
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      return `${formatUsd(product.softwareLifetimeUsd)} buyout`;
    }
  }
  if (product.msrpUsd === null) {
    return "TBD";
  }
  return formatUsd(product.msrpUsd);
}

/**
 * Synthesizes a 1600x1000 high-resolution PNG share card purely in the browser
 * using an offscreen HTML5 Canvas and triggers an instant local file download.
 */
export async function exportBlueprintShareCard({
  report,
  unitSystem,
  fileNamePrefix = "golfsimwiki-blueprint",
}: ExportShareCardOptions): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new Error("Blueprint PNG export is only available in browser environments.");
  }

  // Allow button loading spinner to paint before synchronous canvas rasterization
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });

  if (document.fonts?.ready) {
    await document.fonts.ready;
  }

  const palette = resolveCanvasPalette();
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Unable to initialize 2D canvas context for PNG export.");
  }

  const { effectiveRoom, resolvedProducts, tco, checks, overallStatus } = report;
  const roomEvaluation = resolveBuildDisplayRoomEvaluation(report, unitSystem);

  // 1. Outer background canvas
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 2. Top Header Card (x: 32, y: 28, w: 1536, h: 92)
  drawRoundedRect(ctx, 32, 28, 1536, 92, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Compute top-right overall status pill dimensions first to guard left header text width
  const overallBadge = statusPaletteFor(overallStatus, palette);
  const overallText =
    overallStatus === "safe"
      ? "✓ ALL CHECKS CLEAR"
      : overallStatus === "warn"
        ? "⚠ COMPATIBLE WITH NOTES"
        : "✕ CLEARANCE CONFLICT";
  ctx.font = `700 13px ${FONT_STACK}`;
  const badgeW = ctx.measureText(overallText).width + 32;
  const badgeX = 1568 - 24 - badgeW;
  const maxHeaderTextW = Math.max(320, badgeX - 140);

  // Unified GolfSimWiki Geometric G Monogram Badge (52x52)
  const logoSize = 52;
  const logoX = 56;
  const logoY = 48;
  ctx.fillStyle = palette.brand;
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 12);
  ctx.fill();
  ctx.save();
  ctx.translate(logoX, logoY);
  ctx.scale(logoSize / 64, logoSize / 64);
  ctx.fillStyle = palette.brandForeground;
  if (typeof Path2D !== "undefined") {
    ctx.fill(new Path2D(BRAND_LOGO_G_PATH));
    ctx.fill(new Path2D(BRAND_LOGO_ARC_PATH));
  }
  ctx.beginPath();
  ctx.arc(BRAND_LOGO_BALL.cx, BRAND_LOGO_BALL.cy, BRAND_LOGO_BALL.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 26px ${FONT_STACK}`;
  ctx.fillText(truncateCanvasText(ctx, "Golf Simulator Room & Build Blueprint", maxHeaderTextW), 124, 71);

  // Room dimensions & golfer subtitle (width-guarded)
  const roomSubtitle = [
    `${formatBlueprintDimension(effectiveRoom.widthMm, unitSystem)} W × ${formatBlueprintDimension(effectiveRoom.depthMm, unitSystem)} D × ${formatBlueprintDimension(effectiveRoom.ceilingMm, unitSystem)} H`,
    `Golfer ${formatBlueprintDimension(effectiveRoom.golferHeightMm, unitSystem)} (${formatHandednessLabel(effectiveRoom.handedness)})`,
    `Mat ${formatBlueprintSmallLength(effectiveRoom.matThicknessMm, unitSystem, 1)}`,
    `${roomEvaluation.optics.aspectRatio} Screen`,
  ].join("  ·  ");

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(truncateCanvasText(ctx, roomSubtitle, maxHeaderTextW), 124, 98);

  // Draw overall status pill on top-right
  ctx.font = `700 13px ${FONT_STACK}`;
  drawRoundedRect(ctx, badgeX, 55, badgeW, 38, 19);
  ctx.fillStyle = overallBadge.bg;
  ctx.fill();
  ctx.strokeStyle = overallBadge.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = overallBadge.fg;
  ctx.fillText(overallText, badgeX + 16, 79);

  // 3. Left Main Card: Dual-View 2D Blueprints + Summary Pills + 5-Point Checks (x: 32, y: 138, w: 944, h: 830)
  drawRoundedRect(ctx, 32, 138, 944, 830, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  drawDualBlueprintsOnCanvas(ctx, roomEvaluation, unitSystem, palette, 56, 158, 896, 488);

  // Summary pills row below blueprints
  let pillCursorX = 56;
  const pillY = 664;
  ctx.font = `600 12px ${FONT_STACK}`;
  for (const pill of roomEvaluation.summaryPills) {
    const label = formatUnitAwareSummaryPill(pill, roomEvaluation, unitSystem);
    const pStyle = statusPaletteFor(pill.status, palette);
    const prefix = pill.status === "safe" ? "✓ " : pill.status === "warn" ? "⚠ " : "✕ ";
    const fullText = `${prefix}${label}`;
    const pw = ctx.measureText(fullText).width + 24;
    if (pillCursorX + pw > 952) {
      break;
    }
    drawRoundedRect(ctx, pillCursorX, pillY, pw, 30, 15);
    ctx.fillStyle = pStyle.bg;
    ctx.fill();
    ctx.strokeStyle = pStyle.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = pStyle.fg;
    ctx.fillText(fullText, pillCursorX + 12, pillY + 19);
    pillCursorX += pw + 10;
  }

  // Divider before 5-point compatibility checks
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, 712);
  ctx.lineTo(952, 712);
  ctx.stroke();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillText("5-Point Physical & Software Compatibility Audit", 56, 738);

  let checkY = 754;
  for (const check of checks) {
    const cStyle = statusPaletteFor(check.status, palette);
    drawRoundedRect(ctx, 56, checkY, 92, 24, 12);
    ctx.fillStyle = cStyle.bg;
    ctx.fill();
    ctx.strokeStyle = cStyle.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = cStyle.fg;
    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillText(cStyle.badgeText, 66, checkY + 16);

    ctx.fillStyle = palette.foreground;
    ctx.font = `600 13px ${FONT_STACK}`;
    const titleStr = `${check.title}: `;
    ctx.fillText(titleStr, 160, checkY + 16);
    const titleW = ctx.measureText(titleStr).width;

    ctx.fillStyle = palette.mutedForeground;
    ctx.font = `400 13px ${FONT_STACK}`;
    const maxSummaryW = Math.max(120, 952 - (160 + titleW));
    ctx.fillText(truncateCanvasText(ctx, check.summary, maxSummaryW), 160 + titleW, checkY + 16);

    checkY += 38;
  }

  // 4. Right Column Card: 6-Category Hardware List + Year-1 vs 3-Year True Cost + Watermark (x: 996, y: 138, w: 572, h: 830)
  drawRoundedRect(ctx, 996, 138, 572, 830, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 18px ${FONT_STACK}`;
  ctx.fillText("Selected 6-Slot Rig Configuration", 1020, 174);

  const slotEntries: readonly { readonly categoryLabel: string; readonly product: CatalogProduct | null }[] = [
    { categoryLabel: "Launch Monitor", product: resolvedProducts.launchMonitor },
    { categoryLabel: "Enclosure & Screen", product: resolvedProducts.enclosure },
    { categoryLabel: "Projector", product: resolvedProducts.projector },
    { categoryLabel: "Hitting Mat", product: resolvedProducts.mat },
    { categoryLabel: "Sim Software", product: resolvedProducts.software },
    { categoryLabel: "Space Mods", product: resolvedProducts.accessory },
  ];

  let slotY = 194;
  for (const entry of slotEntries) {
    drawRoundedRect(ctx, 1020, slotY, 524, 68, 12);
    ctx.fillStyle = entry.product !== null ? palette.background : palette.card;
    ctx.fill();
    ctx.save();
    if (entry.product === null) {
      ctx.setLineDash([5, 4]);
    }
    ctx.strokeStyle = entry.product !== null ? palette.border : palette.input;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.mutedForeground;
    ctx.font = `600 11px ${FONT_STACK}`;
    ctx.fillText(entry.categoryLabel.toUpperCase(), 1038, slotY + 24);

    const costText = formatSlotCostText(entry.product);
    ctx.fillStyle = palette.foreground;
    ctx.font = `700 15px ${FONT_STACK}`;
    const costW = ctx.measureText(costText).width;
    ctx.fillText(costText, 1526 - costW, slotY + 46);

    if (entry.product !== null) {
      ctx.fillStyle = palette.foreground;
      ctx.font = `600 15px ${FONT_STACK}`;
      const nameStr = truncateCanvasText(ctx, formatProductDisplayName(entry.product), 460 - costW);
      ctx.fillText(nameStr, 1038, slotY + 47);
    } else {
      ctx.fillStyle = palette.mutedForeground;
      ctx.font = `400 14px ${FONT_STACK}`;
      ctx.fillText("Not selected", 1038, slotY + 47);
    }

    slotY += 80;
  }

  // Year-1 Upfront vs 3-Year True Cost Comparison Block (inner card text max width = 202px)
  const tcoBoxY = 690;
  const tcoSubCardMaxTextW = 202;
  drawRoundedRect(ctx, 1020, tcoBoxY, 524, 214, 14);
  ctx.fillStyle = palette.background;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = palette.foreground;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillText("Transparent Ownership Cost (Year-1 vs. 3-Year TCO)", 1040, tcoBoxY + 30);

  // Left half: Year-1 Upfront
  drawRoundedRect(ctx, 1040, tcoBoxY + 46, 234, 106, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `600 12px ${FONT_STACK}`;
  ctx.fillText("YEAR-1 UPFRONT", 1056, tcoBoxY + 72);

  const yr1AmountStr = formatUsd(tco.year1TotalUsd);
  ctx.fillStyle = palette.foreground;
  ctx.font = `700 30px ${FONT_STACK}`;
  if (ctx.measureText(yr1AmountStr).width > tcoSubCardMaxTextW) {
    ctx.font = `700 24px ${FONT_STACK}`;
  }
  ctx.fillText(truncateCanvasText(ctx, yr1AmountStr, tcoSubCardMaxTextW), 1056, tcoBoxY + 110);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `400 12px ${FONT_STACK}`;
  const yr1BreakdownStr = `${formatUsd(tco.upfrontHardwareUsd)} gear + ${formatUsd(tco.year1SubscriptionsUsd)} Yr-1 subs`;
  ctx.fillText(truncateCanvasText(ctx, yr1BreakdownStr, tcoSubCardMaxTextW), 1056, tcoBoxY + 136);

  // Right half: 3-Year True Cost
  drawRoundedRect(ctx, 1290, tcoBoxY + 46, 234, 106, 12);
  ctx.fillStyle = palette.safeBg;
  ctx.fill();
  ctx.strokeStyle = palette.safeStroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = palette.safeFg;
  ctx.font = `700 12px ${FONT_STACK}`;
  ctx.fillText("3-YEAR TRUE COST", 1306, tcoBoxY + 72);

  const threeYrAmountStr = formatUsd(tco.threeYearTotalUsd);
  ctx.fillStyle = palette.safeFg;
  ctx.font = `700 30px ${FONT_STACK}`;
  if (ctx.measureText(threeYrAmountStr).width > tcoSubCardMaxTextW) {
    ctx.font = `700 24px ${FONT_STACK}`;
  }
  ctx.fillText(truncateCanvasText(ctx, threeYrAmountStr, tcoSubCardMaxTextW), 1306, tcoBoxY + 110);

  ctx.fillStyle = palette.safeFg;
  ctx.font = `500 12px ${FONT_STACK}`;
  const threeYrRenewalsStr = `Includes ${formatUsd(tco.years2To3SubscriptionsUsd)} Yrs 2–3 renewals`;
  ctx.fillText(truncateCanvasText(ctx, threeYrRenewalsStr, tcoSubCardMaxTextW), 1306, tcoBoxY + 136);

  // Sub-note on PC / Missing MSRP
  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `400 12px ${FONT_STACK}`;
  const tcoFooterNote = tco.hasMissingMsrp
    ? "Excludes PC & undisclosed MSRP items · Based on verified vendor fee tiers"
    : "Includes mandatory hardware unlock tiers & 3-year software renewals (PC excluded)";
  ctx.fillText(truncateCanvasText(ctx, tcoFooterNote, 484), 1040, tcoBoxY + 184);

  // 5. Restrained Bottom-Right Watermark
  const watermark = "Built with GolfSimWiki.com";
  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `600 13px ${FONT_STACK}`;
  const wmWidth = ctx.measureText(watermark).width;
  ctx.fillText(watermark, 1544 - wmWidth, 944);

  // Export PNG Blob & download
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((generated) => {
      if (generated) {
        resolve(generated);
      } else {
        reject(new Error("Canvas failed to encode PNG image blob."));
      }
    }, "image/png");
  });

  const widthFt = Math.round(effectiveRoom.widthMm / 304.8);
  const depthFt = Math.round(effectiveRoom.depthMm / 304.8);
  const downloadName = `${fileNamePrefix}-${String(widthFt)}x${String(depthFt)}.png`;

  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = downloadName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1500);
  }
}
