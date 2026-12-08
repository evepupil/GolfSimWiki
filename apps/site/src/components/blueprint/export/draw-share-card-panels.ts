import type { UnitSystem } from "@golfsim/catalog";
import type { BuildCompatibilityReport, RoomEvaluationResult } from "@golfsim/sim-core";
import { BRAND_LOGO_ARC_PATH, BRAND_LOGO_BALL, BRAND_LOGO_G_PATH } from "@/components/shell/brand-logo-mark";
import {
  formatBlueprintDimension,
  formatBlueprintSmallLength,
  formatHandednessLabel,
  formatUnitAwareSummaryPill,
} from "../blueprint-helpers";
import { layoutPillRows, type SizedPillInput } from "../scene";
import {
  FONT_STACK,
  drawCanvasVectorStatusIcon,
  drawRoundedRect,
  statusBadgeLabel,
  statusIconKind,
  toneColorsFor,
  truncateCanvasText,
  type CanvasThemePalette,
} from "./canvas-theme";
import { drawDualBlueprintsOnCanvas } from "./draw-blueprint-canvas";
import { drawRightRigAndTcoCard } from "./draw-share-card-rig";

export const SHARE_CARD_WIDTH = 1600;
export const SHARE_CARD_HEIGHT = 1000;

function drawHeaderCard(
  ctx: CanvasRenderingContext2D,
  report: BuildCompatibilityReport,
  roomEvaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
): void {
  const { effectiveRoom, overallStatus } = report;

  drawRoundedRect(ctx, 32, 28, 1536, 92, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  const overallBadge = toneColorsFor(overallStatus, palette);
  const overallIcon = statusIconKind(overallStatus);
  const overallText =
    overallStatus === "safe"
      ? "ALL CHECKS CLEAR"
      : overallStatus === "warn"
        ? "COMPATIBLE WITH NOTES"
        : "CLEARANCE CONFLICT";
  ctx.font = `700 13px ${FONT_STACK}`;
  const iconSize = 12;
  const badgeW = ctx.measureText(overallText).width + 32 + iconSize + 6;
  const badgeX = 1568 - 24 - badgeW;
  const maxHeaderTextW = Math.max(320, badgeX - 140);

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

  const roomSubtitle = [
    `${formatBlueprintDimension(effectiveRoom.widthMm, unitSystem)} W × ${formatBlueprintDimension(effectiveRoom.depthMm, unitSystem)} D × ${formatBlueprintDimension(effectiveRoom.ceilingMm, unitSystem)} H`,
    `Golfer ${formatBlueprintDimension(effectiveRoom.golferHeightMm, unitSystem)} (${formatHandednessLabel(effectiveRoom.handedness)})`,
    `Mat ${formatBlueprintSmallLength(effectiveRoom.matThicknessMm, unitSystem, 1)}`,
    `${roomEvaluation.optics.aspectRatio} Screen`,
  ].join("  ·  ");

  ctx.fillStyle = palette.mutedForeground;
  ctx.font = `500 15px ${FONT_STACK}`;
  ctx.fillText(truncateCanvasText(ctx, roomSubtitle, maxHeaderTextW), 124, 98);

  ctx.font = `700 13px ${FONT_STACK}`;
  drawRoundedRect(ctx, badgeX, 55, badgeW, 38, 19);
  ctx.fillStyle = overallBadge.bg;
  ctx.fill();
  ctx.save();
  if (overallStatus === "warn") {
    ctx.setLineDash([4, 3]);
  }
  ctx.strokeStyle = overallBadge.stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  drawCanvasVectorStatusIcon(ctx, overallIcon, badgeX + 14, 68, iconSize, overallBadge.fg);
  ctx.fillStyle = overallBadge.fg;
  ctx.fillText(overallText, badgeX + 14 + iconSize + 6, 79);
}

interface RenderableSummaryPill extends SizedPillInput {
  readonly label: string;
  readonly status: RoomEvaluationResult["overallStatus"];
}

function drawLeftBlueprintAndAuditCard(
  ctx: CanvasRenderingContext2D,
  report: BuildCompatibilityReport,
  roomEvaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
): void {
  const { checks } = report;

  drawRoundedRect(ctx, 32, 138, 944, 830, 16);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.stroke();

  drawDualBlueprintsOnCanvas(ctx, roomEvaluation, unitSystem, palette, 56, 154, 896, 442);

  // Auto-wrapping summary pills row(s) — never discard pills (1208-6) + dual encoding (1208-24)
  ctx.font = `600 12px ${FONT_STACK}`;
  const pillH = 28;
  const pillGapX = 10;
  const pillGapY = 8;
  const maxRowW = 896;
  const iconSize = 11;
  const pillPadX = 12;

  const sizedPills: RenderableSummaryPill[] = roomEvaluation.summaryPills.map((pill) => {
    const rawLabel = formatUnitAwareSummaryPill(pill, roomEvaluation, unitSystem);
    const maxTextW = maxRowW - pillPadX * 2 - iconSize - 6;
    const label = truncateCanvasText(ctx, rawLabel, maxTextW);
    const width = Math.min(maxRowW, ctx.measureText(label).width + pillPadX * 2 + iconSize + 6);
    return { id: pill.id, status: pill.status, label, width };
  });

  const pillStartY = 612;
  const layout = layoutPillRows(sizedPills, maxRowW, pillGapX, pillH, pillGapY);

  for (const row of layout.rows) {
    for (const placed of row) {
      const px = 56 + placed.x;
      const py = pillStartY + placed.y;
      const pStyle = toneColorsFor(placed.item.status, palette);

      drawRoundedRect(ctx, px, py, placed.width, pillH, pillH / 2);
      ctx.fillStyle = pStyle.bg;
      ctx.fill();
      ctx.save();
      if (placed.item.status === "warn") {
        ctx.setLineDash([4, 3]);
      }
      ctx.strokeStyle = pStyle.stroke;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();

      drawCanvasVectorStatusIcon(
        ctx,
        statusIconKind(placed.item.status),
        px + pillPadX,
        py + (pillH - iconSize) / 2,
        iconSize,
        pStyle.fg,
      );

      ctx.fillStyle = pStyle.fg;
      ctx.font = `600 12px ${FONT_STACK}`;
      ctx.fillText(placed.item.label, px + pillPadX + iconSize + 6, py + 18);
    }
  }

  const dividerY = Math.max(664, pillStartY + layout.totalHeight + 14);
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(56, dividerY);
  ctx.lineTo(952, dividerY);
  ctx.stroke();

  const headingY = dividerY + 26;
  ctx.fillStyle = palette.foreground;
  ctx.font = `700 15px ${FONT_STACK}`;
  ctx.fillText("5-Point Physical & Software Compatibility Audit", 56, headingY);

  let checkY = headingY + 18;
  const availableAuditH = Math.max(160, 956 - checkY);
  const checkStep = Math.min(38, Math.floor(availableAuditH / Math.max(1, checks.length)));

  for (const check of checks) {
    const cStyle = toneColorsFor(check.status, palette);
    const badgeW = 94;
    const badgeH = 24;

    drawRoundedRect(ctx, 56, checkY, badgeW, badgeH, 12);
    ctx.fillStyle = cStyle.bg;
    ctx.fill();
    ctx.save();
    if (check.status === "warn") {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeStyle = cStyle.stroke;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    drawCanvasVectorStatusIcon(ctx, statusIconKind(check.status), 64, checkY + 7, 10, cStyle.fg);
    ctx.fillStyle = cStyle.fg;
    ctx.font = `700 11px ${FONT_STACK}`;
    ctx.fillText(statusBadgeLabel(check.status), 78, checkY + 16);

    ctx.fillStyle = palette.foreground;
    ctx.font = `600 13px ${FONT_STACK}`;
    const titleStr = `${check.title}: `;
    ctx.fillText(titleStr, 162, checkY + 16);
    const titleW = ctx.measureText(titleStr).width;

    ctx.fillStyle = palette.mutedForeground;
    ctx.font = `400 13px ${FONT_STACK}`;
    const maxSummaryW = Math.max(120, 952 - (162 + titleW));
    ctx.fillText(truncateCanvasText(ctx, check.summary, maxSummaryW), 162 + titleW, checkY + 16);

    checkY += checkStep;
  }
}

export function drawShareCardDocument(
  ctx: CanvasRenderingContext2D,
  report: BuildCompatibilityReport,
  roomEvaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  palette: CanvasThemePalette,
): void {
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, SHARE_CARD_WIDTH, SHARE_CARD_HEIGHT);

  drawHeaderCard(ctx, report, roomEvaluation, unitSystem, palette);
  drawLeftBlueprintAndAuditCard(ctx, report, roomEvaluation, unitSystem, palette);
  drawRightRigAndTcoCard(ctx, report, palette);
}
