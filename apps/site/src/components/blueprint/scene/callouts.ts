import type { UnitSystem } from "@golfsim/catalog";
import type { BlueprintAnnotation, BlueprintLaunchMonitorPlacement, RoomEvaluationResult } from "@golfsim/sim-core";
import { formatNonZeroOffsetByUnit } from "@golfsim/sim-core";
import { formatBlueprintDimension, formatBlueprintSmallLength, formatSignedClearance } from "../blueprint-helpers";
import { estimateTextWidthPx, truncateTextByWidth } from "./text-utils";
import type { SceneCallout, SemanticTone, StatusIconKind, ViewportPoint, ViewportRect } from "./types";

export const MIN_CALLOUT_GAP_X = 6;
export const MIN_CALLOUT_GAP_Y = 6;

export interface CalloutSeed {
  readonly id: string;
  readonly text: string;
  readonly status: SemanticTone;
  readonly anchor: ViewportPoint;
  readonly preferredCenter: ViewportPoint;
  readonly priority: number;
  /** Secondary callouts prefer outer lanes with leader lines when room interior width is tight. */
  readonly preferOutsideWhenTight?: boolean | undefined;
}

export interface CalloutExclusionZone {
  readonly rect: ViewportRect;
  readonly penalty: number;
}

export interface OutsideLaneBounds {
  readonly roomRect: ViewportRect;
  readonly leftLaneMaxX: number;
  readonly rightLaneMinX: number;
  readonly topLaneMaxY: number;
  readonly bottomLaneMinY: number;
  readonly tightInterior: boolean;
}

export interface ResolveCalloutsOptions {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly compact: boolean;
  readonly seeds: readonly CalloutSeed[];
  readonly exclusions: readonly CalloutExclusionZone[];
  readonly outsideLanes?: OutsideLaneBounds | undefined;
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

function expandRect(rect: ViewportRect, padX: number, padY: number): ViewportRect {
  return {
    x: rect.x - padX,
    y: rect.y - padY,
    width: rect.width + padX * 2,
    height: rect.height + padY * 2,
  };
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

function segmentIntersectsRect(p1: ViewportPoint, p2: ViewportPoint, rect: ViewportRect): boolean {
  if (
    Math.max(p1.x, p2.x) < rect.x ||
    Math.min(p1.x, p2.x) > rect.x + rect.width ||
    Math.max(p1.y, p2.y) < rect.y ||
    Math.min(p1.y, p2.y) > rect.y + rect.height
  ) {
    return false;
  }
  const tl: ViewportPoint = { x: rect.x, y: rect.y };
  const tr: ViewportPoint = { x: rect.x + rect.width, y: rect.y };
  const br: ViewportPoint = { x: rect.x + rect.width, y: rect.y + rect.height };
  const bl: ViewportPoint = { x: rect.x, y: rect.y + rect.height };
  return (
    segmentsIntersect(p1, p2, tl, tr) ||
    segmentsIntersect(p1, p2, tr, br) ||
    segmentsIntersect(p1, p2, br, bl) ||
    segmentsIntersect(p1, p2, bl, tl)
  );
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

function splitSemanticChunks(text: string): readonly string[] {
  const rawTokens = text
    .split(/(\s+·\s+|\s+\/\s+|,\s+)/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && part !== "·" && part !== "/" && part !== ",");
  return rawTokens.length > 0 ? rawTokens : [text];
}

function wrapPlainTextIntoLines(
  text: string,
  maxTextWidth: number,
  measure: (candidate: string) => number,
): readonly string[] {
  const semanticChunks = splitSemanticChunks(text);
  const words: string[] = [];
  for (const chunk of semanticChunks) {
    if (measure(chunk) <= maxTextWidth) {
      words.push(chunk);
    } else {
      for (const word of chunk.split(/\s+/)) {
        if (word.length > 0) {
          words.push(word);
        }
      }
    }
  }

  const lines: string[] = [];
  let current = "";
  for (const token of words) {
    const separator =
      current.length === 0
        ? ""
        : semanticChunks.includes(current) && semanticChunks.includes(token) && text.includes(`${current} · ${token}`)
          ? " · "
          : semanticChunks.includes(current) && semanticChunks.includes(token) && text.includes(`${current} / ${token}`)
            ? " / "
            : " ";
    const candidate = `${current}${separator}${token}`;
    if (current.length === 0 || measure(candidate) <= maxTextWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = token;
    }
  }
  if (current.length > 0) {
    lines.push(current);
  }
  return lines;
}

function clampLinesCount(
  lines: readonly string[],
  maxLines: number,
  maxTextWidth: number,
  measure: (candidate: string) => number,
): readonly string[] {
  if (lines.length <= maxLines) {
    return lines.map((line) => truncateTextByWidth(line, maxTextWidth, measure));
  }
  const head = lines.slice(0, Math.max(0, maxLines - 1));
  const tail = truncateTextByWidth(lines.slice(Math.max(0, maxLines - 1)).join(" "), maxTextWidth, measure);
  return [...head.map((line) => truncateTextByWidth(line, maxTextWidth, measure)), tail];
}

function wrapCalloutTextIntoLines(
  text: string,
  maxTextWidth: number,
  measure: (candidate: string) => number,
): readonly string[] {
  if (maxTextWidth <= 0 || measure(text) <= maxTextWidth) {
    return [text];
  }

  const rawLines = wrapPlainTextIntoLines(text, maxTextWidth, measure);
  if (rawLines.length <= 3) {
    return rawLines.map((line) => truncateTextByWidth(line, maxTextWidth, measure));
  }

  // Preserve trailing distance/detail clause after " · " when long model names wrap
  const dotIdx = text.indexOf(" · ");
  if (dotIdx > 0) {
    const headText = text.slice(0, dotIdx);
    const tailText = text.slice(dotIdx + 3);
    const tailLines = wrapPlainTextIntoLines(tailText, maxTextWidth, measure);
    if (tailLines.length <= 2) {
      const headBudget = Math.max(1, 3 - tailLines.length);
      const headLines = clampLinesCount(
        wrapPlainTextIntoLines(headText, maxTextWidth, measure),
        headBudget,
        maxTextWidth,
        measure,
      );
      return [...headLines, ...tailLines.map((line) => truncateTextByWidth(line, maxTextWidth, measure))];
    }
  }

  return clampLinesCount(rawLines, 3, maxTextWidth, measure);
}

interface PillVariant {
  readonly lines: readonly string[];
  readonly pillW: number;
  readonly pillH: number;
  readonly wrapPenalty: number;
}

function buildPillVariants(
  text: string,
  fontSize: number,
  fontWeight: number,
  compact: boolean,
  reservedForChrome: number,
  maxPillW: number,
  outsideLanes: OutsideLaneBounds | undefined,
  viewWidth: number,
  edgeMarginX: number,
  measure: (candidate: string, size: number, weight: number) => number,
): readonly PillVariant[] {
  const singlePillH = compact ? 18 : 20;
  const lineStep = fontSize * 1.24;
  const singleText = truncateTextByWidth(text, Math.max(24, maxPillW - reservedForChrome), (candidate) =>
    measure(candidate, fontSize, fontWeight),
  );
  const singlePillW = Math.min(maxPillW, Math.max(28, measure(singleText, fontSize, fontWeight) + reservedForChrome));

  const variants: PillVariant[] = [
    {
      lines: [singleText],
      pillW: singlePillW,
      pillH: singlePillH,
      wrapPenalty: 0,
    },
  ];

  if (outsideLanes !== undefined) {
    const leftLaneW = Math.max(0, outsideLanes.leftLaneMaxX - edgeMarginX);
    const rightLaneW = Math.max(0, viewWidth - edgeMarginX - outsideLanes.rightLaneMinX);
    const roomInnerW = Math.max(0, outsideLanes.roomRect.width - 8);
    const widthTargets = new Set<number>();
    for (const laneW of [rightLaneW, leftLaneW, roomInnerW]) {
      if (laneW >= 72 && laneW < singlePillW) {
        widthTargets.add(Math.floor(laneW - reservedForChrome));
      }
    }

    const seenKeys = new Set<string>([singleText]);
    for (const maxTextW of widthTargets) {
      if (maxTextW < 42) {
        continue;
      }
      const wrapped = wrapCalloutTextIntoLines(text, maxTextW, (candidate) => measure(candidate, fontSize, fontWeight));
      const key = wrapped.join("\n");
      if (wrapped.length <= 1 || seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);
      const maxLineW = Math.max(...wrapped.map((line) => measure(line, fontSize, fontWeight)));
      const pillW = Math.min(maxPillW, Math.max(28, maxLineW + reservedForChrome));
      const pillH = Math.ceil(singlePillH + (wrapped.length - 1) * lineStep);
      variants.push({
        lines: wrapped,
        pillW,
        pillH,
        wrapPenalty: (wrapped.length - 1) * 85,
      });
    }
  }

  return variants;
}

function buildCandidateCenters(
  seed: CalloutSeed,
  pillW: number,
  pillH: number,
  viewWidth: number,
  viewHeight: number,
  edgeMarginX: number,
  edgeMarginY: number,
  outsideLanes: OutsideLaneBounds | undefined,
): readonly ViewportPoint[] {
  const minCenterX = edgeMarginX + pillW / 2;
  const maxCenterX = Math.max(minCenterX, viewWidth - edgeMarginX - pillW / 2);
  const minCenterY = edgeMarginY + pillH / 2;
  const maxCenterY = Math.max(minCenterY, viewHeight - edgeMarginY - pillH / 2);

  const clampCenter = (cx: number, cy: number): ViewportPoint => ({
    x: Math.min(maxCenterX, Math.max(minCenterX, cx)),
    y: Math.min(maxCenterY, Math.max(minCenterY, cy)),
  });

  const offsetCandidates: readonly (readonly [number, number])[] = [
    [0, 0],
    [0, -28],
    [0, 28],
    [-38, 0],
    [38, 0],
    [-48, -28],
    [48, -28],
    [-48, 28],
    [48, 28],
    [0, -56],
    [0, 56],
    [-82, 0],
    [82, 0],
    [-82, -34],
    [82, -34],
    [-82, 34],
    [82, 34],
    [0, -86],
    [0, 86],
    [-116, -24],
    [116, -24],
    [-116, 28],
    [116, 28],
  ];

  const centers: ViewportPoint[] = [];
  for (const [dx, dy] of offsetCandidates) {
    centers.push(clampCenter(seed.preferredCenter.x + dx, seed.preferredCenter.y + dy));
    if (seed.anchor.x !== seed.preferredCenter.x || seed.anchor.y !== seed.preferredCenter.y) {
      centers.push(clampCenter(seed.anchor.x + dx, seed.anchor.y + dy));
    }
  }

  if (outsideLanes !== undefined) {
    const leftLaneW = outsideLanes.leftLaneMaxX - edgeMarginX;
    const rightLaneW = viewWidth - edgeMarginX - outsideLanes.rightLaneMinX;
    const yOffsets: number[] = [0];
    for (let step = 14; step <= viewHeight; step += 14) {
      yOffsets.push(-step, step);
    }

    if (rightLaneW >= pillW) {
      const rightInnerCx = outsideLanes.rightLaneMinX + pillW / 2;
      const rightMidCx = (outsideLanes.rightLaneMinX + viewWidth - edgeMarginX) / 2;
      for (const dy of yOffsets) {
        centers.push(clampCenter(rightInnerCx, seed.anchor.y + dy));
        if (Math.abs(rightMidCx - rightInnerCx) > 4) {
          centers.push(clampCenter(rightMidCx, seed.anchor.y + dy));
        }
      }
    }

    if (leftLaneW >= pillW) {
      const leftInnerCx = outsideLanes.leftLaneMaxX - pillW / 2;
      const leftMidCx = (edgeMarginX + outsideLanes.leftLaneMaxX) / 2;
      for (const dy of yOffsets) {
        centers.push(clampCenter(leftInnerCx, seed.anchor.y + dy));
        if (Math.abs(leftMidCx - leftInnerCx) > 4) {
          centers.push(clampCenter(leftMidCx, seed.anchor.y + dy));
        }
      }
    }

    const topY = Math.max(minCenterY, Math.min(maxCenterY, outsideLanes.topLaneMaxY - pillH / 2));
    const botY = Math.max(minCenterY, Math.min(maxCenterY, outsideLanes.bottomLaneMinY + pillH / 2));
    const xProbeTargets = [
      seed.preferredCenter.x,
      seed.anchor.x,
      outsideLanes.roomRect.x + outsideLanes.roomRect.width / 2,
      minCenterX + 4,
      maxCenterX - 4,
      outsideLanes.roomRect.x - pillW / 2 - 6,
      outsideLanes.roomRect.x + outsideLanes.roomRect.width + pillW / 2 + 6,
    ];
    for (const laneY of [topY, minCenterY, botY, maxCenterY]) {
      for (const tx of xProbeTargets) {
        centers.push(clampCenter(tx, laneY));
      }
    }
  } else {
    for (const edgeY of [maxCenterY - 2, minCenterY + 2]) {
      centers.push(clampCenter(seed.preferredCenter.x, edgeY));
      centers.push(clampCenter(seed.anchor.x - 65, edgeY));
      centers.push(clampCenter(seed.anchor.x + 65, edgeY));
    }
    for (const dy of [0, -28, 28, -56, 56]) {
      centers.push(clampCenter(minCenterX + 2, seed.anchor.y + dy));
      centers.push(clampCenter(maxCenterX - 2, seed.anchor.y + dy));
    }
  }

  return centers;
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
  outsideLanes,
  measureTextWidth,
}: ResolveCalloutsOptions): readonly SceneCallout[] {
  const fontSize = compact ? 9.5 : 10.5;
  const fontWeight = 600;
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

  for (const seed of sortedSeeds) {
    const icon = iconKindForStatus(seed.status);
    const hasIcon = icon !== "none";
    const reservedForChrome = sidePad + (hasIcon ? iconPad : 0);

    const variants = buildPillVariants(
      seed.text,
      fontSize,
      fontWeight,
      compact,
      reservedForChrome,
      maxPillW,
      outsideLanes,
      viewWidth,
      edgeMarginX,
      measure,
    );

    const fallbackVariant = variants[0]!;
    let bestRect: ViewportRect = {
      x: Math.max(
        edgeMarginX,
        Math.min(viewWidth - edgeMarginX - fallbackVariant.pillW, seed.preferredCenter.x - fallbackVariant.pillW / 2),
      ),
      y: Math.max(
        edgeMarginY,
        Math.min(viewHeight - edgeMarginY - fallbackVariant.pillH, seed.preferredCenter.y - fallbackVariant.pillH / 2),
      ),
      width: fallbackVariant.pillW,
      height: fallbackVariant.pillH,
    };
    let bestLines = fallbackVariant.lines;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestLeader: readonly ViewportPoint[] = computeLeaderPoints(bestRect, seed.anchor);

    for (const variant of variants) {
      const candidateCenters = buildCandidateCenters(
        seed,
        variant.pillW,
        variant.pillH,
        viewWidth,
        viewHeight,
        edgeMarginX,
        edgeMarginY,
        outsideLanes,
      );

      for (const center of candidateCenters) {
        const candidateRect: ViewportRect = {
          x: center.x - variant.pillW / 2,
          y: center.y - variant.pillH / 2,
          width: variant.pillW,
          height: variant.pillH,
        };

        let score = variant.wrapPenalty;

        // Hard penalty against violating minimum gap around any previously placed pill
        for (const existing of placedRects) {
          const expanded = expandRect(existing, MIN_CALLOUT_GAP_X, MIN_CALLOUT_GAP_Y);
          const gapArea = overlapArea(candidateRect, expanded);
          if (gapArea > 0) {
            score += 50000 + gapArea * 120;
          }
        }

        // Weighted penalty against walls, screen line, tick labels, and golfer body
        for (const zone of exclusions) {
          const area = overlapArea(candidateRect, zone.rect);
          if (area > 0) {
            score += zone.penalty + area * 3.5;
          }
        }

        // Encourage secondary callouts to sit cleanly outside the room when interior space is tight
        if (seed.preferOutsideWhenTight && outsideLanes?.tightInterior) {
          const r = outsideLanes.roomRect;
          const insideRoom =
            candidateRect.x + candidateRect.width > r.x &&
            candidateRect.x < r.x + r.width &&
            candidateRect.y + candidateRect.height > r.y &&
            candidateRect.y < r.y + r.height;
          if (insideRoom) {
            score += 380;
          }
        }

        // Discourage placing a pill on the opposite side of the room or far above front wall from a mid-room anchor
        if (outsideLanes !== undefined) {
          const roomCenterX = outsideLanes.roomRect.x + outsideLanes.roomRect.width / 2;
          const anchorDelta = seed.anchor.x - roomCenterX;
          const centerDelta = center.x - roomCenterX;
          if (
            Math.abs(anchorDelta) > 6 &&
            anchorDelta * centerDelta < 0 &&
            Math.abs(centerDelta) > outsideLanes.roomRect.width / 2
          ) {
            score += 140;
          }
          if (
            candidateRect.y + candidateRect.height <= outsideLanes.topLaneMaxY + 2 &&
            seed.anchor.y > outsideLanes.roomRect.y + 42
          ) {
            score += 550;
          }
        }

        // Penalize crossing existing leader lines, cutting across placed pills, or sprawling leaders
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
          for (const existing of placedRects) {
            if (segmentIntersectsRect(lStart, lEnd, existing)) {
              score += 6000;
            }
          }
          const leaderLen = Math.hypot(lEnd.x - lStart.x, lEnd.y - lStart.y);
          score += leaderLen > 95 ? leaderLen * 1.15 : leaderLen * 0.25;
        }

        // Distance from preferred placement
        score += Math.hypot(center.x - seed.preferredCenter.x, center.y - seed.preferredCenter.y) * 0.35;

        if (score < bestScore) {
          bestScore = score;
          bestRect = candidateRect;
          bestLines = variant.lines;
          bestLeader = leader;
        }
      }
    }

    placedRects.push(bestRect);
    if (bestLeader.length >= 2) {
      placedLeaders.push(bestLeader);
    }

    placedMap.set(seed.id, {
      id: seed.id,
      text: variants[0]!.lines[0] ?? seed.text,
      ...(bestLines.length > 1 ? { lines: bestLines } : {}),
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

export function formatLaunchMonitorDistanceText(
  placement: BlueprintLaunchMonitorPlacement,
  unitSystem: UnitSystem,
  includeMountHeight = true,
): string | null {
  if (placement.placementKind === "generic" || placement.unitToBallMm === null) {
    return null;
  }
  const prefix = placement.isDistanceEstimated ? "~" : "";
  if (placement.placementKind === "rear") {
    return `${prefix}${formatBlueprintDimension(placement.unitToBallMm, unitSystem)} behind ball`;
  }
  if (placement.placementKind === "side") {
    return `${prefix}${formatBlueprintSmallLength(placement.unitToBallMm, unitSystem, 0)} beside ball`;
  }
  if (placement.placementKind === "overhead") {
    const aheadStr = `${prefix}${formatBlueprintDimension(placement.unitToBallMm, unitSystem)} ahead`;
    if (includeMountHeight && placement.mountHeightMm !== null) {
      return `${aheadStr} / ${formatBlueprintDimension(placement.mountHeightMm, unitSystem)} mount`;
    }
    return aheadStr;
  }
  return null;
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
    case "launch-monitor": {
      const placement = blueprint.topView.launchMonitorPlacement;
      const distanceText = formatLaunchMonitorDistanceText(placement, unitSystem, true);
      if (distanceText !== null) {
        return {
          text: `${blueprint.topView.launchMonitorZone.label} · ${distanceText}`,
          status: placement.status,
        };
      }
      return {
        text: blueprint.topView.launchMonitorZone.label,
        status:
          blueprint.topView.launchMonitorZone.status === "safe"
            ? "neutral"
            : blueprint.topView.launchMonitorZone.status,
      };
    }
    case "launch-monitor-distance": {
      const placement = blueprint.topView.launchMonitorPlacement;
      const distanceText = formatLaunchMonitorDistanceText(placement, unitSystem, true);
      return {
        text: distanceText ?? annotation.text,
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
      const distanceText = formatLaunchMonitorDistanceText(placement, unitSystem, false);
      if (placement.placementKind === "overhead" && distanceText !== null) {
        return {
          text: `${placement.label} · ${distanceText}`,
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
