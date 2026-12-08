import { normalizeRoomSpec, worstSafetyStatus } from "./param-helpers";
import type { OffsetDirection, RoomSpec, SafetyStatus, SwingClearanceResult } from "./types";

/** Baseline golfer height: 5'11" (71 in = 1803 mm). */
export const REFERENCE_GOLFER_HEIGHT_MM = 1803;

/** Minimum critical net ceiling height above mat for 5'11" driver swing: 9'0" (2743 mm). */
export const BASE_DRIVER_MIN_CEILING_MM = 2743;

/** Comfortable net ceiling height above mat for 5'11" driver swing: 9'6" (2896 mm). */
export const BASE_DRIVER_COMFORT_CEILING_MM = 2896;

/** Dynamic height scaling multiplier applied to (golferHeightMm - 1803). */
export const GOLFER_HEIGHT_CEILING_SLOPE = 1.15;

/** Mid/short iron swing ceiling requirement is 8 in (203 mm) lower than driver. */
export const IRON_CEILING_REDUCTION_MM = 203;

/** Comfortable lateral clearance from ball to golfer's back-side wall: 6.5 ft (1981 mm). */
export const BACK_SWING_COMFORT_CLEARANCE_MM = 1981;

/** Minimum critical lateral clearance from ball to golfer's back-side wall: 5.5 ft (1676 mm). */
export const BACK_SWING_MIN_CLEARANCE_MM = 1676;

/** Minimum lateral clearance from ball to golfer's chest/toe-side wall: 3.5 ft (1067 mm). */
export const FRONT_SIDE_MIN_CLEARANCE_MM = 1067;

/** Minimum usable width for single-handed centered hitting without offset: 13.0 ft (3962 mm). */
export const SINGLE_HAND_CENTER_MIN_WIDTH_MM = 3962;

/** Minimum usable width for RH + LH centered play without moving mat: 14.0 ft (4267 mm). */
export const BOTH_HANDS_CENTER_MIN_WIDTH_MM = 4267;

/** Half of BOTH_HANDS_CENTER_MIN_WIDTH_MM so dual-tee split offset stays continuous across 3962 mm and 4267 mm. */
const BOTH_HANDS_HALF_TARGET_MM = BOTH_HANDS_CENTER_MIN_WIDTH_MM / 2;

/** Absolute minimum usable width to swing driver even with maximum hitting offset: 9.0 ft (2743 mm). */
export const MIN_OFFSET_VIABLE_WIDTH_MM = 2743;

/**
 * Computes effective ceiling clearance (deducting hitting mat thickness first) and lateral
 * hitting offset for narrow garages.
 *
 * Top-View Coordinate Convention (facing the impact screen at y = 0):
 * - x = 0 is the Left Wall; x = room.widthMm is the Right Wall.
 * - A Right-Handed ("right") golfer stands to the LEFT (-X) of the ball facing +X, so their
 *   stance and flattened driver backswing arc extend toward the Left Wall (requiring 1676..1981 mm
 *   from ball to Left boundary), while the chest/toe side toward the Right Wall only requires 1067 mm.
 *   In rooms narrower than 3962 mm (13 ft), the ball must therefore offset RIGHT (+X) of center.
 * - A Left-Handed ("left") golfer mirrors this, standing to the RIGHT (+X) of the ball and
 *   offsetting the ball LEFT (-X) of center in narrow rooms.
 */
export function calculateSwingClearance(rawRoom: RoomSpec): SwingClearanceResult {
  const room = normalizeRoomSpec(rawRoom);
  const effectiveCeilingMm = Math.max(0, Math.round(room.ceilingMm - room.matThicknessMm));
  const heightAdjustmentMm = Math.round(
    (room.golferHeightMm - REFERENCE_GOLFER_HEIGHT_MM) * GOLFER_HEIGHT_CEILING_SLOPE,
  );

  const driverMinCeilingMm = BASE_DRIVER_MIN_CEILING_MM + heightAdjustmentMm;
  const driverComfortCeilingMm = BASE_DRIVER_COMFORT_CEILING_MM + heightAdjustmentMm;
  const ironMinCeilingMm = driverMinCeilingMm - IRON_CEILING_REDUCTION_MM;
  const ironComfortCeilingMm = driverComfortCeilingMm - IRON_CEILING_REDUCTION_MM;

  const driverMarginMm = effectiveCeilingMm - driverMinCeilingMm;
  const driverComfortMarginMm = effectiveCeilingMm - driverComfortCeilingMm;
  const ironMarginMm = effectiveCeilingMm - ironMinCeilingMm;

  const canSwingDriver = effectiveCeilingMm >= driverMinCeilingMm;
  const canSwingIrons = effectiveCeilingMm >= ironMinCeilingMm;

  let ceilingStatus: SafetyStatus;
  if (!canSwingDriver) {
    ceilingStatus = "danger";
  } else if (effectiveCeilingMm < driverComfortCeilingMm) {
    ceilingStatus = "warn";
  } else {
    ceilingStatus = "safe";
  }

  const clampedRoomWidthMm = Math.max(0, Math.round(room.widthMm));
  const usableLeftXMm = Math.min(clampedRoomWidthMm, Math.max(0, Math.round(room.obstacles.sideClearanceLeftMm)));
  const usableRightXMm = Math.min(
    clampedRoomWidthMm,
    Math.max(usableLeftXMm, clampedRoomWidthMm - Math.max(0, Math.round(room.obstacles.sideClearanceRightMm))),
  );
  const usableWidthMm = usableRightXMm - usableLeftXMm;
  const usableCenterXMm = Math.round((usableLeftXMm + usableRightXMm) / 2);
  const bothHandsCenterViable = usableWidthMm >= BOTH_HANDS_CENTER_MIN_WIDTH_MM;

  let hittingPointXMm = usableCenterXMm;
  let rightHandedPointXMm = usableCenterXMm;
  let leftHandedPointXMm = usableCenterXMm;
  let recommendedOffsetMm = 0;
  let offsetDirection: OffsetDirection = "none";
  let requiresDualHittingPositions = false;
  let lateralStatus: SafetyStatus = "safe";

  if (room.handedness === "right") {
    if (usableWidthMm >= SINGLE_HAND_CENTER_MIN_WIDTH_MM) {
      hittingPointXMm = usableCenterXMm;
      recommendedOffsetMm = 0;
      offsetDirection = "none";
      lateralStatus = "safe";
    } else if (usableWidthMm >= MIN_OFFSET_VIABLE_WIDTH_MM) {
      const targetBackClearanceMm = Math.min(
        BACK_SWING_COMFORT_CLEARANCE_MM,
        usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM,
      );
      hittingPointXMm = usableLeftXMm + targetBackClearanceMm;
      recommendedOffsetMm = Math.max(0, hittingPointXMm - usableCenterXMm);
      offsetDirection = recommendedOffsetMm > 0 ? "right" : "none";
      lateralStatus = recommendedOffsetMm > 0 ? "warn" : "safe";
    } else {
      const clampedBackClearanceMm = Math.max(
        Math.round(usableWidthMm / 2),
        usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM,
      );
      hittingPointXMm = Math.min(usableRightXMm, usableLeftXMm + clampedBackClearanceMm);
      recommendedOffsetMm = Math.max(0, hittingPointXMm - usableCenterXMm);
      offsetDirection = recommendedOffsetMm > 0 ? "right" : "none";
      lateralStatus = "danger";
    }
    rightHandedPointXMm = hittingPointXMm;
    leftHandedPointXMm = hittingPointXMm;
  } else if (room.handedness === "left") {
    if (usableWidthMm >= SINGLE_HAND_CENTER_MIN_WIDTH_MM) {
      hittingPointXMm = usableCenterXMm;
      recommendedOffsetMm = 0;
      offsetDirection = "none";
      lateralStatus = "safe";
    } else if (usableWidthMm >= MIN_OFFSET_VIABLE_WIDTH_MM) {
      const targetBackClearanceMm = Math.min(
        BACK_SWING_COMFORT_CLEARANCE_MM,
        usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM,
      );
      hittingPointXMm = usableRightXMm - targetBackClearanceMm;
      recommendedOffsetMm = Math.max(0, usableCenterXMm - hittingPointXMm);
      offsetDirection = recommendedOffsetMm > 0 ? "left" : "none";
      lateralStatus = recommendedOffsetMm > 0 ? "warn" : "safe";
    } else {
      const clampedBackClearanceMm = Math.max(
        Math.round(usableWidthMm / 2),
        usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM,
      );
      hittingPointXMm = Math.max(usableLeftXMm, usableRightXMm - clampedBackClearanceMm);
      recommendedOffsetMm = Math.max(0, usableCenterXMm - hittingPointXMm);
      offsetDirection = recommendedOffsetMm > 0 ? "left" : "none";
      lateralStatus = "danger";
    }
    rightHandedPointXMm = hittingPointXMm;
    leftHandedPointXMm = hittingPointXMm;
  } else {
    // room.handedness === "both"
    if (bothHandsCenterViable) {
      hittingPointXMm = usableCenterXMm;
      rightHandedPointXMm = usableCenterXMm;
      leftHandedPointXMm = usableCenterXMm;
      recommendedOffsetMm = 0;
      offsetDirection = "none";
      requiresDualHittingPositions = false;
      lateralStatus = "safe";
    } else if (usableWidthMm >= MIN_OFFSET_VIABLE_WIDTH_MM) {
      // Continuous and monotonic across 3962 mm and 4267 mm boundaries, keeping >= 1 mm split whenever < 4267 mm
      const targetBackClearanceMm = Math.min(BOTH_HANDS_HALF_TARGET_MM, usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM);
      const splitOffsetMm = Math.max(1, Math.round(usableLeftXMm + targetBackClearanceMm - usableCenterXMm));
      hittingPointXMm = usableCenterXMm;
      recommendedOffsetMm = splitOffsetMm;
      leftHandedPointXMm = Math.max(usableLeftXMm, usableCenterXMm - splitOffsetMm);
      rightHandedPointXMm = Math.min(usableRightXMm, usableCenterXMm + splitOffsetMm);
      offsetDirection = "none";
      requiresDualHittingPositions = true;
      lateralStatus = "warn";
    } else {
      const clampedBackClearanceMm = Math.max(
        Math.round(usableWidthMm / 2),
        usableWidthMm - FRONT_SIDE_MIN_CLEARANCE_MM,
      );
      const splitOffsetMm = Math.max(0, Math.round(usableLeftXMm + clampedBackClearanceMm - usableCenterXMm));
      hittingPointXMm = usableCenterXMm;
      recommendedOffsetMm = splitOffsetMm;
      leftHandedPointXMm = Math.max(usableLeftXMm, usableCenterXMm - splitOffsetMm);
      rightHandedPointXMm = Math.min(usableRightXMm, usableCenterXMm + splitOffsetMm);
      offsetDirection = "none";
      requiresDualHittingPositions = true;
      lateralStatus = "danger";
    }
  }

  const leftClearanceFromBallMm = Math.max(0, hittingPointXMm - usableLeftXMm);
  const rightClearanceFromBallMm = Math.max(0, usableRightXMm - hittingPointXMm);

  return {
    effectiveCeilingMm,
    driverMinCeilingMm,
    driverComfortCeilingMm,
    ironMinCeilingMm,
    ironComfortCeilingMm,
    driverMarginMm,
    driverComfortMarginMm,
    ironMarginMm,
    canSwingDriver,
    canSwingIrons,
    ceilingStatus,
    usableWidthMm,
    usableCenterXMm,
    hittingPointXMm,
    rightHandedPointXMm,
    leftHandedPointXMm,
    leftClearanceFromBallMm,
    rightClearanceFromBallMm,
    recommendedOffsetMm,
    offsetDirection,
    bothHandsCenterViable,
    requiresDualHittingPositions,
    lateralStatus,
    overallStatus: worstSafetyStatus([ceilingStatus, lateralStatus]),
  };
}
