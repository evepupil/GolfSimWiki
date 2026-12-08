import { STANDARD_PARAM_KEYS, type UnitSystem } from "@golfsim/catalog";
import { buildBlueprintGeometry } from "./blueprint-geometry";
import { detectObstacleConflicts } from "./obstacles";
import { calculateOpticsLayout } from "./optics";
import { getNumberParam, normalizeRoomSpec, worstSafetyStatus } from "./param-helpers";
import { buildSummaryPills } from "./summary-pills";
import { calculateSwingClearance } from "./swing";
import type { RoomEvaluationOptions, RoomEvaluationResult, RoomSpec, SafetyStatus } from "./types";

export { buildBlueprintGeometry } from "./blueprint-geometry";
export { buildSummaryPills } from "./summary-pills";

/**
 * Full single-call room evaluation combining swing clearance, obstacle detection,
 * screen/projector optics, dual-view 2D blueprint geometry, and summary pills.
 */
export function evaluateRoom(rawRoom: RoomSpec, options?: RoomEvaluationOptions): RoomEvaluationResult {
  const normalizedInput = normalizeRoomSpec(rawRoom);
  const matThicknessOverride = getNumberParam(options?.mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const effectiveRoom =
    matThicknessOverride !== null
      ? normalizeRoomSpec({
          ...normalizedInput,
          matThicknessMm: Math.round(matThicknessOverride),
        })
      : normalizedInput;

  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const swing = calculateSwingClearance(effectiveRoom);
  const obstacles = detectObstacleConflicts(effectiveRoom, swing, unitSystem);
  const optics = calculateOpticsLayout(effectiveRoom, swing, {
    enclosure: options?.enclosure ?? null,
    projector: options?.projector ?? null,
    launchMonitor: options?.launchMonitor ?? null,
    customThrowRatio: options?.customThrowRatio ?? null,
    unitSystem,
  });
  const blueprint = buildBlueprintGeometry(effectiveRoom, swing, obstacles, optics, options);
  const summaryPills = buildSummaryPills(effectiveRoom, swing, obstacles, optics, unitSystem);

  const obstacleStatuses: SafetyStatus[] = obstacles.map((item) => item.severity);
  const overallStatus = worstSafetyStatus([swing.overallStatus, optics.opticsStatus, ...obstacleStatuses]);

  return {
    room: effectiveRoom,
    overallStatus,
    swing,
    obstacles,
    optics,
    blueprint,
    summaryPills,
  };
}
