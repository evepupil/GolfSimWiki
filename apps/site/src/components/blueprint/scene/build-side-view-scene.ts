import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { resolveCalloutPlacements, type CalloutExclusionZone } from "./callouts";
import { buildSideViewGolfer } from "./golfer-shapes";
import { buildSideProjectorShape, type ClampedProjectorPosition } from "./projector-shapes";
import { buildSideViewCalloutSeeds, buildWallAndTickExclusions, mapSceneRect } from "./scene-callout-seeds";
import type {
  BlueprintSideViewScene,
  SceneBallMarker,
  SceneRectItem,
  SceneSwingArcSide,
  SceneWedgeTrajectory,
  ViewportPoint,
  ViewportRect,
} from "./types";
import { buildGridAndTicks, createViewportTransform } from "./viewport";

function findCubicCeilingCrossingsX(
  start: ViewportPoint,
  c1: ViewportPoint,
  c2: ViewportPoint,
  apex: ViewportPoint,
  c3: ViewportPoint,
  c4: ViewportPoint,
  end: ViewportPoint,
  ceilingY: number,
): { readonly x1: number; readonly x2: number } | null {
  if (apex.y >= ceilingY) {
    return null;
  }
  const sampleCubic = (
    p0: ViewportPoint,
    p1: ViewportPoint,
    p2: ViewportPoint,
    p3: ViewportPoint,
    t: number,
  ): ViewportPoint => {
    const u = 1 - t;
    const uu = u * u;
    const tt = t * t;
    return {
      x: uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      y: uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
    };
  };

  let leftX = start.x;
  let rightX = end.x;
  const steps = 40;

  let prev = start;
  for (let i = 1; i <= steps; i += 1) {
    const cur = sampleCubic(start, c1, c2, apex, i / steps);
    if (prev.y >= ceilingY && cur.y <= ceilingY) {
      const frac = Math.abs(cur.y - prev.y) < 0.001 ? 0 : (ceilingY - prev.y) / (cur.y - prev.y);
      leftX = prev.x + (cur.x - prev.x) * frac;
      break;
    }
    prev = cur;
  }

  prev = apex;
  for (let i = 1; i <= steps; i += 1) {
    const cur = sampleCubic(apex, c3, c4, end, i / steps);
    if (prev.y <= ceilingY && cur.y >= ceilingY) {
      const frac = Math.abs(cur.y - prev.y) < 0.001 ? 0 : (ceilingY - prev.y) / (cur.y - prev.y);
      rightX = prev.x + (cur.x - prev.x) * frac;
      break;
    }
    prev = cur;
  }

  if (rightX <= leftX + 2) {
    return null;
  }
  return { x1: leftX, x2: rightX };
}

export function buildSideViewScene(
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  width: number,
  height: number,
  compact: boolean,
  clampedProjPos: ClampedProjectorPosition,
  measureTextWidth?: (text: string, fontSize: number, fontWeight: number) => number,
): BlueprintSideViewScene {
  const { room, swing, optics, blueprint } = evaluation;
  const { sideView } = blueprint;
  const tickFontSize = compact ? 9 : 10.5;

  const overshootHeadroomMm =
    sideView.swingArc.ceilingOvershootMm > 0
      ? Math.min(sideView.swingArc.ceilingOvershootMm, Math.round(room.ceilingMm * 0.48))
      : 0;

  const vp = createViewportTransform({
    viewWidth: width,
    viewHeight: height,
    modelWidthMm: room.depthMm,
    modelHeightMm: room.ceilingMm,
    overshootAboveTopMm: overshootHeadroomMm,
    compact,
  });

  const { gridLines, xTicks, yTicks } = buildGridAndTicks(
    vp,
    room.depthMm,
    room.ceilingMm,
    unitSystem,
    true,
    compact,
    tickFontSize,
  );

  const rearBufferRect = mapSceneRect(vp, sideView.rearBufferZone);
  const enclosureRect: SceneRectItem = {
    id: "side-enclosure",
    rect: mapSceneRect(vp, sideView.enclosureOuterRect),
    fillTone: "secondary",
    fillOpacity: 0.36,
    strokeTone: "foreground",
    strokeOpacity: 0.55,
    strokeWidth: 1.75,
  };

  const projUnitResult = buildSideProjectorShape(vp, sideView.projectorLensPoint.yMm, clampedProjPos);
  const screenTopPt = { x: vp.toX(sideView.screenLine.x1Mm), y: vp.toY(sideView.screenLine.y1Mm) };
  const screenBotPt = { x: vp.toX(sideView.screenLine.x2Mm), y: vp.toY(sideView.screenLine.y2Mm) };

  const projectorCone = {
    id: "side-proj-cone",
    points: [projUnitResult.coneApex, screenTopPt, screenBotPt],
    fillTone: "opticsGrad" as const,
    strokeTone: "optics" as const,
    strokeWidth: 1.5,
    strokeOpacity: 0.85,
  };

  const shadowZone =
    sideView.shadowZone !== null
      ? {
          id: "side-shadow-zone",
          points: sideView.shadowZone.points.map((pt) => ({ x: vp.toX(pt.xMm), y: vp.toY(pt.yMm) })),
          fillTone: optics.shadowStatus,
          hatch: optics.shadowStatus === "danger" ? ("danger" as const) : ("warn" as const),
          strokeTone: optics.shadowStatus,
          strokeWidth: 1.75,
          strokeDash: [4, 3],
        }
      : null;

  const arc = sideView.swingArc;
  const visualPeakYMm =
    arc.peakYMm < 0 ? -Math.min(Math.abs(arc.peakYMm), Math.round(room.ceilingMm * 0.45)) : arc.peakYMm;
  const startPx = { x: vp.toX(arc.startPoint.xMm), y: vp.toY(arc.startPoint.yMm) };
  const endPx = { x: vp.toX(arc.endPoint.xMm), y: vp.toY(arc.endPoint.yMm) };
  const apexPx = { x: vp.toX(arc.apexPoint.xMm), y: vp.toY(visualPeakYMm) };

  const scaleControlY = (rawY: number): number => {
    if (arc.peakYMm >= 0 || visualPeakYMm === arc.peakYMm) {
      return rawY;
    }
    const t = (rawY - arc.peakYMm) / Math.max(1, arc.startPoint.yMm - arc.peakYMm);
    return visualPeakYMm + t * (arc.startPoint.yMm - visualPeakYMm);
  };

  const c1Px = { x: vp.toX(arc.controlPoints[0].xMm), y: vp.toY(scaleControlY(arc.controlPoints[0].yMm)) };
  const c2Px = { x: vp.toX(arc.controlPoints[1].xMm), y: vp.toY(visualPeakYMm) };
  const c3Px = { x: vp.toX(arc.controlPoints[2].xMm), y: vp.toY(visualPeakYMm) };
  const c4Px = { x: vp.toX(arc.controlPoints[3].xMm), y: vp.toY(scaleControlY(arc.controlPoints[3].yMm)) };

  const ballSideXMm = sideView.golferSilhouette.xMm;
  const footYMm = sideView.golferSilhouette.footYMm;
  const headTopYMm = sideView.golferSilhouette.headTopYMm;
  const golferHMm = Math.max(600, footYMm - headTopYMm);
  const minStancePadMm = Math.round(room.depthMm * 0.05);
  const stanceCenterXMm = Math.min(
    Math.max(optics.screenPlaneYMm + minStancePadMm, room.depthMm - minStancePadMm),
    ballSideXMm + Math.round(golferHMm * 0.115),
  );

  const ceilingLineY = vp.roomRect.y;
  const ceilingCrossSpan = !swing.canSwingDriver
    ? findCubicCeilingCrossingsX(startPx, c1Px, c2Px, apexPx, c3Px, c4Px, endPx, ceilingLineY)
    : null;

  const collisionBandRect: ViewportRect | null =
    !swing.canSwingDriver && endPx.x > startPx.x
      ? {
          x: ceilingCrossSpan ? ceilingCrossSpan.x1 : startPx.x,
          y: ceilingLineY,
          width: Math.max(8, ceilingCrossSpan ? ceilingCrossSpan.x2 - ceilingCrossSpan.x1 : endPx.x - startPx.x),
          height: Math.min(
            vp.roomRect.height * 0.28,
            Math.max(vp.scaleMm(90), vp.scaleMm(Math.abs(swing.driverMarginMm) * 0.6)),
          ),
        }
      : null;

  const swingArc: SceneSwingArcSide = {
    start: startPx,
    c1: c1Px,
    c2: c2Px,
    apex: apexPx,
    c3: c3Px,
    c4: c4Px,
    end: endPx,
    fillClosePoints: [
      { x: vp.toX(stanceCenterXMm + 120), y: vp.toY(footYMm - golferHMm * 0.46) },
      { x: vp.toX(ballSideXMm), y: vp.toY(footYMm - 30) },
    ],
    status: arc.status,
    dashed: arc.status !== "safe",
    ceilingOvershootMm: arc.ceilingOvershootMm,
    ceilingLineY,
    ceilingCrossSpan,
    collisionBandRect,
  };

  const screenLine = {
    id: "side-screen-line",
    x1: screenTopPt.x,
    y1: screenTopPt.y,
    x2: screenBotPt.x,
    y2: screenBotPt.y,
    strokeTone: "brand" as const,
    strokeWidth: 4.25,
  };

  const matRectRaw = mapSceneRect(vp, sideView.hittingMatRect);
  const hittingMatRect: SceneRectItem = {
    id: "side-hitting-mat",
    rect: {
      x: matRectRaw.x,
      y: Math.min(vp.roomRect.y + vp.roomRect.height - Math.max(4, matRectRaw.height), matRectRaw.y),
      width: matRectRaw.width,
      height: Math.max(4, matRectRaw.height),
    },
    radius: 2,
    fillTone: "safe",
    strokeTone: "none",
  };

  const obstacles: SceneRectItem[] = sideView.obstacleShapes.map((obs, idx) => ({
    id: `side-obs-${obs.kind}-${String(idx)}`,
    rect: mapSceneRect(vp, obs.rect),
    fillTone: obs.severity,
    hatch: obs.severity,
    strokeTone: obs.severity,
    strokeWidth: 2,
    ...(obs.severity === "warn" ? { strokeDash: [4, 4] } : {}),
  }));

  let wedgeTrajectory: SceneWedgeTrajectory | null = null;
  const wedgeStartMm = sideView.wedgeTrajectory.startPoint;
  const wedgeEndMm = sideView.wedgeTrajectory.endPoint;
  if (wedgeStartMm.xMm > wedgeEndMm.xMm + 120) {
    const wStart = { x: vp.toX(wedgeStartMm.xMm), y: vp.toY(wedgeStartMm.yMm) };
    const wEnd = { x: vp.toX(wedgeEndMm.xMm), y: vp.toY(wedgeEndMm.yMm) };
    const wArcR = Math.max(10, Math.min(24, vp.scaleMm(260)));
    const wAngleRad = (sideView.wedgeTrajectory.launchAngleDeg * Math.PI) / 180;
    const wMidX = wStart.x * 0.65 + wEnd.x * 0.35;
    const wMidY = wStart.y * 0.65 + wEnd.y * 0.35;
    const labelFontSize = compact ? 9 : 10;
    const hasLeftSpace = wMidX - (screenTopPt.x + 8) >= 64;

    wedgeTrajectory = {
      start: wStart,
      end: wEnd,
      arcRadius: wArcR,
      arcStartPoint: { x: wStart.x - wArcR, y: wStart.y },
      arcEndPoint: {
        x: wStart.x - wArcR * Math.cos(wAngleRad),
        y: wStart.y - wArcR * Math.sin(wAngleRad),
      },
      launchAngleDeg: sideView.wedgeTrajectory.launchAngleDeg,
      hitsProjector: sideView.wedgeTrajectory.hitsProjector,
      hitsBareCeiling: sideView.wedgeTrajectory.hitsBareCeiling,
      tone: sideView.wedgeTrajectory.hitsProjector ? "warn" : "brand",
      labelText: compact ? null : `${String(sideView.wedgeTrajectory.launchAngleDeg)}° Wedge`,
      labelPos: {
        x: hasLeftSpace ? wMidX - 8 : Math.min(vp.roomRect.x + vp.roomRect.width - 8, wMidX + 10),
        y: Math.min(vp.roomRect.y + vp.roomRect.height - 20, Math.max(vp.roomRect.y + 18, wMidY + 4)),
      },
      labelAlign: hasLeftSpace ? "end" : "start",
      fontSize: labelFontSize,
    };
  }

  const golfer = buildSideViewGolfer(vp, stanceCenterXMm, headTopYMm, footYMm);
  const launchMonitorZone: SceneRectItem | null =
    sideView.launchMonitorZone !== null
      ? {
          id: "side-lm-zone",
          rect: mapSceneRect(vp, sideView.launchMonitorZone.rect),
          radius: Math.max(2, vp.scaleMm(24)),
          fillTone: sideView.launchMonitorZone.status === "safe" ? "card" : sideView.launchMonitorZone.status,
          ...(sideView.launchMonitorZone.status === "danger"
            ? { hatch: "danger" as const }
            : sideView.launchMonitorZone.status === "warn"
              ? { hatch: "warn" as const }
              : {}),
          strokeTone: sideView.launchMonitorZone.status === "safe" ? "foreground" : sideView.launchMonitorZone.status,
          strokeWidth: 1.75,
          ...(sideView.launchMonitorZone.status === "warn" ? { strokeDash: [4, 4] } : {}),
        }
      : null;
  const rawMountRect = mapSceneRect(vp, sideView.projectorMountZone.rect);
  const projectorMountZone: SceneRectItem = {
    id: "side-proj-mount-zone",
    rect: {
      ...rawMountRect,
      width: Math.min(rawMountRect.width, Math.max(0, vp.roomRect.x + vp.roomRect.width - rawMountRect.x)),
    },
    fillTone: sideView.projectorMountZone.status === "safe" ? "optics" : sideView.projectorMountZone.status,
    fillOpacity: 0.5,
    ...(sideView.projectorMountZone.status === "danger"
      ? { hatch: "danger" as const }
      : sideView.projectorMountZone.status === "warn"
        ? { hatch: "warn" as const }
        : {}),
    strokeTone: sideView.projectorMountZone.status === "safe" ? "optics" : sideView.projectorMountZone.status,
    strokeWidth: 1.25,
    strokeDash: [3, 3],
  };

  const ballMarker: SceneBallMarker = {
    id: "side-ball",
    center: {
      x: vp.toX(ballSideXMm),
      y: vp.toY(footYMm) - Math.max(2.5, vp.scaleMm(28)),
    },
    radius: Math.max(2.5, Math.min(5, vp.scaleMm(34))),
  };

  const seeds = buildSideViewCalloutSeeds(
    evaluation,
    unitSystem,
    compact,
    vp,
    apexPx,
    ceilingLineY,
    screenTopPt,
    projUnitResult.coneApex,
    ballMarker.center,
    projUnitResult.unit.bodyRect,
    clampedProjPos.isRearClamped,
  );

  const exclusions: CalloutExclusionZone[] = [
    ...buildWallAndTickExclusions(vp, compact),
    {
      rect: {
        x: screenTopPt.x - 8,
        y: screenTopPt.y - 4,
        width: 16,
        height: Math.max(10, screenBotPt.y - screenTopPt.y + 8),
      },
      penalty: 1800,
    },
    { rect: golfer.bounds, penalty: 800 },
    { rect: projUnitResult.unit.bodyRect, penalty: 1100 },
    ...(launchMonitorZone !== null ? [{ rect: launchMonitorZone.rect, penalty: 900 }] : []),
  ];

  const callouts = resolveCalloutPlacements({
    viewWidth: width,
    viewHeight: height,
    compact,
    seeds,
    exclusions,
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
    enclosureRect,
    projectorCone,
    shadowZone,
    swingArc,
    screenLine,
    hittingMatRect,
    obstacles,
    wedgeTrajectory,
    golfer,
    launchMonitorZone,
    projectorMountZone,
    projectorUnit: projUnitResult.unit,
    ballMarker,
    callouts,
    tickFontSize,
  };
}
