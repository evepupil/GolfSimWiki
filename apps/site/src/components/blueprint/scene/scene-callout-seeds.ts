import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import {
  resolveUnitAwareAnnotationText,
  type CalloutExclusionZone,
  type CalloutSeed,
  type OutsideLaneBounds,
} from "./callouts";
import type {
  SceneBallMarker,
  SceneGolferTop,
  SceneOffsetArrow,
  SceneRectItem,
  ViewportPoint,
  ViewportRect,
} from "./types";
import type { ViewportTransform } from "./viewport";

export function mapSceneRect(
  vp: ViewportTransform,
  rect: { readonly xMm: number; readonly yMm: number; readonly widthMm: number; readonly heightMm: number },
): ViewportRect {
  return {
    x: vp.toX(rect.xMm),
    y: vp.toY(rect.yMm),
    width: Math.max(0, vp.scaleMm(rect.widthMm)),
    height: Math.max(0, vp.scaleMm(rect.heightMm)),
  };
}

export function buildWallAndTickExclusions(vp: ViewportTransform, compact: boolean): CalloutExclusionZone[] {
  const r = vp.roomRect;
  const wt = vp.wallCollar.wallThickness;
  const band = 5;
  const zones: CalloutExclusionZone[] = [
    { rect: { x: r.x - wt, y: r.y - wt - 2, width: r.width + wt * 2, height: wt + band }, penalty: 2400 },
    { rect: { x: r.x - wt, y: r.y + r.height - 2, width: r.width + wt * 2, height: wt + band }, penalty: 2600 },
    { rect: { x: r.x - wt - 2, y: r.y - wt, width: wt + band, height: r.height + wt * 2 }, penalty: 2400 },
    { rect: { x: r.x + r.width - 2, y: r.y - wt, width: wt + band, height: r.height + wt * 2 }, penalty: 2400 },
  ];

  if (!compact) {
    zones.push({
      rect: { x: r.x - 4, y: r.y + r.height + wt, width: r.width + 8, height: 18 },
      penalty: 2200,
    });
    zones.push({
      rect: { x: Math.max(0, r.x - wt - 30), y: r.y - 4, width: 30, height: r.height + 8 },
      penalty: 2200,
    });
  }
  return zones;
}

export function buildTopViewOutsideLanes(
  evaluation: RoomEvaluationResult,
  vp: ViewportTransform,
  compact: boolean,
): OutsideLaneBounds {
  const outer = vp.wallCollar.outerRect;
  const tightInterior =
    vp.roomRect.width < 205 ||
    evaluation.blueprint.topView.obstacleShapes.length > 0 ||
    evaluation.blueprint.topView.launchMonitorPlacement.placementKind === "overhead";

  return {
    roomRect: vp.roomRect,
    leftLaneMaxX: outer.x - (compact ? 4 : 32),
    rightLaneMinX: outer.x + outer.width + 4,
    topLaneMaxY: outer.y - 4,
    bottomLaneMinY: outer.y + outer.height + (compact ? 4 : 20),
    tightInterior,
  };
}

export function buildTopViewCalloutSeeds(
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  compact: boolean,
  vp: ViewportTransform,
  matRectPx: ViewportRect,
  launchMonitorRectPx: ViewportRect,
  outsideLanes: OutsideLaneBounds,
): readonly CalloutSeed[] {
  const seeds: CalloutSeed[] = [];
  const narrowRoom = vp.roomRect.width < 150;
  const lmPlacement = evaluation.blueprint.topView.launchMonitorPlacement;
  const hasMergedLmDistance = lmPlacement.placementKind !== "generic" && lmPlacement.unitToBallMm !== null;
  const roomCenterX = vp.roomRect.x + vp.roomRect.width / 2;

  for (const ann of evaluation.blueprint.topView.annotations) {
    if (ann.id === "launch-monitor-distance" && hasMergedLmDistance) {
      continue;
    }
    if (
      compact &&
      (ann.id === "launch-monitor" ||
        ann.id === "launch-monitor-distance" ||
        ann.id === "hitting-zone" ||
        ann.id === "rear-buffer")
    ) {
      continue;
    }
    const { text, status } = resolveUnitAwareAnnotationText(ann, evaluation, unitSystem, compact);
    let anchor: ViewportPoint = { x: vp.toX(ann.xMm), y: vp.toY(ann.yMm) };
    let preferredCenter: ViewportPoint = anchor;
    let priority = 50;
    let preferOutsideWhenTight = false;

    if (ann.id === "rear-buffer") {
      preferredCenter = { x: anchor.x, y: Math.max(14, outsideLanes.topLaneMaxY - 10) };
      priority = 14;
    } else if (ann.id === "ball-to-screen") {
      if (narrowRoom) {
        preferredCenter = { x: outsideLanes.rightLaneMinX + 54, y: anchor.y };
      } else {
        const upperSafeY = Math.max(
          vp.roomRect.y + vp.scaleMm(evaluation.optics.screenPlaneYMm) + 22,
          Math.min(anchor.y, launchMonitorRectPx.y - 24),
        );
        preferredCenter = { x: roomCenterX, y: upperSafeY };
      }
      priority = 30;
    } else if (ann.id === "hitting-offset") {
      const matBottom = matRectPx.y + matRectPx.height;
      const roomBottom = vp.roomRect.y + vp.roomRect.height;
      const fitsInsideBelowMat = roomBottom - matBottom >= 34 && !narrowRoom;
      preferredCenter = {
        x: anchor.x,
        y: fitsInsideBelowMat
          ? matBottom + 18
          : Math.min(vp.viewHeight - 13, roomBottom + vp.wallCollar.wallThickness + (compact ? 14 : 29)),
      };
      priority = 10;
    } else if (ann.id === "launch-monitor") {
      const placeRight = anchor.x >= roomCenterX;
      if (narrowRoom || (outsideLanes.tightInterior && hasMergedLmDistance)) {
        preferredCenter = {
          x: placeRight ? outsideLanes.rightLaneMinX + 52 : outsideLanes.leftLaneMaxX - 52,
          y: launchMonitorRectPx.y + launchMonitorRectPx.height / 2,
        };
      } else {
        const nearRightWall =
          launchMonitorRectPx.x + launchMonitorRectPx.width > vp.roomRect.x + vp.roomRect.width - 55;
        preferredCenter = {
          x: nearRightWall ? launchMonitorRectPx.x - 42 : launchMonitorRectPx.x + launchMonitorRectPx.width / 2,
          y: Math.min(vp.roomRect.y + vp.roomRect.height - 20, launchMonitorRectPx.y + launchMonitorRectPx.height + 16),
        };
      }
      priority = 22;
    } else if (ann.id === "launch-monitor-distance") {
      const placementKind = lmPlacement.placementKind;
      preferredCenter = {
        x: narrowRoom
          ? outsideLanes.leftLaneMaxX - 56
          : placementKind === "side"
            ? launchMonitorRectPx.x + launchMonitorRectPx.width / 2
            : anchor.x + (anchor.x < roomCenterX ? 52 : -52),
        y: placementKind === "side" ? Math.max(vp.roomRect.y + 22, launchMonitorRectPx.y - 16) : anchor.y,
      };
      priority = 32;
    } else if (ann.id === "hitting-zone") {
      preferOutsideWhenTight = true;
      preferredCenter = {
        x: outsideLanes.tightInterior ? outsideLanes.rightLaneMinX + 54 : anchor.x,
        y: outsideLanes.tightInterior
          ? anchor.y + 10
          : Math.min(vp.roomRect.y + vp.roomRect.height - 22, anchor.y + 18),
      };
      priority = 60;
    } else if (ann.id.startsWith("obs-")) {
      if (ann.id === "obs-overhead_garage_opener") {
        const openerShape = evaluation.blueprint.topView.obstacleShapes.find(
          (obs) => obs.kind === "overhead_garage_opener",
        );
        if (openerShape !== undefined) {
          const obsRectPx = mapSceneRect(vp, openerShape.rect);
          anchor = {
            x: obsRectPx.x + obsRectPx.width / 2,
            y: obsRectPx.y + Math.min(obsRectPx.height * 0.24, 18),
          };
        }
      }
      preferOutsideWhenTight = outsideLanes.tightInterior;
      preferredCenter = {
        x: outsideLanes.tightInterior ? outsideLanes.leftLaneMaxX - 44 : anchor.x,
        y: outsideLanes.tightInterior ? anchor.y : anchor.y - 16,
      };
      priority = 18;
    }

    seeds.push({
      id: `top-${ann.id}`,
      text,
      status,
      anchor,
      preferredCenter,
      priority,
      ...(preferOutsideWhenTight ? { preferOutsideWhenTight } : {}),
    });
  }

  return seeds;
}

export function buildTopViewExclusions(
  vp: ViewportTransform,
  compact: boolean,
  screenPt1: ViewportPoint,
  screenPt2: ViewportPoint,
  golfers: readonly SceneGolferTop[],
  ballMarkers: readonly SceneBallMarker[],
  hittingZoneRect: SceneRectItem | null,
  launchMonitorRect: ViewportRect,
  obstacles: readonly SceneRectItem[],
  offsetArrow: SceneOffsetArrow | null,
  projectorChassisRect: ViewportRect,
): readonly CalloutExclusionZone[] {
  const zones: CalloutExclusionZone[] = [
    ...buildWallAndTickExclusions(vp, compact),
    {
      rect: {
        x: screenPt1.x - 4,
        y: screenPt1.y - 8,
        width: Math.max(8, screenPt2.x - screenPt1.x + 8),
        height: 16,
      },
      penalty: 2400,
    },
    ...golfers.map((g) => ({
      rect: {
        x: g.bounds.x - 8,
        y: g.bounds.y - 8,
        width: g.bounds.width + 16,
        height: g.bounds.height + 16,
      },
      penalty: 1600,
    })),
    ...ballMarkers.map((b) => ({
      rect: {
        x: b.center.x - b.radius - 8,
        y: b.center.y - b.radius - 8,
        width: b.radius * 2 + 16,
        height: b.radius * 2 + 16,
      },
      penalty: 1400,
    })),
    { rect: projectorChassisRect, penalty: 850 },
    { rect: launchMonitorRect, penalty: 700 },
    ...obstacles.map((obs) => ({ rect: obs.rect, penalty: 700 })),
  ];

  if (hittingZoneRect !== null) {
    zones.push({ rect: hittingZoneRect.rect, penalty: 950 });
  }

  if (offsetArrow !== null && offsetArrow.segments.length > 0) {
    let minX = offsetArrow.originDot.x;
    let maxX = offsetArrow.originDot.x;
    let minY = offsetArrow.originDot.y;
    let maxY = offsetArrow.originDot.y;
    for (const seg of offsetArrow.segments) {
      minX = Math.min(minX, seg.x1, seg.x2);
      maxX = Math.max(maxX, seg.x1, seg.x2);
      minY = Math.min(minY, seg.y1, seg.y2);
      maxY = Math.max(maxY, seg.y1, seg.y2);
    }
    zones.push({
      rect: {
        x: minX - 4,
        y: minY - 7,
        width: Math.max(8, maxX - minX + 8),
        height: Math.max(14, maxY - minY + 14),
      },
      penalty: 1000,
    });
  }

  return zones;
}

export function buildSideViewCalloutSeeds(
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  compact: boolean,
  vp: ViewportTransform,
  apexPx: ViewportPoint,
  ceilingLineY: number,
  screenTopPt: ViewportPoint,
  coneApex: ViewportPoint,
  ballCenter: ViewportPoint,
  projBodyRect: ViewportRect,
  isRearClamped: boolean,
): readonly CalloutSeed[] {
  const seeds: CalloutSeed[] = [];

  for (const ann of evaluation.blueprint.sideView.annotations) {
    if (compact && ann.id === "launch-monitor-side") {
      continue;
    }
    const { text, status } = resolveUnitAwareAnnotationText(ann, evaluation, unitSystem, compact);
    const anchor: ViewportPoint = ann.id === "effective-ceiling" ? apexPx : { x: vp.toX(ann.xMm), y: vp.toY(ann.yMm) };
    let preferredCenter: ViewportPoint = anchor;
    let priority = 50;

    if (ann.id === "overhead-collision") {
      preferredCenter = {
        x: anchor.x,
        y: Math.max(13, vp.wallCollar.outerRect.y - 12),
      };
      priority = 8;
    } else if (ann.id === "launch-monitor-side") {
      const placementKind = evaluation.blueprint.topView.launchMonitorPlacement.placementKind;
      preferredCenter = {
        x: Math.min(vp.viewWidth - 76, Math.max(76, anchor.x)),
        y: placementKind === "overhead" ? vp.roomRect.y + 34 : Math.max(vp.roomRect.y + 24, anchor.y - 24),
      };
      priority = 22;
    } else if (ann.id === "effective-ceiling") {
      preferredCenter = {
        x: Math.min(vp.viewWidth - 74, Math.max(projBodyRect.x + projBodyRect.width + 42, apexPx.x + 12)),
        y: Math.max(14, apexPx.y + (apexPx.y < ceilingLineY ? 2 : 18)),
      };
      priority = 15;
    } else if (ann.id === "throw-zone") {
      preferredCenter = {
        x: screenTopPt.x + (coneApex.x - screenTopPt.x) * 0.48,
        y: vp.roomRect.y + vp.roomRect.height * 0.42,
      };
      priority = 35;
    } else if (ann.id === "wedge-projector-risk") {
      preferredCenter = {
        x: (ballCenter.x + coneApex.x) / 2,
        y: vp.roomRect.y + vp.roomRect.height * 0.28,
      };
      priority = 20;
    } else if (ann.id === "shadow-hazard") {
      preferredCenter = {
        x: (screenTopPt.x + ballCenter.x) / 2,
        y: vp.roomRect.y + vp.roomRect.height * 0.74,
      };
      priority = 25;
    } else if (ann.id.startsWith("obs-")) {
      preferredCenter = { x: anchor.x + 16, y: Math.max(12, vp.wallCollar.outerRect.y - 12) };
      priority = 10;
    }

    seeds.push({ id: `side-${ann.id}`, text, status, anchor, preferredCenter, priority });
  }

  if (isRearClamped && (!compact || !evaluation.optics.throwFitsRoomDepth)) {
    seeds.push({
      id: "side-rear-wall-clamp",
      text: !evaluation.optics.throwFitsRoomDepth ? "Throw Exceeds Rear Wall" : "Tight Rear Wall Mount",
      status: !evaluation.optics.throwFitsRoomDepth ? "danger" : "warn",
      anchor: { x: projBodyRect.x + projBodyRect.width / 2, y: projBodyRect.y + projBodyRect.height / 2 },
      preferredCenter: {
        x: Math.max(vp.roomRect.x + 60, projBodyRect.x - 42),
        y: Math.max(14, vp.wallCollar.outerRect.y - 12),
      },
      priority: 12,
    });
  }

  return seeds;
}
