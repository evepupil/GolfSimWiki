import { STANDARD_PARAM_KEYS, type CatalogProduct } from "@golfsim/catalog";
import { isOverheadPlacedMonitor } from "../optics";
import { getNumberParam } from "../param-helpers";
import {
  BASE_DRIVER_COMFORT_CEILING_MM,
  BASE_DRIVER_MIN_CEILING_MM,
  GOLFER_HEIGHT_CEILING_SLOPE,
  IRON_CEILING_REDUCTION_MM,
  REFERENCE_GOLFER_HEIGHT_MM,
} from "../swing";
import { inchesToMm } from "./format";

/** Golfer heights shown in ceiling tables: 5'4" to 6'4" in 2" steps. */
export const REFERENCE_GOLFER_HEIGHTS_MM: readonly number[] = [64, 66, 68, 70, 72, 74, 76].map(inchesToMm);

export interface CeilingRequirementRow {
  readonly golferHeightMm: number;
  /** Floor-to-ceiling height needed to swing a driver (mat thickness already added) (mm). */
  readonly driverMinRoomCeilingMm: number;
  /** Floor-to-ceiling height for a relaxed, full-speed driver swing (mm). */
  readonly driverComfortRoomCeilingMm: number;
  /** Floor-to-ceiling height needed for mid and short irons (mm). */
  readonly ironMinRoomCeilingMm: number;
}

function heightAdjustmentMm(golferHeightMm: number): number {
  return Math.round((golferHeightMm - REFERENCE_GOLFER_HEIGHT_MM) * GOLFER_HEIGHT_CEILING_SLOPE);
}

/**
 * Room ceiling heights needed per golfer height, using the calculator's swing model
 * (net clearance above the mat) plus the mat thickness the golfer stands on.
 */
export function buildCeilingRequirementTable(
  matThicknessMm: number,
  heightsMm: readonly number[] = REFERENCE_GOLFER_HEIGHTS_MM,
): CeilingRequirementRow[] {
  const mat = Math.max(0, Math.round(matThicknessMm));
  return heightsMm.map((golferHeightMm) => {
    const adjust = heightAdjustmentMm(golferHeightMm);
    const driverMin = BASE_DRIVER_MIN_CEILING_MM + adjust;
    return {
      golferHeightMm,
      driverMinRoomCeilingMm: driverMin + mat,
      driverComfortRoomCeilingMm: BASE_DRIVER_COMFORT_CEILING_MM + adjust + mat,
      ironMinRoomCeilingMm: driverMin - IRON_CEILING_REDUCTION_MM + mat,
    };
  });
}

export type SwingClub = "driver" | "iron";

/**
 * Tallest golfer (mm) who can make a full swing with the given club under a ceiling, after the mat.
 * Inverts the swing model: required = base + (height - 5'11") x slope.
 */
export function maxGolferHeightForCeiling(ceilingMm: number, matThicknessMm: number, club: SwingClub): number {
  const netCeilingMm = ceilingMm - Math.max(0, matThicknessMm);
  const baseMm =
    club === "driver" ? BASE_DRIVER_MIN_CEILING_MM : BASE_DRIVER_MIN_CEILING_MM - IRON_CEILING_REDUCTION_MM;
  return Math.round(REFERENCE_GOLFER_HEIGHT_MM + (netCeilingMm - baseMm) / GOLFER_HEIGHT_CEILING_SLOPE);
}

/**
 * Whether a launch monitor itself can go under a ceiling of the given height, ignoring the golfer's swing.
 * A published minimum ceiling is respected as-is; ceiling-mounted units without one need at least the
 * reference driver clearance, since they hang above the swing. Floor units impose no ceiling limit of their own.
 */
export function launchMonitorAllowsCeiling(product: CatalogProduct, ceilingMm: number): boolean {
  const publishedMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
  if (publishedMinMm !== null) {
    return publishedMinMm <= ceilingMm;
  }
  if (isOverheadPlacedMonitor(product)) {
    return ceilingMm >= BASE_DRIVER_MIN_CEILING_MM;
  }
  return true;
}
