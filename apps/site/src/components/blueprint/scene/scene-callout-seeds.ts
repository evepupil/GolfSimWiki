import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { resolveUnitAwareAnnotationText, type CalloutExclusionZone, type CalloutSeed } from "./callouts";
import type { SceneBallMarker, SceneGolferTop, ViewportPoint, ViewportRect } from "./types";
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
    { rect: { x: r.x - wt, y: r.y - wt - 2, width: r.width + wt * 2, height: wt + band }, penalty: 900 },
    { rect: { x: r.x - wt, y: r.y + r.height - 2, width: r.width + wt * 2, height: wt + band }, penalty: 1100 },
    { rect: { x: r.x - wt - 2, y: r.y - wt, width: wt + band, height: r.height + wt * 2 }, penalty: 900 },
    { rect: { x: r.x + r.width - 2, y: r.y - wt, width: wt + band, height: r.height + wt * 2 }, penalty: 900 },
  ];

  if (!compact) {
    zones.push({
      rect: { x: r.x - 4, y: r.y + r.height + wt, width: r.width + 8, height: 18 },
      penalty: 1200,
    });
    zones.push({
      rect: { x: Math.max(0, r.x - wt - 32), y: r.y - 4, width: 32, height: r.height + 8 },
      penalty: 1200,
    });
  }
  return zones;
}

export function buildTopViewCalloutSeeds(
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  compact: boolean,
  vp: ViewportTransform,
  matRectPx: ViewportRect,
  launchMonitorRectPx: ViewportRect,
): readonly CalloutSeed[] {
  const seeds: CalloutSeed[] = [];
  const narrowRoom = vp.roomRect.width < 150;

  for (const ann of evaluation.blueprint.topView.annotations) {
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
    const anchor: ViewportPoint = { x: vp.toX(ann.xMm), y: vp.toY(ann.yMm) };
    let preferredCenter: ViewportPoint = anchor;
    let priority = 50;

    if (ann.id === "rear-buffer") {
      preferredCenter = { x: anchor.x, y: Math.max(14, vp.wallCollar.outerRect.y - 14) };
      priority = 20;
    } else if (ann.id === "ball-to-screen") {
      const sideOffset = narrowRoom
        ? vp.roomRect.width / 2 + 56
        : anchor.x < vp.roomRect.x + vp.roomRect.width * 0.5
          ? 42
          : -42;
      preferredCenter = { x: anchor.x + sideOffset, y: anchor.y };
      priority = 30;
    } else if (ann.id === "hitting-offset") {
      const matBottom = matRectPx.y + matRectPx.height;
      const roomBottom = vp.roomRect.y + vp.roomRect.height;
      const fitsInsideBelowMat = roomBottom - matBottom >= 34 && !narrowRoom;
      preferredCenter = {
        x: anchor.x,
        y: fitsInsideBelowMat
          ? matBottom + 16
          : Math.min(vp.viewHeight - 13, roomBottom + vp.wallCollar.wallThickness + (compact ? 14 : 29)),
      };
      priority = 10;
    } else if (ann.id === "launch-monitor") {
      const nearRightWall = launchMonitorRectPx.x + launchMonitorRectPx.width > vp.roomRect.x + vp.roomRect.width - 55;
      preferredCenter = {
        x: narrowRoom
          ? vp.roomRect.x + vp.roomRect.width + 58
          : nearRightWall
            ? launchMonitorRectPx.x - 42
            : launchMonitorRectPx.x + launchMonitorRectPx.width / 2,
        y: narrowRoom
          ? launchMonitorRectPx.y + launchMonitorRectPx.height / 2
          : Math.min(vp.roomRect.y + vp.roomRect.height - 20, launchMonitorRectPx.y + launchMonitorRectPx.height + 16),
      };
      priority = 28;
    } else if (ann.id === "launch-monitor-distance") {
      const placementKind = evaluation.blueprint.topView.launchMonitorPlacement.placementKind;
      preferredCenter = {
        x: narrowRoom
          ? vp.roomRect.x - 62
          : placementKind === "side"
            ? launchMonitorRectPx.x + launchMonitorRectPx.width / 2
            : anchor.x + (anchor.x < vp.roomRect.x + vp.roomRect.width * 0.5 ? 52 : -52),
        y: placementKind === "side" ? Math.max(vp.roomRect.y + 22, launchMonitorRectPx.y - 16) : anchor.y,
      };
      priority = 32;
    } else if (ann.id === "hitting-zone") {
      preferredCenter = {
        x: narrowRoom ? vp.roomRect.x + vp.roomRect.width + 56 : anchor.x,
        y: Math.min(vp.roomRect.y + vp.roomRect.height - 22, anchor.y + 18),
      };
      priority = 44;
    } else if (ann.id.startsWith("obs-")) {
      preferredCenter = {
        x: narrowRoom ? vp.roomRect.x - 58 : anchor.x,
        y: narrowRoom ? anchor.y : anchor.y - 16,
      };
      priority = 15;
    }

    seeds.push({ id: `top-${ann.id}`, text, status, anchor, preferredCenter, priority });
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
): readonly CalloutExclusionZone[] {
  return [
    ...buildWallAndTickExclusions(vp, compact),
    {
      rect: {
        x: screenPt1.x - 4,
        y: screenPt1.y - 8,
        width: Math.max(8, screenPt2.x - screenPt1.x + 8),
        height: 16,
      },
      penalty: 1800,
    },
    ...golfers.map((g) => ({ rect: g.bounds, penalty: 650 })),
    ...ballMarkers.map((b) => ({
      rect: {
        x: b.center.x - b.radius - 4,
        y: b.center.y - b.radius - 4,
        width: b.radius * 2 + 8,
        height: b.radius * 2 + 8,
      },
      penalty: 900,
    })),
  ];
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
