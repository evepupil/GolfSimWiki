/**
 * Single source of truth for residential golf simulator room dimension bounds (in integer millimeters)
 * shared across calculator sliders/inputs, builder quick-edit controls, and URL share-codec validation.
 */
export interface RoomDimensionBound {
  readonly minMm: number;
  readonly maxMm: number;
  readonly stepMm: number;
}

export interface NumericBound {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

export const CUSTOM_THROW_RATIO_BOUNDS = {
  min: 0.2,
  max: 3.0,
  step: 0.01,
} as const satisfies NumericBound;

/**
 * Clamps and rounds a custom projector throw ratio to 3 decimal places, returning null for non-finite inputs.
 */
export function normalizeCustomThrowRatio(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const clamped = Math.min(CUSTOM_THROW_RATIO_BOUNDS.max, Math.max(CUSTOM_THROW_RATIO_BOUNDS.min, value));
  return Math.round(clamped * 1000) / 1000;
}

export const ROOM_DIMENSION_BOUNDS = {
  widthMm: { minMm: 1829, maxMm: 8534, stepMm: 25 },
  depthMm: { minMm: 2438, maxMm: 9144, stepMm: 25 },
  ceilingMm: { minMm: 2134, maxMm: 4572, stepMm: 25 },
  golferHeightMm: { minMm: 1473, maxMm: 2083, stepMm: 13 },
  matThicknessMm: { minMm: 12, maxMm: 90, stepMm: 3 },
  openerDropMm: { minMm: 100, maxMm: 762, stepMm: 13 },
  lowBeamHeightMm: { minMm: 1829, maxMm: 4572, stepMm: 25 },
  sideClearanceMm: { minMm: 0, maxMm: 1829, stepMm: 25 },
} as const satisfies Record<string, RoomDimensionBound>;

/**
 * Computes valid floor-to-beam height bounds clamped against the active room ceiling height,
 * guaranteeing `minMm <= maxMm` even when given a ceiling lower than the nominal 6'0" beam floor.
 */
export function getLowBeamHeightBounds(ceilingMm: number): RoomDimensionBound {
  const safeCeilingMm = Number.isFinite(ceilingMm)
    ? Math.min(ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm, Math.round(ceilingMm))
    : ROOM_DIMENSION_BOUNDS.lowBeamHeightMm.maxMm;
  const maxMm = Math.max(0, safeCeilingMm);
  const minMm = Math.min(ROOM_DIMENSION_BOUNDS.lowBeamHeightMm.minMm, maxMm);
  return {
    minMm,
    maxMm: Math.max(minMm, maxMm),
    stepMm: ROOM_DIMENSION_BOUNDS.lowBeamHeightMm.stepMm,
  };
}

/**
 * Computes valid single-side door/wall clearance bounds clamped against the active room width,
 * guaranteeing `minMm <= maxMm`.
 */
export function getSideClearanceBounds(widthMm: number): RoomDimensionBound {
  const safeMaxMm = Number.isFinite(widthMm)
    ? Math.max(
        ROOM_DIMENSION_BOUNDS.sideClearanceMm.minMm,
        Math.min(ROOM_DIMENSION_BOUNDS.sideClearanceMm.maxMm, Math.round(widthMm)),
      )
    : ROOM_DIMENSION_BOUNDS.sideClearanceMm.maxMm;
  return {
    minMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.minMm,
    maxMm: safeMaxMm,
    stepMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.stepMm,
  };
}
