import type { BlueprintTopViewScene } from "../scene";
import { drawSideGolfer, drawSideProjector, drawTopGolfer, drawTopProjector } from "./canvas-actors";
import {
  drawCalloutsLayer,
  drawRulerTicks,
  drawSceneLine,
  drawSceneRect,
  drawWallCollar,
  type CanvasHatchPatterns,
} from "./canvas-primitives";
import { FONT_STACK, toneColorsFor, type CanvasThemePalette } from "./canvas-theme";

export function drawTopViewOnCanvas(
  ctx: CanvasRenderingContext2D,
  scene: BlueprintTopViewScene,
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

  if (scene.bounceBackOverlayRect !== null) {
    const bb = scene.bounceBackOverlayRect;
    ctx.save();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = palette.dangerBg;
    ctx.fillRect(bb.x, bb.y, bb.width, bb.height);
    ctx.globalAlpha = 0.65;
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = palette.dangerStroke;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(bb.x, bb.y + bb.height);
    ctx.lineTo(bb.x + bb.width, bb.y + bb.height);
    ctx.stroke();
    ctx.restore();
  }

  for (const rectItem of scene.sideClearanceRects) {
    drawSceneRect(ctx, rectItem, palette, patterns);
  }

  ctx.save();
  ctx.beginPath();
  scene.projectorCone.points.forEach((pt, idx) => {
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.fillStyle = palette.opticsBg;
  ctx.fill();
  ctx.globalAlpha = scene.projectorCone.strokeOpacity ?? 0.8;
  ctx.strokeStyle = palette.opticsStroke;
  ctx.lineWidth = scene.projectorCone.strokeWidth;
  ctx.stroke();
  ctx.restore();

  drawSceneRect(ctx, scene.enclosureRect, palette, patterns);
  drawSceneLine(ctx, scene.screenLine, palette);
  drawSceneLine(ctx, scene.centerline, palette);

  const envColors = toneColorsFor(scene.swingEnvelope.strokeTone, palette);
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(
    scene.swingEnvelope.cx,
    scene.swingEnvelope.cy,
    scene.swingEnvelope.rx,
    scene.swingEnvelope.ry,
    0,
    0,
    Math.PI * 2,
  );
  ctx.save();
  ctx.globalAlpha = scene.swingEnvelope.fillOpacity;
  ctx.fillStyle = scene.swingEnvelope.hatch === "danger" ? patterns.danger : envColors.bg;
  ctx.fill();
  ctx.restore();
  if (scene.swingEnvelope.strokeDash) {
    ctx.setLineDash([...scene.swingEnvelope.strokeDash]);
  }
  ctx.strokeStyle = envColors.stroke;
  ctx.lineWidth = scene.swingEnvelope.strokeWidth;
  ctx.stroke();
  ctx.restore();

  drawSceneRect(ctx, scene.hittingMatRect, palette, patterns);
  for (const strip of scene.hittingStripRects) {
    drawSceneRect(ctx, strip, palette, patterns);
  }
  if (scene.hittingZoneRect !== null) {
    drawSceneRect(ctx, scene.hittingZoneRect, palette, patterns);
  }

  for (const golfer of scene.golfers) {
    drawTopGolfer(ctx, golfer, palette);
  }

  drawSceneRect(ctx, scene.projectorMountZone, palette, patterns);
  drawTopProjector(ctx, scene.projectorUnit, palette);
  if (scene.launchMonitorDistanceLine !== null) {
    drawSceneLine(ctx, scene.launchMonitorDistanceLine, palette);
  }
  drawSceneRect(ctx, scene.launchMonitorZone, palette, patterns);

  for (const obs of scene.obstacles) {
    drawSceneRect(ctx, obs, palette, patterns);
  }

  if (scene.offsetArrow !== null) {
    ctx.beginPath();
    ctx.arc(
      scene.offsetArrow.originDot.x,
      scene.offsetArrow.originDot.y,
      scene.offsetArrow.originRadius,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.strokeStyle = palette.mutedForeground;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    for (const seg of scene.offsetArrow.segments) {
      drawSceneLine(ctx, seg, palette);
    }
  }

  for (const ball of scene.ballMarkers) {
    ctx.beginPath();
    ctx.arc(ball.center.x, ball.center.y, ball.radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.card;
    ctx.fill();
    ctx.strokeStyle = palette.foreground;
    ctx.lineWidth = 2.25;
    ctx.stroke();

    if (ball.handednessTag !== undefined && ball.tagPos !== undefined) {
      ctx.save();
      ctx.fillStyle = palette.foreground;
      ctx.font = `700 9px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.fillText(ball.handednessTag, ball.tagPos.x, ball.tagPos.y);
      ctx.restore();
    }
  }

  ctx.restore();

  ctx.strokeStyle = palette.foreground;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(scene.roomRect.x, scene.roomRect.y, scene.roomRect.width, scene.roomRect.height);

  drawRulerTicks(ctx, scene.xTicks, scene.yTicks, scene.tickFontSize, palette);
  drawCalloutsLayer(ctx, scene.callouts, palette);
  ctx.restore();
}

export { drawSideGolfer, drawSideProjector };
