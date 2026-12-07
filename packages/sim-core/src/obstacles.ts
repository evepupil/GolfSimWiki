import { formatFeetInches, formatInchesUnsigned } from "./param-helpers";
import {
  BOTH_HANDS_CENTER_MIN_WIDTH_MM,
  calculateSwingClearance,
  MIN_OFFSET_VIABLE_WIDTH_MM,
  SINGLE_HAND_CENTER_MIN_WIDTH_MM,
} from "./swing";
import type { ObstacleConflict, RoomSpec, SwingClearanceResult } from "./types";

/** Typical drop height of a center-hung garage trolley motor + rail below ceiling: 12 in (305 mm). */
export const DEFAULT_OVERHEAD_OPENER_DROP_MM = 305;

/**
 * Evaluates real-world garage and basement structural obstacles against the golfer's swing envelope:
 * 1. Center-axis overhead garage door opener motor/rail -> suggests side-mounted jackshaft opener.
 * 2. Low structural beam or HVAC duct below driver swing peak -> suggests protective ceiling baffle or relocation.
 * 3. Side door/window clearances squeezing effective hitting bay width into offset/collision territory.
 */
export function detectObstacleConflicts(
  room: RoomSpec,
  precomputedSwing?: SwingClearanceResult,
): readonly ObstacleConflict[] {
  const swing = precomputedSwing ?? calculateSwingClearance(room);
  const conflicts: ObstacleConflict[] = [];

  if (room.obstacles.hasOverheadGarageOpener) {
    const dropMm = Math.max(50, room.obstacles.openerDropMm ?? DEFAULT_OVERHEAD_OPENER_DROP_MM);
    const openerClearanceAboveMatMm = Math.max(0, swing.effectiveCeilingMm - dropMm);
    const isHardCollision = openerClearanceAboveMatMm < swing.driverMinCeilingMm;
    const shortfallMm = Math.max(0, swing.driverComfortCeilingMm - openerClearanceAboveMatMm);

    conflicts.push({
      kind: "overhead_garage_opener",
      severity: isHardCollision ? "danger" : "warn",
      title: "Overhead Garage Door Opener in Swing Zone",
      detail: isHardCollision
        ? `Center trolley motor drops ${formatInchesUnsigned(dropMm, 0)} to ${formatFeetInches(openerClearanceAboveMatMm)} above mat, colliding with driver follow-through. Convert to a wall-mounted jackshaft opener.`
        : `Center opener rail hangs at ${formatFeetInches(openerClearanceAboveMatMm)} above mat along central bay axis and may obstruct swing or projector throw. Consider a jackshaft opener.`,
      clearanceHeightMm: openerClearanceAboveMatMm,
      shortfallMm,
      suggestedAccessoryKind: "jackshaft_opener",
    });
  }

  if (room.obstacles.lowBeamHeightMm !== null && room.obstacles.lowBeamHeightMm < room.ceilingMm) {
    const beamClearanceAboveMatMm = Math.max(0, Math.round(room.obstacles.lowBeamHeightMm - room.matThicknessMm));
    if (beamClearanceAboveMatMm < swing.driverMinCeilingMm) {
      const shortfallMm = swing.driverMinCeilingMm - beamClearanceAboveMatMm;
      conflicts.push({
        kind: "low_beam_or_duct",
        severity: "danger",
        title: "Low Beam / Duct Below Driver Arc",
        detail: `Beam clearance is ${formatFeetInches(beamClearanceAboveMatMm)} above mat (${formatInchesUnsigned(shortfallMm, 1)} below driver minimum). Shift hitting zone clear of beam or add ceiling baffle protection.`,
        clearanceHeightMm: beamClearanceAboveMatMm,
        shortfallMm,
        suggestedAccessoryKind: "ceiling_baffle",
      });
    } else if (beamClearanceAboveMatMm < swing.driverComfortCeilingMm) {
      const shortfallMm = swing.driverComfortCeilingMm - beamClearanceAboveMatMm;
      conflicts.push({
        kind: "low_beam_or_duct",
        severity: "warn",
        title: "Tight Clearance Under Beam / Duct",
        detail: `Beam leaves ${formatFeetInches(beamClearanceAboveMatMm)} above mat (${formatInchesUnsigned(shortfallMm, 1)} below comfort buffer). Add foam ceiling baffle if positioned downrange.`,
        clearanceHeightMm: beamClearanceAboveMatMm,
        shortfallMm,
        suggestedAccessoryKind: "ceiling_baffle",
      });
    }
  }

  const totalSideClearanceMm =
    Math.max(0, room.obstacles.sideClearanceLeftMm) + Math.max(0, room.obstacles.sideClearanceRightMm);
  const centerTargetWidthMm =
    room.handedness === "both" ? BOTH_HANDS_CENTER_MIN_WIDTH_MM : SINGLE_HAND_CENTER_MIN_WIDTH_MM;

  if (totalSideClearanceMm > 0 && swing.usableWidthMm < centerTargetWidthMm) {
    const isUnplayable = swing.usableWidthMm < MIN_OFFSET_VIABLE_WIDTH_MM;
    const shortfallMm = Math.max(
      0,
      (isUnplayable ? MIN_OFFSET_VIABLE_WIDTH_MM : centerTargetWidthMm) - swing.usableWidthMm,
    );
    conflicts.push({
      kind: "side_clearance_squeeze",
      severity: isUnplayable ? "danger" : "warn",
      title: isUnplayable ? "Side Door Clearance Blocks Safe Swing" : "Side Clearance Forces Hitting Offset",
      detail: isUnplayable
        ? `Reserving ${formatInchesUnsigned(totalSideClearanceMm, 0)} for side door/window clearance shrinks usable width to ${formatFeetInches(swing.usableWidthMm)}, below the 9'0" minimum.`
        : `Reserving ${formatInchesUnsigned(totalSideClearanceMm, 0)} for side door/window clearance narrows usable width to ${formatFeetInches(swing.usableWidthMm)}, requiring off-center hitting.`,
      shortfallMm,
      suggestedAccessoryKind: null,
    });
  }

  return conflicts;
}
