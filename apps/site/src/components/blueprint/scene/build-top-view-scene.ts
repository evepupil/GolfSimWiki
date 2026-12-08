import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { resolveCalloutPlacements } from "./callouts";
import { buildTopViewGolfers } from "./golfer-shapes";
import { buildTopProjectorShape, type ClampedProjectorPosition } from "./projector-shapes";
import {
  buildTopViewCalloutSeeds,
  buildTopViewExclusions,
  buildTopViewOutsideLanes,
  mapSceneRect,
} from "./scene-callout-seeds";
import type { BlueprintTopViewScene, SceneBallMarker, SceneLineItem, SceneOffsetArrow, SceneRectItem } from "./types";
import { buildGridAndTicks, createViewportTransform } from "./viewport";

export function buildTopViewScene(
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  width: number,
  height: number,
  compact: boolean,
  clampedProjPos: ClampedProjectorPosition,
  measureTextWidth?: (text: string, fontSize: number, fontWeight: number) => number,
): BlueprintTopViewScene {
  const { room, swing, optics, blueprint } = evaluation;
  const { topView } = blueprint;
  const tickFontSize = compact ? 9 : 10.5;

  const vp = createViewportTransform({
    viewWidth: width,
    viewHeight: height,
    modelWidthMm: room.widthMm,
    modelHeightMm: room.depthMm,
    overshootAboveTopMm: 0,
    compact,
  });

  const { gridLines, xTicks, yTicks } = buildGridAndTicks(
    vp,
    room.widthMm,
    room.depthMm,
    unitSystem,
    false,
    compact,
    tickFontSize,
  );

  const rearBufferRect = mapSceneRect(vp, topView.rearBufferZone);
  const sideClearanceRects: SceneRectItem[] = topView.sideClearanceZones.map((zone, idx) => ({
    id: `side-clear-${String(idx)}`,
    rect: mapSceneRect(vp, zone),
    fillTone: "warn",
    hatch: "warn",
    strokeTone: "warn",
    strokeWidth: 1.25,
    strokeDash: [4, 4],
  }));

  // Consume topView.bounceBackZone (1208-43): highlight minimum 8' flight zone when ball violates min distance
  const bounceBackEndMm = topView.bounceBackZone.yMm + topView.bounceBackZone.heightMm;
  const bounceBackOverlayRect =
    optics.depthStatus === "danger" && optics.ballYMm < bounceBackEndMm
      ? mapSceneRect(vp, topView.bounceBackZone)
      : null;

  const rawProjVertex = topView.projectorCone.points[0] ?? {
    xMm: swing.usableCenterXMm,
    yMm: optics.screenPlaneYMm + optics.recommendedMountThrowMm,
  };
  const projUnitResult = buildTopProjectorShape(vp, rawProjVertex.xMm, clampedProjPos);

  const screenPt1 = { x: vp.toX(topView.screenLine.x1Mm), y: vp.toY(topView.screenLine.y1Mm) };
  const screenPt2 = { x: vp.toX(topView.screenLine.x2Mm), y: vp.toY(topView.screenLine.y2Mm) };

  const projectorCone = {
    id: "top-proj-cone",
    points: [projUnitResult.coneApex, screenPt1, screenPt2],
    fillTone: "optics" as const,
    strokeTone: "optics" as const,
    strokeWidth: 1.35,
    strokeOpacity: 0.8,
  };

  const enclosureRect: SceneRectItem = {
    id: "top-enclosure",
    rect: mapSceneRect(vp, topView.enclosureOuterRect),
    fillTone: "secondary",
    fillOpacity: 0.34,
    strokeTone: "foreground",
    strokeOpacity: 0.55,
    strokeWidth: 1.75,
  };

  const screenLine = {
    id: "top-screen-line",
    x1: screenPt1.x,
    y1: screenPt1.y,
    x2: screenPt2.x,
    y2: screenPt2.y,
    strokeTone: "brand" as const,
    strokeWidth: 4.25,
  };

  const centerline = {
    id: "top-centerline",
    x1: vp.toX(topView.screenCenterPoint.xMm),
    y1: screenPt1.y,
    x2: vp.toX(topView.screenCenterPoint.xMm),
    y2: vp.roomRect.y + vp.roomRect.height,
    strokeTone: "input" as const,
    strokeWidth: 1.1,
    strokeDash: [4, 4],
  };

  const swingEnvelope = {
    id: "top-swing-envelope",
    cx: vp.toX(topView.swingEnvelope.centerXMm),
    cy: vp.toY(topView.swingEnvelope.centerYMm),
    rx: Math.max(4, vp.scaleMm(topView.swingEnvelope.radiusXMm)),
    ry: Math.max(4, vp.scaleMm(topView.swingEnvelope.radiusYMm)),
    fillTone: topView.swingEnvelope.status,
    fillOpacity: topView.swingEnvelope.status === "danger" ? 0.82 : 0.36,
    ...(topView.swingEnvelope.status === "danger" ? { hatch: "danger" as const } : {}),
    strokeTone: topView.swingEnvelope.status,
    strokeWidth: 2,
    ...(topView.swingEnvelope.status === "warn" ? { strokeDash: [6, 4] } : {}),
  };

  const matRectPx = mapSceneRect(vp, topView.hittingMatRect);
  const hittingMatRect: SceneRectItem = {
    id: "top-hitting-mat",
    rect: matRectPx,
    radius: Math.max(3, vp.scaleMm(45)),
    fillTone: "mat",
    fillOpacity: 0.78,
    strokeTone: "safe",
    strokeWidth: 1.6,
  };

  const hittingStripRects: SceneRectItem[] = [];
  if (topView.hittingMatRect.widthMm >= 650) {
    const stripH = Math.max(6, vp.scaleMm(Math.max(120, topView.hittingMatRect.heightMm - 140)));
    const stripY = vp.toY(topView.hittingMatRect.yMm + 70);
    for (const [idx, ballPt] of topView.hittingBallPoints.entries()) {
      const stripLeftMm = Math.max(
        topView.hittingMatRect.xMm + 40,
        Math.min(topView.hittingMatRect.xMm + topView.hittingMatRect.widthMm - 320, ballPt.xMm - 140),
      );
      hittingStripRects.push({
        id: `top-mat-strip-${String(idx)}`,
        rect: { x: vp.toX(stripLeftMm), y: stripY, width: Math.max(5, vp.scaleMm(280)), height: stripH },
        radius: Math.max(2, vp.scaleMm(26)),
        fillTone: "matStrip",
        fillOpacity: 0.2,
        strokeTone: "safe",
        strokeOpacity: 0.55,
        strokeWidth: 1,
      });
    }
  }

  const hittingZoneRect: SceneRectItem | null =
    topView.launchMonitorPlacement.hittingZoneRect !== null
      ? {
          id: "top-lm-hitting-zone",
          rect: mapSceneRect(vp, topView.launchMonitorPlacement.hittingZoneRect),
          radius: Math.max(2, vp.scaleMm(28)),
          fillTone: "matStrip",
          fillOpacity: 0.14,
          strokeTone: "brand",
          strokeWidth: 1.5,
          strokeDash: [4, 3],
        }
      : null;

  const golfers = buildTopViewGolfers(vp, room.widthMm, room.handedness, topView.hittingBallPoints);

  const rawMountRect = mapSceneRect(vp, topView.projectorMountZone.rect);
  const projectorMountZone: SceneRectItem = {
    id: "top-proj-mount-zone",
    rect: {
      ...rawMountRect,
      height: Math.min(rawMountRect.height, Math.max(0, vp.roomRect.y + vp.roomRect.height - rawMountRect.y)),
    },
    radius: Math.max(3, vp.scaleMm(30)),
    fillTone: topView.projectorMountZone.status === "safe" ? "optics" : topView.projectorMountZone.status,
    ...(topView.projectorMountZone.status === "danger"
      ? { hatch: "danger" as const }
      : topView.projectorMountZone.status === "warn"
        ? { hatch: "warn" as const }
        : {}),
    strokeTone: topView.projectorMountZone.status === "safe" ? "optics" : topView.projectorMountZone.status,
    strokeWidth: 1.4,
    strokeDash: [3, 3],
  };

  const launchMonitorDistanceLine: SceneLineItem | null =
    topView.launchMonitorPlacement.distanceAnchorLine !== null
      ? {
          id: "top-lm-distance-line",
          x1: vp.toX(topView.launchMonitorPlacement.distanceAnchorLine.x1Mm),
          y1: vp.toY(topView.launchMonitorPlacement.distanceAnchorLine.y1Mm),
          x2: vp.toX(topView.launchMonitorPlacement.distanceAnchorLine.x2Mm),
          y2: vp.toY(topView.launchMonitorPlacement.distanceAnchorLine.y2Mm),
          strokeTone:
            topView.launchMonitorPlacement.status === "safe" ? "muted" : topView.launchMonitorPlacement.status,
          strokeWidth: 1.35,
          strokeDash: [3, 3],
          strokeOpacity: 0.85,
        }
      : null;

  const launchMonitorZone: SceneRectItem = {
    id: "top-lm-zone",
    rect: mapSceneRect(vp, topView.launchMonitorZone.rect),
    radius: Math.max(3, vp.scaleMm(30)),
    fillTone: topView.launchMonitorZone.status === "safe" ? "card" : topView.launchMonitorZone.status,
    ...(topView.launchMonitorZone.status === "danger"
      ? { hatch: "danger" as const }
      : topView.launchMonitorZone.status === "warn"
        ? { hatch: "warn" as const }
        : {}),
    strokeTone: topView.launchMonitorZone.status,
    strokeWidth: 1.75,
    ...(topView.launchMonitorZone.status === "warn" ? { strokeDash: [4, 4] } : {}),
  };

  const obstacles: SceneRectItem[] = topView.obstacleShapes.map((obs, idx) => ({
    id: `top-obs-${obs.kind}-${String(idx)}`,
    rect: mapSceneRect(vp, obs.rect),
    fillTone: obs.severity,
    hatch: obs.severity,
    strokeTone: obs.severity,
    strokeWidth: 2,
    ...(obs.severity === "warn" ? { strokeDash: [4, 4] } : {}),
  }));

  let offsetArrow: SceneOffsetArrow | null = null;
  if (topView.hittingOffsetArrow !== null) {
    const arrow = topView.hittingOffsetArrow;
    const status: "warn" | "danger" = swing.lateralStatus === "danger" ? "danger" : "warn";
    const arrowY = vp.toY(arrow.yMm);
    const centerX = vp.toX(swing.usableCenterXMm);

    offsetArrow = arrow.isBidirectional
      ? {
          originDot: { x: centerX, y: arrowY },
          originRadius: Math.max(3, vp.scaleMm(Math.max(36, Math.round(room.widthMm * 0.012)))),
          segments: [
            {
              id: "offset-arrow-left",
              x1: centerX,
              y1: arrowY,
              x2: vp.toX(arrow.fromXMm),
              y2: arrowY,
              strokeTone: status,
              strokeWidth: 2.25,
              strokeDash: [4, 4],
              arrowEnd: true,
            },
            {
              id: "offset-arrow-right",
              x1: centerX,
              y1: arrowY,
              x2: vp.toX(arrow.toXMm),
              y2: arrowY,
              strokeTone: status,
              strokeWidth: 2.25,
              strokeDash: [4, 4],
              arrowEnd: true,
            },
          ],
          status,
        }
      : {
          originDot: { x: vp.toX(arrow.fromXMm), y: arrowY },
          originRadius: Math.max(3, vp.scaleMm(Math.max(36, Math.round(room.widthMm * 0.012)))),
          segments: [
            {
              id: "offset-arrow-single",
              x1: vp.toX(arrow.fromXMm),
              y1: arrowY,
              x2: vp.toX(arrow.toXMm),
              y2: arrowY,
              strokeTone: status,
              strokeWidth: 2.25,
              strokeDash: [4, 4],
              arrowEnd: true,
            },
          ],
          status,
        };
  }

  const ballRadius = Math.max(3.5, Math.min(6.5, vp.scaleMm(Math.max(46, Math.round(room.widthMm * 0.015)))));
  const ballMarkers: SceneBallMarker[] = topView.hittingBallPoints.map((pt, idx) => {
    const center = { x: vp.toX(pt.xMm), y: vp.toY(pt.yMm) };
    const isSplit = topView.hittingBallPoints.length >= 2;
    const tag: "RH" | "LH" | undefined = isSplit ? (pt.handedness === "left" ? "LH" : "RH") : undefined;
    return {
      id: `top-ball-${pt.handedness}-${String(idx)}`,
      center,
      radius: ballRadius,
      ...(tag !== undefined
        ? {
            handednessTag: tag,
            tagPos: {
              x: center.x + (tag === "LH" ? -ballRadius - 11 : ballRadius + 11),
              y: center.y - ballRadius - 4,
            },
          }
        : {}),
    };
  });

  const outsideLanes = buildTopViewOutsideLanes(evaluation, vp, compact);
  const seeds = buildTopViewCalloutSeeds(
    evaluation,
    unitSystem,
    compact,
    vp,
    matRectPx,
    launchMonitorZone.rect,
    outsideLanes,
  );
  const exclusions = buildTopViewExclusions(
    vp,
    compact,
    screenPt1,
    screenPt2,
    golfers,
    ballMarkers,
    hittingZoneRect,
    launchMonitorZone.rect,
    obstacles,
    offsetArrow,
    projUnitResult.unit.chassisRect,
  );
  const callouts = resolveCalloutPlacements({
    viewWidth: width,
    viewHeight: height,
    compact,
    seeds,
    exclusions,
    outsideLanes,
    measureTextWidth,
  });

  return {
    viewWidth: width,
    viewHeight: height,
    roomRect: vp.roomRect,
    wallCollar: vp.wallCollar,
    gridLines,
    xTicks,
    yTicks,
    rearBufferRect,
    sideClearanceRects,
    bounceBackOverlayRect,
    projectorCone,
    enclosureRect,
    screenLine,
    centerline,
    swingEnvelope,
    hittingMatRect,
    hittingStripRects,
    hittingZoneRect,
    golfers,
    projectorMountZone,
    projectorUnit: projUnitResult.unit,
    launchMonitorDistanceLine,
    launchMonitorZone,
    obstacles,
    offsetArrow,
    ballMarkers,
    callouts,
    tickFontSize,
  };
}
