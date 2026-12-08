import type { UnitSystem } from "@golfsim/catalog";
import {
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  normalizeRoomSpec,
} from "./param-helpers";
import { MIN_OFFSET_VIABLE_WIDTH_MM } from "./swing";
import type {
  BlueprintSummaryPill,
  ObstacleConflict,
  OpticsLayoutResult,
  RoomSpec,
  SwingClearanceResult,
} from "./types";

/**
 * Generates 3~5 concise English summary pills highlighting ceiling margin, hitting offset,
 * projector shadow clearance, overhead monitor/projector interference, and critical garage obstacles.
 */
export function buildSummaryPills(
  rawRoom: RoomSpec,
  swing: SwingClearanceResult,
  obstacles: readonly ObstacleConflict[],
  optics: OpticsLayoutResult,
  unitSystem: UnitSystem = "imperial",
): readonly BlueprintSummaryPill[] {
  const room = normalizeRoomSpec(rawRoom);
  const pills: BlueprintSummaryPill[] = [];

  // 1. Ceiling / Driver clearance pill
  if (swing.ceilingStatus === "safe") {
    pills.push({
      id: "ceiling",
      status: "safe",
      label: `Driver Swing Clear (${formatSignedMarginByUnit(swing.driverMarginMm, 1, unitSystem)})`,
    });
  } else if (swing.ceilingStatus === "warn") {
    pills.push({
      id: "ceiling",
      status: "warn",
      label: `Tight Driver Ceiling (${formatSignedMarginByUnit(swing.driverMarginMm, 1, unitSystem)})`,
    });
  } else if (swing.canSwingIrons) {
    pills.push({
      id: "ceiling",
      status: "danger",
      label: `Irons Only (${formatSignedMarginByUnit(swing.driverMarginMm, 1, unitSystem)} Driver)`,
    });
  } else {
    pills.push({
      id: "ceiling",
      status: "danger",
      label: `Ceiling Too Low (${formatSignedMarginByUnit(swing.driverMarginMm, 1, unitSystem)})`,
    });
  }

  // 2. Lateral width & hitting offset pill
  if (swing.lateralStatus === "safe") {
    pills.push({
      id: "offset",
      status: "safe",
      label:
        room.handedness === "both"
          ? "Centered RH/LH Stance Clear"
          : `Centered Stance (${unitSystem === "metric" ? "0 cm" : "0 in"} Offset)`,
    });
  } else if (swing.lateralStatus === "warn") {
    if (room.handedness === "both") {
      pills.push({
        id: "offset",
        status: "warn",
        label: `Split RH/LH Offset (${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} Each Side)`,
      });
    } else {
      const dirWord = swing.offsetDirection === "left" ? "Left" : "Right";
      pills.push({
        id: "offset",
        status: "warn",
        label: `${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} ${dirWord} Offset Needed`,
      });
    }
  } else {
    pills.push({
      id: "offset",
      status: "danger",
      label: `Width Under ${formatDimensionByUnit(MIN_OFFSET_VIABLE_WIDTH_MM, unitSystem)} (${formatDimensionByUnit(swing.usableWidthMm, unitSystem)} Usable)`,
    });
  }

  // 3. Projector throw & shadow pill
  if (!optics.throwFitsRoomDepth) {
    pills.push({
      id: "optics",
      status: "danger",
      label: `Throw Needs ${formatDimensionByUnit(optics.throwMinMm, unitSystem)} Depth`,
    });
  } else if (optics.shadowStatus === "safe") {
    pills.push({
      id: "optics",
      status: "safe",
      label: optics.mountedBehindGolfer
        ? `Clear Overhead Throw (${formatDimensionByUnit(optics.recommendedMountThrowMm, unitSystem)})`
        : "Zero Shadow Short-Throw Zone",
    });
  } else if (optics.shadowStatus === "warn") {
    pills.push({
      id: "optics",
      status: "warn",
      label: "Side Lens Shift Required (Shadow)",
    });
  } else {
    pills.push({
      id: "optics",
      status: "danger",
      label: "Shadow Hazard (Rear Long-Throw)",
    });
  }

  // 4. Overhead launch monitor vs ceiling projector mount collision pill
  if (optics.overheadMonitorCollision !== null && optics.overheadMonitorCollision.status !== "safe") {
    const col = optics.overheadMonitorCollision;
    pills.push({
      id: "overhead-collision",
      status: col.status,
      label:
        col.status === "danger"
          ? "Overhead LM & Projector Clash"
          : col.gapMm < 0
            ? "Projector Throw Overlaps Overhead LM"
            : `Tight LM / Projector Gap (${formatSmallLengthByUnit(col.gapMm, 0, unitSystem)})`,
    });
  }

  // 5. Optional top obstacle pill when overhead opener or beam interferes
  const primaryObstacle =
    obstacles.find((item) => item.kind === "overhead_garage_opener") ??
    obstacles.find((item) => item.kind === "low_beam_or_duct");
  if (primaryObstacle !== undefined) {
    pills.push({
      id: "obstacle",
      status: primaryObstacle.severity,
      label:
        primaryObstacle.kind === "overhead_garage_opener"
          ? "Opener Conflict (Jackshaft Mod)"
          : "Low Beam / Duct Interference",
    });
  }

  return pills;
}
