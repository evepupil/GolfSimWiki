import { STANDARD_PARAM_KEYS, type CatalogProduct, type SourceCitation } from "@golfsim/catalog";
import {
  DEFAULT_OVERHEAD_UNIT_TO_BALL_MM,
  DEFAULT_REAR_UNIT_TO_BALL_MM,
  DEFAULT_REAR_WALL_BUFFER_MM,
  DEFAULT_SIDE_UNIT_TO_BALL_MM,
  IDEAL_MAX_BALL_TO_SCREEN_MM,
  IDEAL_MIN_BALL_TO_SCREEN_MM,
  MIN_BALL_TO_SCREEN_MM,
  MIN_REAR_BACKSWING_DEPTH_MM,
  REAR_MONITOR_HALF_DEPTH_MM,
  isOverheadPlacedMonitor,
  isRearPlacedMonitor,
} from "../optics";
import { getBooleanParam, getNumberParam, getParamRecord } from "../param-helpers";
import { BASE_DRIVER_MIN_CEILING_MM, MIN_OFFSET_VIABLE_WIDTH_MM, SINGLE_HAND_CENTER_MIN_WIDTH_MM } from "../swing";
import { formatDualLength } from "./format";

/** Whether a figure comes straight from the manufacturer or from GolfSimWiki's space model. */
export type RequirementBasis = "official" | "estimated";

export type MonitorPlacementKind = "behind_ball" | "side_of_ball" | "overhead";

export interface SpaceRequirement {
  readonly mm: number;
  readonly basis: RequirementBasis;
  /** Manufacturer citation for official figures; null for estimates. */
  readonly source: SourceCitation | null;
  /** One-line explanation of where the number comes from. */
  readonly explanation: string;
}

export interface LaunchMonitorSpaceProfile {
  readonly productSlug: string;
  readonly placement: MonitorPlacementKind;
  readonly roomDepth: SpaceRequirement;
  /**
   * Depth GolfSimWiki plans with: the larger of the published minimum and the screen buffer +
   * ball flight + backswing sum. Matches the depth rule the calculator and room-fit checks apply.
   */
  readonly planningDepthMm: number;
  readonly roomWidth: SpaceRequirement;
  /** Narrowest bay that still works by shifting the ball off-center (GolfSimWiki swing model). */
  readonly offsetMinWidthMm: number;
  readonly ceiling: SpaceRequirement;
  readonly ballToScreen: SpaceRequirement;
  readonly unitToBall: SpaceRequirement;
  /** Floor depth needed behind the ball for backswing and, for rear units, the unit itself. */
  readonly behindBall: SpaceRequirement;
  readonly idealBallToScreenRangeMm: readonly [number, number];
  readonly hittingZone: { readonly widthMm: number; readonly lengthMm: number | null } | null;
  readonly bothHandsSeamless: boolean | null;
  readonly supportsOffsetCalibration: boolean | null;
  /** Manufacturer notes attached to missing space fields (e.g. "manual says 6–8 ft behind ball"). */
  readonly manufacturerNotes: readonly string[];
  /** How many of depth / width / ceiling / ball-to-screen / unit-to-ball are published by the manufacturer. */
  readonly officialFigureCount: number;
}

/** Reference golfer used for estimated ceiling: 5'11" on a 1.5" mat (matches calculator presets). */
export const REFERENCE_MAT_THICKNESS_MM = 38;

const SPACE_PARAM_KEYS = [
  STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
  STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm,
  STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
  STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm,
  STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm,
] as const;

function officialRequirement(product: CatalogProduct, key: string, explanation: string): SpaceRequirement | null {
  const record = getParamRecord(product, key);
  if (record?.status !== "present" || typeof record.value !== "number" || !Number.isFinite(record.value)) {
    return null;
  }
  return { mm: Math.round(record.value), basis: "official", source: record.source, explanation };
}

function estimated(mm: number, explanation: string): SpaceRequirement {
  return { mm: Math.round(mm), basis: "estimated", source: null, explanation };
}

export function resolveMonitorPlacement(product: CatalogProduct): MonitorPlacementKind {
  if (isOverheadPlacedMonitor(product)) {
    return "overhead";
  }
  return isRearPlacedMonitor(product) ? "behind_ball" : "side_of_ball";
}

function defaultUnitToBallMm(placement: MonitorPlacementKind): number {
  if (placement === "behind_ball") {
    return DEFAULT_REAR_UNIT_TO_BALL_MM;
  }
  if (placement === "overhead") {
    return DEFAULT_OVERHEAD_UNIT_TO_BALL_MM;
  }
  return DEFAULT_SIDE_UNIT_TO_BALL_MM;
}

function collectManufacturerNotes(product: CatalogProduct): string[] {
  const notes: string[] = [];
  for (const key of SPACE_PARAM_KEYS) {
    const record = getParamRecord(product, key);
    if (record?.status === "missing" && record.note !== undefined) {
      const trimmed = record.note.trim();
      if (trimmed.length > 0 && !notes.includes(trimmed)) {
        notes.push(trimmed);
      }
    }
  }
  return notes;
}

/**
 * Builds the full room requirement sheet for one launch monitor: every figure is either the
 * manufacturer's published value (with citation) or a labeled estimate from the same space
 * model the calculator uses, so content pages and the calculator never disagree.
 */
export function buildLaunchMonitorSpaceProfile(product: CatalogProduct): LaunchMonitorSpaceProfile {
  if (product.category !== "launch-monitor") {
    throw new Error(`Space profile only applies to launch monitors (got "${product.category}")`);
  }
  const keys = STANDARD_PARAM_KEYS.launchMonitor;
  const placement = resolveMonitorPlacement(product);

  const ballToScreen =
    officialRequirement(product, keys.ballToScreenMinMm, "Manufacturer minimum distance from ball to screen.") ??
    estimated(
      MIN_BALL_TO_SCREEN_MM,
      `Not published. ${formatDualLength(MIN_BALL_TO_SCREEN_MM)} is the general minimum ball flight before an impact screen.`,
    );

  const unitToBall =
    officialRequirement(product, keys.unitToBallMinMm, "Manufacturer distance between the unit and the ball.") ??
    estimated(
      defaultUnitToBallMm(placement),
      "Not published. Typical setback for this mounting style, used by the GolfSimWiki calculator.",
    );

  const behindBallMm =
    placement === "behind_ball"
      ? Math.max(MIN_REAR_BACKSWING_DEPTH_MM, unitToBall.mm + REAR_MONITOR_HALF_DEPTH_MM)
      : MIN_REAR_BACKSWING_DEPTH_MM;
  const behindBall = estimated(
    behindBallMm,
    placement === "behind_ball"
      ? "The unit sits behind the golfer, so its setback plus housing sets the floor depth behind the ball."
      : `Backswing room behind the ball (${formatDualLength(MIN_REAR_BACKSWING_DEPTH_MM)} minimum).`,
  );

  const computedDepthMm = DEFAULT_REAR_WALL_BUFFER_MM + Math.max(MIN_BALL_TO_SCREEN_MM, ballToScreen.mm) + behindBallMm;
  const roomDepth =
    officialRequirement(product, keys.minRoomDepthMm, "Manufacturer minimum room depth.") ??
    estimated(
      computedDepthMm,
      `Not published. Sum of a 12" screen buffer, ${formatDualLength(Math.max(MIN_BALL_TO_SCREEN_MM, ballToScreen.mm))} ball flight and ${formatDualLength(behindBallMm)} behind the ball.`,
    );

  const roomWidth =
    officialRequirement(product, keys.minRoomWidthMm, "Manufacturer minimum room width.") ??
    estimated(
      SINGLE_HAND_CENTER_MIN_WIDTH_MM,
      `Not published. Width for a full driver swing from a centered ball; ${formatDualLength(MIN_OFFSET_VIABLE_WIDTH_MM)} works with an off-center ball.`,
    );

  const swingCeilingMm = BASE_DRIVER_MIN_CEILING_MM + REFERENCE_MAT_THICKNESS_MM;
  const ceiling =
    officialRequirement(product, keys.minCeilingHeightMm, "Manufacturer minimum ceiling height.") ??
    estimated(swingCeilingMm, `Not published. Driver swing clearance for a 5'11" golfer standing on a 1.5" mat.`);

  const zoneWidthMm = getNumberParam(product, keys.hittingZoneWidthMm);
  const zoneLengthMm = getNumberParam(product, keys.hittingZoneLengthMm);

  const officialFigureCount = [roomDepth, roomWidth, ceiling, ballToScreen, unitToBall].filter(
    (item) => item.basis === "official",
  ).length;

  return {
    productSlug: product.slug,
    placement,
    roomDepth,
    planningDepthMm: Math.max(roomDepth.mm, computedDepthMm),
    roomWidth,
    offsetMinWidthMm: MIN_OFFSET_VIABLE_WIDTH_MM,
    ceiling,
    ballToScreen,
    unitToBall,
    behindBall,
    idealBallToScreenRangeMm: [IDEAL_MIN_BALL_TO_SCREEN_MM, IDEAL_MAX_BALL_TO_SCREEN_MM],
    hittingZone:
      zoneWidthMm !== null
        ? { widthMm: Math.round(zoneWidthMm), lengthMm: zoneLengthMm !== null ? Math.round(zoneLengthMm) : null }
        : null,
    bothHandsSeamless: getBooleanParam(product, keys.bothHandsSeamless),
    supportsOffsetCalibration: getBooleanParam(product, keys.supportsOffsetCalibration),
    manufacturerNotes: collectManufacturerNotes(product),
    officialFigureCount,
  };
}
