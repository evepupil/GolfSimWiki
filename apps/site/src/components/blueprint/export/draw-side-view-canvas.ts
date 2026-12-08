import type { BlueprintSideViewScene } from "../scene";
import { drawSideGolfer, drawSideProjector } from "./canvas-actors";
import {
  drawCalloutsLayer,
  drawRulerTicks,
  drawSceneLine,
  drawSceneRect,
  drawWallCollar,
  type CanvasHatchPatterns,
} from "./canvas-primitives";
import { FONT_STACK, colorWithAlpha, toneColorsFor, type CanvasThemePalette } from "./canvas-theme";

export function drawSideViewOnCanvas(
  ctx: CanvasRenderingContext2D,
  scene: BlueprintSideViewScene,
  palette: CanvasThemePalette,
  patterns: CanvasHatchPatterns,
  offsetX: number,
  offsetY: number,
): void {
  drawWallCollar(ctx, scene.wallCollar, palette, patterns, offsetX, offsetY);

  ctx.save();
  ctx.translate(offsetX, offsetY);

  ctx.save();
  ctx.beginPath();
  ctx.rect(scene.roomRect.x, scene.roomRect.y, scene.roomRect.width, scene.roomRect.height);
  ctx.clip();

  for (const line of scene.gridLines) {
    drawSceneLine(ctx, line, palette);
  }

  ctx.fillStyle = patterns.buffer;
  ctx.fillRect(scene.rearBufferRect.x, scene.rearBufferRect.y, scene.rearBufferRect.width, scene.rearBufferRect.height);

  drawSceneRect(ctx, scene.enclosureRect, palette, patterns);

  const apexPt = scene.projectorCone.points[0];
  const screenTopPt = scene.projectorCone.points[1];
  if (apexPt && screenTopPt) {
    ctx.save();
    ctx.beginPath();
    scene.projectorCone.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    const grad = ctx.createLinearGradient(
      apexPt.x,
      apexPt.y,
      screenTopPt.x,
      (screenTopPt.y + scene.roomRect.y + scene.roomRect.height) / 2,
    );
    grad.addColorStop(0, colorWithAlpha(palette.opticsStroke, 0.26));
    grad.addColorStop(1, colorWithAlpha(palette.opticsStroke, 0.08));
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.globalAlpha = scene.projectorCone.strokeOpacity ?? 0.85;
    ctx.strokeStyle = palette.opticsStroke;
    ctx.lineWidth = scene.projectorCone.strokeWidth;
    ctx.stroke();
    ctx.restore();
  }

  if (scene.shadowZone !== null) {
    const shColors = toneColorsFor(scene.shadowZone.strokeTone, palette);
    ctx.save();
    ctx.beginPath();
    scene.shadowZone.points.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fillStyle = scene.shadowZone.hatch === "danger" ? patterns.danger : patterns.warn;
    ctx.fill();
    if (scene.shadowZone.strokeDash) {
      ctx.setLineDash([...scene.shadowZone.strokeDash]);
    }
    ctx.strokeStyle = shColors.stroke;
    ctx.lineWidth = scene.shadowZone.strokeWidth;
    ctx.stroke();
    ctx.restore();
  }

  const arc = scene.swingArc;
  if (arc.collisionBandRect !== null) {
    const cb = arc.collisionBandRect;
    ctx.fillStyle = patterns.danger;
    ctx.fillRect(cb.x, cb.y, cb.width, cb.height);
    ctx.strokeStyle = palette.dangerStroke;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(cb.x, cb.y, cb.width, cb.height);
  }

  drawSceneLine(ctx, scene.screenLine, palette);
  drawSceneRect(ctx, scene.hittingMatRect, palette, patterns);

  for (const obs of scene.obstacles) {
    drawSceneRect(ctx, obs, palette, patterns);
  }

  if (scene.wedgeTrajectory !== null) {
    const wt = scene.wedgeTrajectory;
    const wStroke = wt.tone === "warn" ? palette.warnStroke : palette.brand;
    const wTextColor = wt.tone === "warn" ? palette.warnFg : palette.brand;
    drawSceneLine(
      ctx,
      {
        id: "canvas-wedge",
        x1: wt.start.x,
        y1: wt.start.y,
        x2: wt.end.x,
        y2: wt.end.y,
        strokeTone: wt.tone === "warn" ? "warn" : "brand",
        strokeWidth: 1.75,
        strokeDash: [6, 4],
        strokeOpacity: 0.88,
        arrowEnd: true,
      },
      palette,
    );

    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.strokeStyle = wStroke;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.arc(wt.start.x, wt.start.y, wt.arcRadius, Math.PI, Math.PI + (wt.launchAngleDeg * Math.PI) / 180);
    ctx.stroke();
    ctx.restore();

    if (wt.labelText !== null) {
      ctx.save();
      ctx.fillStyle = wTextColor;
      ctx.font = `600 ${String(wt.fontSize)}px ${FONT_STACK}`;
      ctx.textAlign = wt.labelAlign === "end" ? "right" : "left";
      ctx.fillText(wt.labelText, wt.labelPos.x, wt.labelPos.y);
      ctx.restore();
    }
  }

  const arcColors = toneColorsFor(arc.status, palette);
  const traceArc = (): void => {
    ctx.beginPath();
    ctx.moveTo(arc.start.x, arc.start.y);
    ctx.bezierCurveTo(arc.c1.x, arc.c1.y, arc.c2.x, arc.c2.y, arc.apex.x, arc.apex.y);
    ctx.bezierCurveTo(arc.c3.x, arc.c3.y, arc.c4.x, arc.c4.y, arc.end.x, arc.end.y);
  };

  ctx.save();
  traceArc();
  ctx.lineTo(arc.fillClosePoints[0].x, arc.fillClosePoints[0].y);
  ctx.lineTo(arc.fillClosePoints[1].x, arc.fillClosePoints[1].y);
  ctx.closePath();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = arcColors.bg;
  ctx.fill();
  ctx.restore();

  ctx.save();
  traceArc();
  if (arc.dashed) {
    ctx.setLineDash([5, 4]);
  }
  ctx.strokeStyle = arcColors.stroke;
  ctx.lineWidth = 2.25;
  ctx.stroke();
  ctx.restore();

  drawSideGolfer(ctx, scene.golfer, palette);
  if (scene.launchMonitorZone !== null) {
    drawSceneRect(ctx, scene.launchMonitorZone, palette, patterns);
  }
  drawSceneRect(ctx, scene.projectorMountZone, palette, patterns);
  drawSideProjector(ctx, scene.projectorUnit, palette);

  ctx.beginPath();
  ctx.arc(scene.ballMarker.center.x, scene.ballMarker.center.y, scene.ballMarker.radius, 0, Math.PI * 2);
  ctx.fillStyle = palette.card;
  ctx.fill();
  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.1;
  ctx.stroke();

  ctx.restore();

  if (arc.ceilingOvershootMm > 0 && arc.apex.y < arc.ceilingLineY) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, scene.viewWidth, Math.max(0, arc.ceilingLineY));
    ctx.clip();

    ctx.beginPath();
    ctx.moveTo(arc.start.x, arc.start.y);
    ctx.bezierCurveTo(arc.c1.x, arc.c1.y, arc.c2.x, arc.c2.y, arc.apex.x, arc.apex.y);
    ctx.bezierCurveTo(arc.c3.x, arc.c3.y, arc.c4.x, arc.c4.y, arc.end.x, arc.end.y);
    ctx.closePath();
    ctx.save();
    ctx.globalAlpha = 0.32;
    ctx.fillStyle = palette.dangerBg;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(arc.start.x, arc.start.y);
    ctx.bezierCurveTo(arc.c1.x, arc.c1.y, arc.c2.x, arc.c2.y, arc.apex.x, arc.apex.y);
    ctx.bezierCurveTo(arc.c3.x, arc.c3.y, arc.c4.x, arc.c4.y, arc.end.x, arc.end.y);
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = palette.dangerStroke;
    ctx.lineWidth = 2.15;
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(scene.roomRect.x, scene.roomRect.y, scene.roomRect.width, scene.roomRect.height);

  drawRulerTicks(ctx, scene.xTicks, scene.yTicks, scene.tickFontSize, palette);
  drawCalloutsLayer(ctx, scene.callouts, palette);
  ctx.restore();
}
