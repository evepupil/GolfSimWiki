import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { formatBlueprintDimension } from "../blueprint-helpers";
import { buildBlueprintScene, type SceneLegendItem } from "../scene";
import { createCanvasPatterns, type CanvasHatchPatterns } from "./canvas-primitives";
import { FONT_STACK, drawCanvasVectorStatusIcon, drawRoundedRect, type CanvasThemePalette } from "./canvas-theme";
import { drawSideViewOnCanvas } from "./draw-side-view-canvas";
import { drawTopViewOnCanvas } from "./draw-top-view-canvas";

function drawLegendStripOnCanvas(
  ctx: CanvasRenderingContext2D,
  items: readonly SceneLegendItem[],
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
  patterns: CanvasHatchPatterns,
  x: number,
  y: number,
  width: number,
): void {
  ctx.save();
  ctx.font = `500 11px ${FONT_STACK}`;
  let cursorX = x;
  const centerY = y + 8;

  for (const item of items) {
    if (item.icon !== "none") {
      const iconColor =
        item.icon === "check" ? palette.safeFg : item.icon === "warn" ? palette.warnFg : palette.dangerFg;
      drawCanvasVectorStatusIcon(ctx, item.icon, cursorX, centerY - 5, 10, iconColor);
      cursorX += 13;
    }

    if (item.swatchKind === "safe-line") {
      ctx.fillStyle = palette.safeStroke;
      ctx.fillRect(cursorX, centerY - 1, 14, 2);
      cursorX += 18;
    } else if (item.swatchKind === "warn-dash") {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = palette.warnStroke;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cursorX, centerY);
      ctx.lineTo(cursorX + 14, centerY);
      ctx.stroke();
      ctx.restore();
      cursorX += 18;
    } else if (item.swatchKind === "danger-hatch") {
      ctx.fillStyle = patterns.danger;
      ctx.fillRect(cursorX, centerY - 5, 10, 10);
      ctx.strokeStyle = palette.dangerStroke;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(cursorX, centerY - 5, 10, 10);
      cursorX += 14;
    } else if (item.swatchKind === "optics-cone") {
      drawRoundedRect(ctx, cursorX, centerY - 5, 10, 10, 2);
      ctx.fillStyle = palette.opticsBg;
      ctx.fill();
      ctx.strokeStyle = palette.opticsStroke;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      cursorX += 14;
    } else if (item.swatchKind === "wedge-dash") {
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = palette.brand;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cursorX, centerY);
      ctx.lineTo(cursorX + 14, centerY);
      ctx.stroke();
      ctx.restore();
      cursorX += 18;
    }

    ctx.fillStyle = palette.mutedForeground;
    ctx.fillText(item.label, cursorX, centerY + 3.5);
    cursorX += ctx.measureText(item.label).width + 14;
  }

  const gridNote = `Grid: ${unitSystem === "metric" ? "0.5 m" : "1 ft"}`;
  const gridW = ctx.measureText(gridNote).width;
  if (cursorX + gridW <= x + width) {
    ctx.fillStyle = palette.mutedForeground;
    ctx.fillText(gridNote, x + width - gridW, centerY + 3.5);
  }
  ctx.restore();
}

export function drawDualBlueprintsOnCanvas(
  ctx: CanvasRenderingContext2D,
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
  panelX: number,
  panelY: number,
  panelW: number,
  panelH: number,
): void {
  const { room } = evaluation;
  const patterns = createCanvasPatterns(ctx, palette);

  const subGap = 18;
  const subW = (panelW - subGap) / 2;
  const headerH = 28;
  const legendH = 22;
  const drawH = panelH - headerH - legendH;

  const measureTextWidth = (text: string, fontSize: number, fontWeight: number): number => {
    ctx.save();
    ctx.font = `${String(fontWeight)} ${String(fontSize)}px ${FONT_STACK}`;
    const w = ctx.measureText(text).width;
    ctx.restore();
    return w;
  };

  const scene = buildBlueprintScene({
    evaluation,
    unitSystem,
    topViewportSize: { width: subW, height: drawH },
    sideViewportSize: { width: subW, height: drawH },
    compact: false,
    measureTextWidth,
  });

  const topBoxX = panelX;
  const topBoxY = panelY;
  ctx.fillStyle = palette.foreground;
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText("TOP VIEW (PLAN)", topBoxX + 4, topBoxY + 18);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 12px ${FONT_STACK}`;
  const topDimText = `${formatBlueprintDimension(room.widthMm, unitSystem)} W × ${formatBlueprintDimension(room.depthMm, unitSystem)} D`;
  ctx.fillText(topDimText, topBoxX + subW - ctx.measureText(topDimText).width - 4, topBoxY + 18);

  drawRoundedRect(ctx, topBoxX, topBoxY + headerH, subW, drawH, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  drawTopViewOnCanvas(ctx, scene.topView, palette, patterns, topBoxX, topBoxY + headerH);

  const sideBoxX = panelX + subW + subGap;
  const sideBoxY = panelY;
  ctx.fillStyle = palette.foreground;
  ctx.font = `600 13px ${FONT_STACK}`;
  ctx.fillText("SIDE VIEW (ELEVATION)", sideBoxX + 4, sideBoxY + 18);

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 12px ${FONT_STACK}`;
  const sideDimText = `${formatBlueprintDimension(room.depthMm, unitSystem)} D × ${formatBlueprintDimension(room.ceilingMm, unitSystem)} H`;
  ctx.fillText(sideDimText, sideBoxX + subW - ctx.measureText(sideDimText).width - 4, sideBoxY + 18);

  drawRoundedRect(ctx, sideBoxX, sideBoxY + headerH, subW, drawH, 12);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  drawSideViewOnCanvas(ctx, scene.sideView, palette, patterns, sideBoxX, sideBoxY + headerH);
  drawLegendStripOnCanvas(
    ctx,
    scene.legendItems,
    unitSystem,
    palette,
    patterns,
    panelX,
    panelY + headerH + drawH + 8,
    panelW,
  );
}
