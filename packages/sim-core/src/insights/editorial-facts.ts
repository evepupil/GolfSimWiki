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
} from "../optics";
import { formatFeetInches } from "../param-helpers";
import {
  BASE_DRIVER_COMFORT_CEILING_MM,
  BASE_DRIVER_MIN_CEILING_MM,
  GOLFER_HEIGHT_CEILING_SLOPE,
  IRON_CEILING_REDUCTION_MM,
  MIN_OFFSET_VIABLE_WIDTH_MM,
  REFERENCE_GOLFER_HEIGHT_MM,
  SINGLE_HAND_CENTER_MIN_WIDTH_MM,
} from "../swing";
import { maxGolferHeightForCeiling } from "./ceiling-table";
import { formatDualLength, inchesToMm } from "./format";
import { REFERENCE_MAT_THICKNESS_MM } from "./space-profile";

/**
 * A fact that hand-written copy may cite with a `{token}` placeholder.
 * Lengths render as `9'0" (2.74 m)` by default and as `9'0"` with the `:ft` suffix.
 */
type EditorialFact =
  { readonly kind: "length"; readonly mm: number } | { readonly kind: "text"; readonly value: string };

function length(mm: number): EditorialFact {
  return { kind: "length", mm };
}

function text(value: string): EditorialFact {
  return { kind: "text", value };
}

const matInches = Math.round((REFERENCE_MAT_THICKNESS_MM / 25.4) * 10) / 10;
const ironNetCeilingMm = BASE_DRIVER_MIN_CEILING_MM - IRON_CEILING_REDUCTION_MM;

/**
 * Every number that editorial copy (hubs, guide intros, FAQ answers) is allowed to quote.
 * Values come from the same constants the calculator uses, so prose and computed tables never disagree.
 */
export const EDITORIAL_FACTS: Readonly<Record<string, EditorialFact>> = {
  referenceGolfer: text(formatFeetInches(REFERENCE_GOLFER_HEIGHT_MM)),
  referenceMat: text(`${String(matInches)} in`),
  ceilingPerInch: text(String(GOLFER_HEIGHT_CEILING_SLOPE)),
  driverCeiling: length(BASE_DRIVER_MIN_CEILING_MM),
  comfortCeiling: length(BASE_DRIVER_COMFORT_CEILING_MM),
  ironCeiling: length(ironNetCeilingMm),
  driverRoomCeiling: length(BASE_DRIVER_MIN_CEILING_MM + REFERENCE_MAT_THICKNESS_MM),
  comfortRoomCeiling: length(BASE_DRIVER_COMFORT_CEILING_MM + REFERENCE_MAT_THICKNESS_MM),
  ironRoomCeiling: length(ironNetCeilingMm + REFERENCE_MAT_THICKNESS_MM),
  tallestIron8ft: text(formatFeetInches(maxGolferHeightForCeiling(inchesToMm(96), REFERENCE_MAT_THICKNESS_MM, "iron"))),
  tallestDriver8ft6: text(
    formatFeetInches(maxGolferHeightForCeiling(inchesToMm(102), REFERENCE_MAT_THICKNESS_MM, "driver")),
  ),
  tallestIron8ft6: text(
    formatFeetInches(maxGolferHeightForCeiling(inchesToMm(102), REFERENCE_MAT_THICKNESS_MM, "iron")),
  ),
  tallestDriver9ft: text(
    formatFeetInches(maxGolferHeightForCeiling(inchesToMm(108), REFERENCE_MAT_THICKNESS_MM, "driver")),
  ),
  tallestDriver10ft: text(
    formatFeetInches(maxGolferHeightForCeiling(inchesToMm(120), REFERENCE_MAT_THICKNESS_MM, "driver")),
  ),
  minBallToScreen: length(MIN_BALL_TO_SCREEN_MM),
  idealBallToScreen: text(
    `${formatFeetInches(IDEAL_MIN_BALL_TO_SCREEN_MM)}–${formatFeetInches(IDEAL_MAX_BALL_TO_SCREEN_MM)}`,
  ),
  minBackswing: length(MIN_REAR_BACKSWING_DEPTH_MM),
  screenBuffer: text(`${String(Math.round(DEFAULT_REAR_WALL_BUFFER_MM / 25.4))} in`),
  centerWidth: length(SINGLE_HAND_CENTER_MIN_WIDTH_MM),
  offsetWidth: length(MIN_OFFSET_VIABLE_WIDTH_MM),
  rearUnitSetback: length(DEFAULT_REAR_UNIT_TO_BALL_MM),
  sideUnitSetback: length(DEFAULT_SIDE_UNIT_TO_BALL_MM),
  overheadUnitSetback: length(DEFAULT_OVERHEAD_UNIT_TO_BALL_MM),
  minDepthSideUnit: length(DEFAULT_REAR_WALL_BUFFER_MM + MIN_BALL_TO_SCREEN_MM + MIN_REAR_BACKSWING_DEPTH_MM),
  minDepthRearUnit: length(
    DEFAULT_REAR_WALL_BUFFER_MM +
      MIN_BALL_TO_SCREEN_MM +
      Math.max(MIN_REAR_BACKSWING_DEPTH_MM, DEFAULT_REAR_UNIT_TO_BALL_MM + REAR_MONITOR_HALF_DEPTH_MM),
  ),
};

const TOKEN_PATTERN = /\{([a-zA-Z0-9]+)(:ft)?\}/g;

/**
 * Replaces `{token}` / `{token:ft}` placeholders with values from EDITORIAL_FACTS.
 * Throws on an unknown token so a typo fails the build instead of shipping a literal brace.
 */
export function resolveEditorialTokens(input: string): string {
  return input.replace(TOKEN_PATTERN, (_match, name: string, suffix: string | undefined) => {
    const fact = EDITORIAL_FACTS[name];
    if (fact === undefined) {
      throw new Error(`Unknown editorial token "{${name}}"`);
    }
    if (fact.kind === "text") {
      return fact.value;
    }
    return suffix === ":ft" ? formatFeetInches(fact.mm) : formatDualLength(fact.mm);
  });
}

/** Lists the tokens a string uses, for content validation. */
export function listEditorialTokens(input: string): string[] {
  return [...input.matchAll(TOKEN_PATTERN)].map((match) => match[1] ?? "");
}
