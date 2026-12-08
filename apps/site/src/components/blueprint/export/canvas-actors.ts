import {
  SIDE_GOLFER_CAD,
  type SceneGolferSide,
  type SceneGolferTop,
  type SceneProjectorSide,
  type SceneProjectorTop,
} from "../scene";
import { drawSceneLine } from "./canvas-primitives";
import { drawRoundedRect, toneColorsFor, traceCanvasPathCommands, type CanvasThemePalette } from "./canvas-theme";

export function drawTopGolfer(
  ctx: CanvasRenderingContext2D,
  golfer: SceneGolferTop,
  palette: CanvasThemePalette,
): void {
  ctx.save();
  if (golfer.ghost) {
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = palette.mutedForeground;
    ctx.lineWidth = 1.1;
    for (const shoe of golfer.shoes) {
      ctx.save();
      ctx.translate(shoe.pivot.x, shoe.pivot.y);
      ctx.rotate((shoe.rotateDeg * Math.PI) / 180);
      ctx.translate(-shoe.pivot.x, -shoe.pivot.y);
      drawRoundedRect(ctx, shoe.rect.x, shoe.rect.y, shoe.rect.width, shoe.rect.height, shoe.radius);
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(golfer.torso.cx, golfer.torso.cy, golfer.torso.rx, golfer.torso.ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(golfer.shaft.x1, golfer.shaft.y1);
    ctx.lineTo(golfer.shaft.x2, golfer.shaft.y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(golfer.head.cx, golfer.head.cy, golfer.head.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  for (const shoe of golfer.shoes) {
    ctx.save();
    ctx.translate(shoe.pivot.x, shoe.pivot.y);
    ctx.rotate((shoe.rotateDeg * Math.PI) / 180);
    ctx.translate(-shoe.pivot.x, -shoe.pivot.y);
    drawRoundedRect(ctx, shoe.rect.x, shoe.rect.y, shoe.rect.width, shoe.rect.height, shoe.radius);
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = palette.foreground;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = palette.foreground;
    ctx.lineWidth = 1.35;
    ctx.stroke();
    ctx.restore();
  }

  if (golfer.forearms.length > 0) {
    ctx.beginPath();
    golfer.forearms.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = palette.foreground;
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = palette.foreground;
    ctx.lineWidth = 1.35;
    ctx.lineJoin = "round";
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.ellipse(golfer.torso.cx, golfer.torso.cy, golfer.torso.rx, golfer.torso.ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.2;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.65;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(golfer.shaft.x1, golfer.shaft.y1);
  ctx.lineTo(golfer.shaft.x2, golfer.shaft.y2);
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.9;
  ctx.lineCap = "round";
  ctx.stroke();

  traceCanvasPathCommands(ctx, golfer.clubheadCommands);
  ctx.save();
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(golfer.capVisor.cx, golfer.capVisor.cy, golfer.capVisor.rx, golfer.capVisor.ry, 0, 0, Math.PI * 2);
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(golfer.head.cx, golfer.head.cy, golfer.head.r, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.75;
  ctx.stroke();
  ctx.restore();
}

export function drawSideGolfer(
  ctx: CanvasRenderingContext2D,
  golfer: SceneGolferSide,
  palette: CanvasThemePalette,
): void {
  const s = golfer.scale;
  const invScale = 1 / Math.max(0.0001, s);

  ctx.save();
  ctx.translate(golfer.anchorX, golfer.headTopY);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  ctx.fillStyle = palette.card;
  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.underlayTrousers);
  ctx.fill();
  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.underlayTorso);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(
    SIDE_GOLFER_CAD.underlayHead.cx,
    SIDE_GOLFER_CAD.underlayHead.cy,
    SIDE_GOLFER_CAD.underlayHead.r,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 1.5 * invScale;
  for (const shoeCmds of [SIDE_GOLFER_CAD.leadShoe, SIDE_GOLFER_CAD.trailShoe]) {
    traceCanvasPathCommands(ctx, shoeCmds);
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = palette.foreground;
    ctx.fill();
    ctx.restore();
    ctx.stroke();
  }

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.trousers);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.65 * invScale;
  ctx.stroke();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.torso);
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.7 * invScale;
  ctx.stroke();

  drawRoundedRect(
    ctx,
    SIDE_GOLFER_CAD.belt.x,
    SIDE_GOLFER_CAD.belt.y,
    SIDE_GOLFER_CAD.belt.width,
    SIDE_GOLFER_CAD.belt.height,
    SIDE_GOLFER_CAD.belt.radius,
  );
  ctx.save();
  ctx.globalAlpha = 0.62;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.neck);
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.4 * invScale;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(SIDE_GOLFER_CAD.head.cx, SIDE_GOLFER_CAD.head.cy, SIDE_GOLFER_CAD.head.r, 0, Math.PI * 2);
  ctx.save();
  ctx.globalAlpha = 0.15;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.65 * invScale;
  ctx.stroke();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.capCrown);
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.4 * invScale;
  ctx.stroke();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.capBrim);
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.leadArm);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.24;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.6 * invScale;
  ctx.stroke();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.trailArm);
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.5 * invScale;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(SIDE_GOLFER_CAD.glove.cx, SIDE_GOLFER_CAD.glove.cy, SIDE_GOLFER_CAD.glove.r, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.lineWidth = 1.6 * invScale;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(SIDE_GOLFER_CAD.shaft.x1, SIDE_GOLFER_CAD.shaft.y1);
  ctx.lineTo(SIDE_GOLFER_CAD.shaft.x2, SIDE_GOLFER_CAD.shaft.y2);
  ctx.lineWidth = 2.2 * invScale;
  ctx.stroke();

  traceCanvasPathCommands(ctx, SIDE_GOLFER_CAD.clubhead);
  ctx.save();
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = palette.foreground;
  ctx.fill();
  ctx.restore();
  ctx.lineWidth = 1.4 * invScale;
  ctx.stroke();

  ctx.restore();
}

export function drawTopProjector(
  ctx: CanvasRenderingContext2D,
  unit: SceneProjectorTop,
  palette: CanvasThemePalette,
): void {
  const colors = unit.status === "optics" ? null : toneColorsFor(unit.status, palette);
  const stroke = colors ? colors.stroke : palette.opticsStroke;
  ctx.save();
  drawRoundedRect(ctx, unit.chassisRect.x, unit.chassisRect.y, unit.chassisRect.width, unit.chassisRect.height, 3);
  ctx.fillStyle = palette.card;
  ctx.fill();
  if (colors) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = colors.bg;
    ctx.fill();
    ctx.restore();
  }
  if (unit.status === "warn") {
    ctx.setLineDash([4, 3]);
  }
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.setLineDash([]);

  drawRoundedRect(ctx, unit.lensRect.x, unit.lensRect.y, unit.lensRect.width, unit.lensRect.height, 1.5);
  ctx.fillStyle = stroke;
  ctx.fill();
  ctx.restore();
}

export function drawSideProjector(
  ctx: CanvasRenderingContext2D,
  unit: SceneProjectorSide,
  palette: CanvasThemePalette,
): void {
  const colors = unit.status === "optics" ? null : toneColorsFor(unit.status, palette);
  const bodyStroke = colors ? colors.stroke : palette.foreground;
  const lensFill = colors ? colors.stroke : palette.opticsStroke;
  const tintFill = colors ? colors.bg : palette.opticsBg;

  ctx.save();
  drawRoundedRect(
    ctx,
    unit.mountPlateRect.x,
    unit.mountPlateRect.y,
    unit.mountPlateRect.width,
    unit.mountPlateRect.height,
    1.5,
  );
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = colors ? colors.stroke : palette.foreground;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = palette.mutedForeground;
  ctx.fillRect(unit.dropMastRect.x, unit.dropMastRect.y, unit.dropMastRect.width, unit.dropMastRect.height);
  ctx.strokeStyle = bodyStroke;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(unit.dropMastRect.x, unit.dropMastRect.y, unit.dropMastRect.width, unit.dropMastRect.height);

  ctx.translate(unit.lensPivot.x, unit.lensPivot.y);
  ctx.rotate((unit.tiltDeg * Math.PI) / 180);
  ctx.translate(-unit.lensPivot.x, -unit.lensPivot.y);

  drawRoundedRect(ctx, unit.lensRect.x, unit.lensRect.y, unit.lensRect.width, unit.lensRect.height, 2);
  ctx.fillStyle = lensFill;
  ctx.fill();
  ctx.strokeStyle = palette.card;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  drawRoundedRect(ctx, unit.bodyRect.x, unit.bodyRect.y, unit.bodyRect.width, unit.bodyRect.height, 3);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = tintFill;
  ctx.fill();
  ctx.restore();
  if (unit.status === "warn") {
    ctx.setLineDash([4, 3]);
  }
  ctx.strokeStyle = bodyStroke;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);

  for (const louver of unit.louverLines) {
    drawSceneLine(ctx, louver, palette);
  }
  ctx.restore();
}
