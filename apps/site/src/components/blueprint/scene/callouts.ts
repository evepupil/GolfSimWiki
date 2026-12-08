import type { UnitSystem } from "@golfsim/catalog";
import type { BlueprintAnnotation, RoomEvaluationResult } from "@golfsim/sim-core";
import { formatNonZeroOffsetByUnit } from "@golfsim/sim-core";
import { formatBlueprintDimension, formatBlueprintSmallLength, formatSignedClearance } from "../blueprint-helpers";
import { estimateTextWidthPx, truncateTextByWidth } from "./text-utils";
import type { SceneCallout, SemanticTone, StatusIconKind, ViewportPoint, ViewportRect } from "./types";

export interface CalloutSeed {
  readonly id: string;
  readonly text: string;
  readonly status: SemanticTone;
  readonly anchor: ViewportPoint;
  readonly preferredCenter: ViewportPoint;
  readonly priority: number;
}

export interface CalloutExclusionZone {
  readonly rect: ViewportRect;
  readonly penalty: number;
}

export interface ResolveCalloutsOptions {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly compact: boolean;
  readonly seeds: readonly CalloutSeed[];
  readonly exclusions: readonly CalloutExclusionZone[];
  readonly measureTextWidth?: ((text: string, fontSize: number, fontWeight: number) => number) | undefined;
}

function iconKindForStatus(status: SemanticTone): StatusIconKind {
  switch (status) {
    case "safe":
      return "check";
    case "warn":
      return "warn";
    case "danger":
      return "danger";
    case "optics":
    case "neutral":
      return "none";
  }
}

function rectsOverlap(a: ViewportRect, b: ViewportRect, padX = 0, padY = 0): boolean {
  return (
    a.x - padX < b.x + b.width &&
    a.x + a.width + padX > b.x &&
    a.y - padY < b.y + b.height &&
    a.y + a.height + padY > b.y
  );
}

function overlapArea(a: ViewportRect, b: ViewportRect): number {
  const ox = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return ox * oy;
}

function segmentsIntersect(a1: ViewportPoint, a2: ViewportPoint, b1: ViewportPoint, b2: ViewportPoint): boolean {
  const cross = (p: ViewportPoint, q: ViewportPoint, r: ViewportPoint): number =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(a1, a2, b1);
  const d2 = cross(a1, a2, b2);
  const d3 = cross(b1, b2, a1);
  const d4 = cross(b1, b2, a2);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function computeLeaderPoints(pillRect: ViewportRect, anchor: ViewportPoint): readonly ViewportPoint[] {
  const exitX = Math.max(pillRect.x, Math.min(pillRect.x + pillRect.width, anchor.x));
  const exitY = Math.max(pillRect.y, Math.min(pillRect.y + pillRect.height, anchor.y));
  const dist = Math.hypot(anchor.x - exitX, anchor.y - exitY);
  if (dist <= 5) {
    return [];
  }
  return [
    { x: exitX, y: exitY },
    { x: anchor.x, y: anchor.y },
  ];
}

/**
 * Solves 2D non-overlapping pill positions inside the SVG/Canvas viewBox while avoiding
 * walls, screen lines, ruler labels, and golfer silhouettes, attaching leader lines when displaced.
 */
export function resolveCalloutPlacements({
  viewWidth,
  viewHeight,
  compact,
  seeds,
  exclusions,
  measureTextWidth,
}: ResolveCalloutsOptions): readonly SceneCallout[] {
  const fontSize = compact ? 9.5 : 10.5;
  const fontWeight = 600;
  const pillH = compact ? 18 : 20;
  const iconPad = compact ? 14 : 16;
  const sidePad = compact ? 12 : 14;
  const edgeMarginX = 6;
  const edgeMarginY = 4;
  const maxPillW = Math.max(60, viewWidth - edgeMarginX * 2);

  const measure = measureTextWidth ?? ((txt, size, weight) => estimateTextWidthPx(txt, size, weight));

  const sortedSeeds = [...seeds].sort((a, b) => a.priority - b.priority);
  const placedRects: ViewportRect[] = [];
  const placedLeaders: (readonly ViewportPoint[])[] = [];
  const placedMap = new Map<string, SceneCallout>();

  const offsetCandidates: readonly (readonly [number, number])[] = [
    [0, 0],
    [0, -24],
    [0, 24],
    [-34, 0],
    [34, 0],
    [-46, -22],
    [46, -22],
    [-46, 22],
    [46, 22],
    [0, -48],
    [0, 48],
    [-76, 0],
    [76, 0],
    [-76, -32],
    [76, -32],
    [-76, 32],
    [76, 32],
    [0, -76],
    [0, 76],
    [-112, -20],
    [112, -20],
    [-112, 24],
    [112, 24],
  ];

  for (const seed of sortedSeeds) {
    const icon = iconKindForStatus(seed.status);
    const hasIcon = icon !== "none";
    const reservedForChrome = sidePad + (hasIcon ? iconPad : 0);
    const text = truncateTextByWidth(seed.text, Math.max(24, maxPillW - reservedForChrome), (candidate) =>
      measure(candidate, fontSize, fontWeight),
    );
    const measuredTextW = measure(text, fontSize, fontWeight);
    const pillW = Math.min(maxPillW, Math.max(28, measuredTextW + reservedForChrome));

    const minCenterX = edgeMarginX + pillW / 2;
    const maxCenterX = Math.max(minCenterX, viewWidth - edgeMarginX - pillW / 2);
    const minCenterY = edgeMarginY + pillH / 2;
    const maxCenterY = Math.max(minCenterY, viewHeight - edgeMarginY - pillH / 2);

    const clampCenter = (cx: number, cy: number): ViewportPoint => ({
      x: Math.min(maxCenterX, Math.max(minCenterX, cx)),
      y: Math.min(maxCenterY, Math.max(minCenterY, cy)),
    });

    const candidateCenters: ViewportPoint[] = [];
    for (const [dx, dy] of offsetCandidates) {
      candidateCenters.push(clampCenter(seed.preferredCenter.x + dx, seed.preferredCenter.y + dy));
      if (seed.anchor.x !== seed.preferredCenter.x || seed.anchor.y !== seed.preferredCenter.y) {
        candidateCenters.push(clampCenter(seed.anchor.x + dx, seed.anchor.y + dy));
      }
    }
    // Bottom & top rescue lanes plus left/right outside lanes near anchor Y
    for (const edgeY of [maxCenterY - 2, minCenterY + 2]) {
      candidateCenters.push(clampCenter(seed.preferredCenter.x, edgeY));
      candidateCenters.push(clampCenter(seed.anchor.x - 65, edgeY));
      candidateCenters.push(clampCenter(seed.anchor.x + 65, edgeY));
    }
    for (const dy of [0, -22, 22, -44, 44]) {
      candidateCenters.push(clampCenter(minCenterX + 2, seed.anchor.y + dy));
      candidateCenters.push(clampCenter(maxCenterX - 2, seed.anchor.y + dy));
    }

    let bestRect: ViewportRect = {
      x: clampCenter(seed.preferredCenter.x, seed.preferredCenter.y).x - pillW / 2,
      y: clampCenter(seed.preferredCenter.x, seed.preferredCenter.y).y - pillH / 2,
      width: pillW,
      height: pillH,
    };
    let bestScore = Number.POSITIVE_INFINITY;
    let bestLeader: readonly ViewportPoint[] = computeLeaderPoints(bestRect, seed.anchor);

    for (const center of candidateCenters) {
      const candidateRect: ViewportRect = {
        x: center.x - pillW / 2,
        y: center.y - pillH / 2,
        width: pillW,
        height: pillH,
      };

      let score = 0;

      // Hard penalty against overlapping any previously placed pill
      for (const existing of placedRects) {
        if (rectsOverlap(candidateRect, existing, 5, 4)) {
          score += 50000 + overlapArea(candidateRect, existing) * 100;
        }
      }

      // Weighted penalty against walls, screen line, tick labels, and golfer body
      for (const zone of exclusions) {
        const area = overlapArea(candidateRect, zone.rect);
        if (area > 0) {
          score += zone.penalty + area * 2.5;
        }
      }

      // Penalize crossing existing leader lines or sprawling across the room
      const leader = computeLeaderPoints(candidateRect, seed.anchor);
      const lStart = leader[0];
      const lEnd = leader[1];
      if (lStart && lEnd) {
        for (const prevLeader of placedLeaders) {
          const p0 = prevLeader[0];
          const p1 = prevLeader[1];
          if (p0 && p1 && segmentsIntersect(lStart, lEnd, p0, p1)) {
            score += 450;
          }
        }
        const leaderLen = Math.hypot(lEnd.x - lStart.x, lEnd.y - lStart.y);
        score += leaderLen > 85 ? leaderLen * 1.45 : leaderLen * 0.25;
      }

      // Distance from preferred placement
      score += Math.hypot(center.x - seed.preferredCenter.x, center.y - seed.preferredCenter.y) * 0.45;

      if (score < bestScore) {
        bestScore = score;
        bestRect = candidateRect;
        bestLeader = leader;
      }
    }

    placedRects.push(bestRect);
    if (bestLeader.length >= 2) {
      placedLeaders.push(bestLeader);
    }

    placedMap.set(seed.id, {
      id: seed.id,
      text,
      status: seed.status,
      icon,
      dashedBorder: seed.status === "warn",
      pillRect: bestRect,
      anchor: seed.anchor,
      leaderPoints: bestLeader,
      fontSize,
    });
  }

  return seeds.map((seed) => placedMap.get(seed.id)).filter((entry): entry is SceneCallout => entry !== undefined);
}

/**
 * Formats sim-core `BlueprintAnnotation` records consistently with the active UI unit system
 * while preserving sim-core's anchor coordinates and status classification (1208-43).
 */
export function resolveUnitAwareAnnotationText(
  annotation: BlueprintAnnotation,
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
  compact: boolean,
): { readonly text: string; readonly status: SemanticTone } {
  const { swing, optics, blueprint } = evaluation;

  switch (annotation.id) {
    case "rear-buffer":
      return {
        text: `${formatBlueprintSmallLength(optics.rearWallBufferMm, unitSystem, 0)} Rear Buffer`,
        status: "neutral",
      };
    case "ball-to-screen":
      return {
        text: `${formatBlueprintDimension(optics.ballToScreenMm, unitSystem)} to Screen`,
        status: optics.depthStatus,
      };
    case "hitting-offset": {
      const arrow = blueprint.topView.hittingOffsetArrow;
      if (arrow === null) {
        return { text: annotation.text, status: annotation.status ?? "warn" };
      }
      const dirLabel = arrow.direction === "right" ? "Right" : arrow.direction === "left" ? "Left" : "Split";
      return {
        text: `Offset ${formatNonZeroOffsetByUnit(arrow.offsetMm, unitSystem)} ${dirLabel}`,
        status: swing.lateralStatus === "danger" ? "danger" : "warn",
      };
    }
    case "launch-monitor":
      return {
        text: blueprint.topView.launchMonitorZone.label,
        status:
          blueprint.topView.launchMonitorZone.status === "safe"
            ? "neutral"
            : blueprint.topView.launchMonitorZone.status,
      };
    case "launch-monitor-distance": {
      const placement = blueprint.topView.launchMonitorPlacement;
      const prefix = placement.isDistanceEstimated ? "~" : "";
      let text = annotation.text;
      if (placement.unitToBallMm !== null) {
        if (placement.placementKind === "rear") {
          text = `${prefix}${formatBlueprintDimension(placement.unitToBallMm, unitSystem)} behind ball`;
        } else if (placement.placementKind === "side") {
          text = `${prefix}${formatBlueprintSmallLength(placement.unitToBallMm, unitSystem, 0)} beside ball`;
        } else if (placement.placementKind === "overhead" && placement.mountHeightMm !== null) {
          text = `${prefix}${formatBlueprintDimension(placement.unitToBallMm, unitSystem)} ahead / ${formatBlueprintDimension(placement.mountHeightMm, unitSystem)} mount`;
        }
      }
      return {
        text,
        status: placement.status === "safe" ? "safe" : placement.status,
      };
    }
    case "hitting-zone": {
      const placement = blueprint.topView.launchMonitorPlacement;
      if (placement.hittingZoneWidthMm !== null && placement.hittingZoneLengthMm !== null) {
        return {
          text: `${formatBlueprintSmallLength(placement.hittingZoneWidthMm, unitSystem, 0)} × ${formatBlueprintSmallLength(placement.hittingZoneLengthMm, unitSystem, 0)} Zone`,
          status: "safe",
        };
      }
      return {
        text: annotation.text,
        status: "safe",
      };
    }
    case "launch-monitor-side": {
      const placement = blueprint.topView.launchMonitorPlacement;
      const sideLm = blueprint.sideView.launchMonitorZone;
      const status = sideLm?.status ?? "neutral";
      if (
        placement.placementKind === "overhead" &&
        placement.unitToBallMm !== null &&
        placement.mountHeightMm !== null
      ) {
        const prefix = placement.isDistanceEstimated ? "~" : "";
        return {
          text: `${placement.label} · ${prefix}${formatBlueprintDimension(placement.unitToBallMm, unitSystem)} ahead`,
          status: status === "safe" ? "neutral" : status,
        };
      }
      return {
        text: placement.label,
        status: status === "safe" ? "neutral" : status,
      };
    }
    case "overhead-collision": {
      const col = optics.overheadMonitorCollision;
      if (col === null) {
        return { text: annotation.text, status: annotation.status ?? "warn" };
      }
      if (col.status === "danger") {
        return { text: "LM / Projector Clash", status: "danger" };
      }
      if (col.gapMm < 0) {
        return { text: "Throw Overlaps LM", status: "warn" };
      }
      return {
        text: `Tight LM / Proj (${formatBlueprintSmallLength(col.gapMm, unitSystem, 0)})`,
        status: "warn",
      };
    }
    case "effective-ceiling":
      return {
        text: compact
          ? `Driver ${formatSignedClearance(swing.driverMarginMm, unitSystem)}`
          : `Net Ceiling ${formatBlueprintDimension(swing.effectiveCeilingMm, unitSystem)} (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`,
        status: swing.ceilingStatus,
      };
    case "throw-zone": {
      const minStr = formatBlueprintDimension(optics.throwMinMm, unitSystem);
      const maxStr = formatBlueprintDimension(optics.throwMaxMm, unitSystem);
      const rangeStr = minStr === maxStr ? minStr : `${minStr}–${maxStr}`;
      return {
        text: `Throw ${rangeStr}`,
        status: !optics.throwFitsRoomDepth ? "danger" : "optics",
      };
    }
    case "shadow-hazard":
      return {
        text: optics.shadowStatus === "danger" ? "Shadow Hazard" : "Use Horizontal Lens Shift",
        status: optics.shadowStatus,
      };
    default:
      return {
        text: annotation.text,
        status: annotation.status ?? "neutral",
      };
  }
}
