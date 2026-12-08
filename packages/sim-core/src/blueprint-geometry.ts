import { STANDARD_PARAM_KEYS, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import { DEFAULT_OVERHEAD_OPENER_DROP_MM, detectObstacleConflicts } from "./obstacles";
import {
  DEFAULT_OVERHEAD_UNIT_TO_BALL_MM,
  DEFAULT_REAR_UNIT_TO_BALL_MM,
  DEFAULT_SIDE_UNIT_TO_BALL_MM,
  GOLF_BALL_RADIUS_MM,
  MIN_BALL_TO_SCREEN_MM,
  OVERHEAD_MONITOR_ZONE_DEPTH_MM,
  OVERHEAD_MONITOR_ZONE_WIDTH_MM,
  PROJECTOR_CEILING_MOUNT_DROP_MM,
  REAR_MONITOR_HALF_DEPTH_MM,
  REAR_MONITOR_ZONE_DEPTH_MM,
  REAR_MONITOR_ZONE_WIDTH_MM,
  SIDE_MONITOR_ZONE_DEPTH_MM,
  SIDE_MONITOR_ZONE_WIDTH_MM,
  WEDGE_LAUNCH_ANGLE_DEG,
  calculateOpticsLayout,
  isOverheadPlacedMonitor,
  isRearPlacedMonitor,
} from "./optics";
import {
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  getBooleanParam,
  getNumberParam,
  normalizeRoomSpec,
} from "./param-helpers";
import { BACK_SWING_COMFORT_CLEARANCE_MM, FRONT_SIDE_MIN_CLEARANCE_MM, calculateSwingClearance } from "./swing";
import type {
  BlueprintAnnotation,
  BlueprintDeviceZone,
  BlueprintGeometry,
  BlueprintHittingPoint,
  BlueprintObstacleShape,
  BlueprintOffsetIndicator,
  BlueprintPoint,
  BlueprintPolygon,
  BlueprintRect,
  ObstacleConflict,
  OpticsLayoutResult,
  RoomEvaluationOptions,
  RoomSpec,
  SafetyStatus,
  SwingClearanceResult,
} from "./types";

const DEFAULT_MAT_WIDTH_MM = 1524;
const DEFAULT_MAT_LENGTH_MM = 1219;
const MIN_MAT_RENDER_WIDTH_MM = 900;
const MIN_MAT_RENDER_THICKNESS_MM = 10;
const RIGHT_HANDED_MAT_STANCE_SHIFT_MM = -300;
const LEFT_HANDED_MAT_STANCE_SHIFT_MM = 300;

const OVERHEAD_MIN_SCREEN_GAP_MM = 200;
const SWING_ENVELOPE_RADIUS_Y_MM = 1524;
const PROJECTOR_MOUNT_ZONE_WIDTH_MM = 460;
const PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM = 160;
const PROJECTOR_LENS_SHIFT_OFFSET_MM = 750;
const PROJECTOR_SIDE_WALL_MARGIN_MM = 300;

const OPENER_MOTOR_WIDTH_MM = 520;
const OPENER_MOTOR_MIN_SPAN_MM = 900;
const OPENER_MOTOR_MAX_SPAN_MM = 1800;
const OPENER_MOTOR_DEPTH_RATIO = 0.3;
const OPENER_MIN_SCREEN_OFFSET_MM = 900;

const LOW_BEAM_RENDER_DEPTH_MM = 350;
const LOW_BEAM_MIN_SCREEN_OFFSET_MM = 600;
const LOW_BEAM_BALL_LEAD_MM = 200;
const LOW_BEAM_MIN_DROP_MM = 50;

const ANNOTATION_SHADOW_FLOOR_OFFSET_MM = 500;

const MIN_GOLFER_RENDER_HEIGHT_MM = 600;
const SWING_ARC_MAX_FWD_REACH_MM = 1180;
const SWING_ARC_MAX_REAR_REACH_MM = 1420;
const SWING_ARC_FWD_RATIO = 0.22;
const SWING_ARC_REAR_RATIO = 0.27;
const SWING_ARC_MIN_WALL_PAD_MM = 80;
const SWING_ARC_APEX_MARGIN_RATIO = 0.2;
const SWING_ARC_FRONT_HANDLE_Y_RATIO = 0.34;
const SWING_ARC_LEFT_HANDLE_X_RATIO = 0.48;
const SWING_ARC_RIGHT_HANDLE_X_RATIO = 0.54;
const SWING_ARC_REAR_HANDLE_Y_RATIO = 0.38;
const SWING_ARC_RADIUS_SCALE = 0.55;

function resolveLaunchMonitorZoneTop(
  room: RoomSpec,
  swing: SwingClearanceResult,
  optics: OpticsLayoutResult,
  launchMonitor: CatalogProduct | null,
): BlueprintDeviceZone {
  const unitToBallMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);
  const minDepthMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
  const minWidthMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm);
  const minCeilingMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
  const bothHandsSeamless = getBooleanParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless);

  const fitsWidth = minWidthMm === null || swing.usableWidthMm >= minWidthMm;
  const fitsCeiling = minCeilingMm === null || room.ceilingMm >= minCeilingMm;
  const fitsDeclaredDepth = minDepthMm === null || room.depthMm >= minDepthMm;
  const handednessWarn: SafetyStatus = room.handedness === "both" && bothHandsSeamless === false ? "warn" : "safe";

  if (launchMonitor !== null && isRearPlacedMonitor(launchMonitor)) {
    const rearOffsetMm = unitToBallMm ?? DEFAULT_REAR_UNIT_TO_BALL_MM;
    const zoneWidthMm = REAR_MONITOR_ZONE_WIDTH_MM;
    const zoneDepthMm = REAR_MONITOR_ZONE_DEPTH_MM;
    const targetYMm = optics.ballYMm + rearOffsetMm;
    const fitsRearZone = targetYMm + REAR_MONITOR_HALF_DEPTH_MM <= room.depthMm;
    const fitsAll = fitsRearZone && fitsWidth && fitsCeiling && fitsDeclaredDepth && optics.depthStatus !== "danger";

    return {
      label: launchMonitor.modelName,
      rect: {
        xMm: Math.round(swing.hittingPointXMm - zoneWidthMm / 2),
        yMm: Math.min(Math.max(0, room.depthMm - zoneDepthMm), Math.round(targetYMm - REAR_MONITOR_HALF_DEPTH_MM)),
        widthMm: zoneWidthMm,
        heightMm: zoneDepthMm,
      },
      status: fitsAll ? handednessWarn : "danger",
    };
  }

  if (launchMonitor !== null && isOverheadPlacedMonitor(launchMonitor)) {
    const zoneWidthMm = OVERHEAD_MONITOR_ZONE_WIDTH_MM;
    const zoneDepthMm = OVERHEAD_MONITOR_ZONE_DEPTH_MM;
    const aheadOffsetMm = unitToBallMm ?? DEFAULT_OVERHEAD_UNIT_TO_BALL_MM;
    const fitsAll = fitsWidth && fitsCeiling && fitsDeclaredDepth && optics.depthStatus !== "danger";

    return {
      label: launchMonitor.modelName,
      rect: {
        xMm: Math.round(swing.hittingPointXMm - zoneWidthMm / 2),
        yMm: Math.max(
          optics.screenPlaneYMm + OVERHEAD_MIN_SCREEN_GAP_MM,
          Math.round(optics.ballYMm - aheadOffsetMm - zoneDepthMm / 2),
        ),
        widthMm: zoneWidthMm,
        heightMm: zoneDepthMm,
      },
      status: fitsAll ? handednessWarn : "danger",
    };
  }

  // Default: side floor photometric unit placed across the ball on the toe/chest side
  const zoneWidthMm = SIDE_MONITOR_ZONE_WIDTH_MM;
  const zoneDepthMm = SIDE_MONITOR_ZONE_DEPTH_MM;
  const sideGapMm = unitToBallMm ?? DEFAULT_SIDE_UNIT_TO_BALL_MM;
  const monitorXMm =
    room.handedness === "left"
      ? Math.max(0, Math.round(swing.hittingPointXMm - sideGapMm - zoneWidthMm))
      : Math.min(Math.max(0, room.widthMm - zoneWidthMm), Math.round(swing.hittingPointXMm + sideGapMm));
  const fitsAll =
    launchMonitor === null || (fitsWidth && fitsCeiling && fitsDeclaredDepth && optics.depthStatus !== "danger");

  return {
    label: launchMonitor ? launchMonitor.modelName : "Floor Monitor Zone",
    rect: {
      xMm: monitorXMm,
      yMm: Math.max(0, Math.round(optics.ballYMm - zoneDepthMm / 2)),
      widthMm: zoneWidthMm,
      heightMm: zoneDepthMm,
    },
    status: fitsAll ? handednessWarn : "danger",
  };
}

/**
 * Builds pure millimeter-coordinate 2D SVG geometry for both Top View and Side View.
 */
export function buildBlueprintGeometry(
  rawRoom: RoomSpec,
  precomputedSwing?: SwingClearanceResult,
  precomputedObstacles?: readonly ObstacleConflict[],
  precomputedOptics?: OpticsLayoutResult,
  options?: RoomEvaluationOptions,
): BlueprintGeometry {
  const room = normalizeRoomSpec(rawRoom);
  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const mat = options?.mat ?? null;
  const launchMonitor = options?.launchMonitor ?? null;
  const swing = precomputedSwing ?? calculateSwingClearance(room);
  const obstacles = precomputedObstacles ?? detectObstacleConflicts(room, swing, unitSystem);
  const optics =
    precomputedOptics ??
    calculateOpticsLayout(room, swing, {
      enclosure: options?.enclosure ?? null,
      projector: options?.projector ?? null,
      launchMonitor,
    });

  const matWidthMm = Math.min(
    Math.max(MIN_MAT_RENDER_WIDTH_MM, swing.usableWidthMm),
    Math.round(getNumberParam(mat, STANDARD_PARAM_KEYS.mat.matWidthMm) ?? DEFAULT_MAT_WIDTH_MM),
  );
  const matLengthMm = Math.round(getNumberParam(mat, STANDARD_PARAM_KEYS.mat.matLengthMm) ?? DEFAULT_MAT_LENGTH_MM);

  // --- TOP VIEW ---
  const enclosureLeftXMm = Math.max(0, Math.round(swing.usableCenterXMm - optics.enclosureOuterWidthMm / 2));
  const screenLeftXMm = Math.max(0, Math.round(swing.usableCenterXMm - optics.screenViewableWidthMm / 2));
  const screenRightXMm = screenLeftXMm + optics.screenViewableWidthMm;

  const safeRoomWidthMm = room.widthMm;
  const sideClearanceZones: BlueprintRect[] = [];
  const usableLeftXMm = Math.min(safeRoomWidthMm, Math.max(0, room.obstacles.sideClearanceLeftMm));
  if (usableLeftXMm > 0) {
    sideClearanceZones.push({
      xMm: 0,
      yMm: 0,
      widthMm: usableLeftXMm,
      heightMm: room.depthMm,
    });
  }
  const clampedRightClearanceMm = Math.min(
    safeRoomWidthMm - usableLeftXMm,
    Math.max(0, room.obstacles.sideClearanceRightMm),
  );
  const usableRightXMm = safeRoomWidthMm - clampedRightClearanceMm;
  if (clampedRightClearanceMm > 0) {
    sideClearanceZones.push({
      xMm: usableRightXMm,
      yMm: 0,
      widthMm: clampedRightClearanceMm,
      heightMm: room.depthMm,
    });
  }

  // Center the hitting mat around the golfer's stance + ball footprint
  const stanceShiftXMm =
    room.handedness === "right"
      ? RIGHT_HANDED_MAT_STANCE_SHIFT_MM
      : room.handedness === "left"
        ? LEFT_HANDED_MAT_STANCE_SHIFT_MM
        : 0;
  const rawMatLeftXMm = Math.round(swing.hittingPointXMm + stanceShiftXMm - matWidthMm / 2);
  const matLeftXMm = Math.max(0, Math.min(Math.max(0, safeRoomWidthMm - matWidthMm), rawMatLeftXMm));
  const matTopYMm = Math.max(optics.screenPlaneYMm, Math.round(optics.ballYMm - matLengthMm / 2));

  const hittingBallPoints: readonly BlueprintHittingPoint[] =
    room.handedness === "both" && swing.requiresDualHittingPositions
      ? [
          { xMm: swing.leftHandedPointXMm, yMm: optics.ballYMm, handedness: "left" },
          { xMm: swing.rightHandedPointXMm, yMm: optics.ballYMm, handedness: "right" },
        ]
      : [{ xMm: swing.hittingPointXMm, yMm: optics.ballYMm, handedness: room.handedness }];

  let hittingOffsetArrow: BlueprintOffsetIndicator | null = null;
  if (swing.recommendedOffsetMm > 0) {
    const isBidirectional = swing.offsetDirection === "none";
    const fromXMm = isBidirectional ? swing.leftHandedPointXMm : swing.usableCenterXMm;
    const targetXMm = isBidirectional ? swing.rightHandedPointXMm : swing.hittingPointXMm;
    const dirLabel =
      swing.offsetDirection === "right" ? "Right" : swing.offsetDirection === "left" ? "Left" : "Split RH/LH";
    hittingOffsetArrow = {
      fromXMm,
      toXMm: targetXMm,
      yMm: optics.ballYMm,
      offsetMm: swing.recommendedOffsetMm,
      direction: swing.offsetDirection,
      isBidirectional,
      label: `Offset ${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} ${dirLabel}`,
    };
  }

  // Swing envelope ellipse centered on golfer torso/arc center; clamp both-handed ellipse inside usable walls when playable
  const swingCenterOffsetFromBallMm =
    room.handedness === "right"
      ? -Math.round((BACK_SWING_COMFORT_CLEARANCE_MM - FRONT_SIDE_MIN_CLEARANCE_MM) / 2)
      : room.handedness === "left"
        ? Math.round((BACK_SWING_COMFORT_CLEARANCE_MM - FRONT_SIDE_MIN_CLEARANCE_MM) / 2)
        : 0;
  let swingRadiusXMm: number;
  if (room.handedness === "both") {
    const rawBothRadiusXMm = Math.max(
      BACK_SWING_COMFORT_CLEARANCE_MM - swing.recommendedOffsetMm,
      FRONT_SIDE_MIN_CLEARANCE_MM + swing.recommendedOffsetMm,
    );
    const maxBayRadiusXMm = Math.min(swing.usableCenterXMm - usableLeftXMm, usableRightXMm - swing.usableCenterXMm);
    swingRadiusXMm = swing.lateralStatus !== "danger" ? Math.min(maxBayRadiusXMm, rawBothRadiusXMm) : rawBothRadiusXMm;
  } else {
    swingRadiusXMm = Math.round((BACK_SWING_COMFORT_CLEARANCE_MM + FRONT_SIDE_MIN_CLEARANCE_MM) / 2);
  }
  const swingRadiusYMm = SWING_ENVELOPE_RADIUS_Y_MM;

  const projMountStartYMm = optics.screenPlaneYMm + optics.throwMinMm;
  const projMountEndYMm = Math.min(
    room.depthMm,
    optics.screenPlaneYMm + Math.max(optics.throwMinMm + PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM, optics.throwMaxMm),
  );
  const projMountWidthMm = PROJECTOR_MOUNT_ZONE_WIDTH_MM;
  const projLensYMm = Math.min(room.depthMm, optics.screenPlaneYMm + optics.recommendedMountThrowMm);
  const lensShiftDir = room.handedness === "left" ? -1 : 1;
  const shiftedLensXMm = swing.usableCenterXMm + lensShiftDir * PROJECTOR_LENS_SHIFT_OFFSET_MM;
  const projLensXMm =
    optics.requiresHorizontalLensShift && optics.supportsHorizontalLensShift
      ? Math.max(
          PROJECTOR_SIDE_WALL_MARGIN_MM,
          Math.min(
            Math.max(PROJECTOR_SIDE_WALL_MARGIN_MM, safeRoomWidthMm - PROJECTOR_SIDE_WALL_MARGIN_MM),
            shiftedLensXMm,
          ),
        )
      : swing.usableCenterXMm;

  const topObstacles: BlueprintObstacleShape[] = [];
  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener") {
      const motorWidthMm = OPENER_MOTOR_WIDTH_MM;
      const motorDepthMm = Math.min(
        OPENER_MOTOR_MAX_SPAN_MM,
        Math.max(OPENER_MOTOR_MIN_SPAN_MM, Math.round(room.depthMm * OPENER_MOTOR_DEPTH_RATIO)),
      );
      topObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Overhead Opener",
        rect: {
          xMm: Math.round(room.widthMm / 2 - motorWidthMm / 2),
          yMm: Math.max(
            optics.screenPlaneYMm + OPENER_MIN_SCREEN_OFFSET_MM,
            Math.round(optics.ballYMm - motorDepthMm / 2),
          ),
          widthMm: motorWidthMm,
          heightMm: motorDepthMm,
        },
      });
    } else if (conflict.kind === "low_beam_or_duct") {
      topObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Low Beam / Duct",
        rect: {
          xMm: 0,
          yMm: Math.max(
            optics.screenPlaneYMm + LOW_BEAM_MIN_SCREEN_OFFSET_MM,
            Math.round(optics.ballYMm - LOW_BEAM_BALL_LEAD_MM),
          ),
          widthMm: room.widthMm,
          heightMm: LOW_BEAM_RENDER_DEPTH_MM,
        },
      });
    }
  }

  const launchMonitorZone = resolveLaunchMonitorZoneTop(room, swing, optics, launchMonitor);

  const topAnnotations: BlueprintAnnotation[] = [
    {
      id: "rear-buffer",
      xMm: swing.usableCenterXMm,
      yMm: Math.round(optics.rearWallBufferMm / 2),
      text: `${formatSmallLengthByUnit(optics.rearWallBufferMm, 0, unitSystem)} Rear Buffer`,
      status: "safe",
    },
    {
      id: "ball-to-screen",
      xMm: swing.hittingPointXMm,
      yMm: Math.round((optics.screenPlaneYMm + optics.ballYMm) / 2),
      text: `${formatDimensionByUnit(optics.ballToScreenMm, unitSystem)} to Screen`,
      status: optics.depthStatus,
    },
  ];
  if (hittingOffsetArrow !== null) {
    topAnnotations.push({
      id: "hitting-offset",
      xMm: Math.round((hittingOffsetArrow.fromXMm + hittingOffsetArrow.toXMm) / 2),
      yMm: hittingOffsetArrow.yMm,
      text: hittingOffsetArrow.label,
      status: swing.lateralStatus,
    });
  }
  topAnnotations.push({
    id: "launch-monitor",
    xMm: Math.round(launchMonitorZone.rect.xMm + launchMonitorZone.rect.widthMm / 2),
    yMm: Math.round(launchMonitorZone.rect.yMm + launchMonitorZone.rect.heightMm / 2),
    text: launchMonitorZone.label,
    status: launchMonitorZone.status,
  });
  for (const obs of topObstacles) {
    topAnnotations.push({
      id: `obs-${obs.kind}`,
      xMm: Math.round(obs.rect.xMm + obs.rect.widthMm / 2),
      yMm: Math.round(obs.rect.yMm + obs.rect.heightMm / 2),
      text: obs.label,
      status: obs.severity,
    });
  }

  // --- SIDE VIEW (xMm = depth from front wall 0..depthMm, yMm = 0 at ceiling .. ceilingMm at floor) ---
  const floorYMm = room.ceilingMm;
  const matTopSideYMm = Math.max(0, floorYMm - room.matThicknessMm);
  const golferHeadTopYMm = Math.max(0, matTopSideYMm - room.golferHeightMm);
  const golferShoulderSideYMm = Math.max(0, floorYMm - optics.golferShoulderHeightMm);
  const driverPeakYMm = matTopSideYMm - swing.driverMinCeilingMm;
  const ceilingOvershootMm = Math.max(0, -driverPeakYMm);

  // Proportional biomechanical side-view swing arc geometry (safe in ultra-shallow/low rooms)
  const golferSpanHmm = Math.max(MIN_GOLFER_RENDER_HEIGHT_MM, matTopSideYMm - golferHeadTopYMm);
  const minStanceWallPadMm = Math.round(room.depthMm * 0.05);
  const stanceCenterXMm = Math.min(
    Math.max(optics.screenPlaneYMm + minStanceWallPadMm, room.depthMm - minStanceWallPadMm),
    optics.ballYMm + Math.round(golferSpanHmm * 0.115),
  );
  const forwardReachMm = Math.min(SWING_ARC_MAX_FWD_REACH_MM, Math.round(room.depthMm * SWING_ARC_FWD_RATIO));
  const rearReachMm = Math.min(SWING_ARC_MAX_REAR_REACH_MM, Math.round(room.depthMm * SWING_ARC_REAR_RATIO));
  const wallPadMm = Math.min(SWING_ARC_MIN_WALL_PAD_MM, Math.round(room.depthMm * 0.04));
  const arcStartXMm = Math.min(
    Math.max(0, room.depthMm - wallPadMm),
    Math.max(optics.screenPlaneYMm + wallPadMm, optics.ballYMm - forwardReachMm),
  );
  const arcEndXMm = Math.max(
    arcStartXMm,
    Math.min(Math.max(arcStartXMm, room.depthMm - wallPadMm), stanceCenterXMm + rearReachMm),
  );
  const arcSpanMm = Math.max(0, arcEndXMm - arcStartXMm);
  const apexMarginMm = Math.round(arcSpanMm * SWING_ARC_APEX_MARGIN_RATIO);
  const rawApexXMm = stanceCenterXMm + Math.round(golferSpanHmm * 0.075);
  const apexXMm = Math.min(Math.max(arcStartXMm + apexMarginMm, rawApexXMm), arcEndXMm - apexMarginMm);
  const frontArcYMm = Math.max(
    0,
    Math.min(Math.round(floorYMm * 0.92), golferShoulderSideYMm + Math.round(golferSpanHmm * 0.1)),
  );
  const rearArcYMm = Math.max(
    0,
    Math.min(Math.round(floorYMm * 0.94), golferShoulderSideYMm + Math.round(golferSpanHmm * 0.2)),
  );
  const swingArcStartPoint: BlueprintPoint = { xMm: Math.round(arcStartXMm), yMm: Math.round(frontArcYMm) };
  const swingArcApexPoint: BlueprintPoint = { xMm: Math.round(apexXMm), yMm: driverPeakYMm };
  const swingArcEndPoint: BlueprintPoint = { xMm: Math.round(arcEndXMm), yMm: Math.round(rearArcYMm) };
  const swingArcControlPoints: readonly [BlueprintPoint, BlueprintPoint, BlueprintPoint, BlueprintPoint] = [
    {
      xMm: Math.round(arcStartXMm),
      yMm: Math.round(driverPeakYMm + (frontArcYMm - driverPeakYMm) * SWING_ARC_FRONT_HANDLE_Y_RATIO),
    },
    {
      xMm: Math.round(apexXMm - (apexXMm - arcStartXMm) * SWING_ARC_LEFT_HANDLE_X_RATIO),
      yMm: driverPeakYMm,
    },
    {
      xMm: Math.round(apexXMm + (arcEndXMm - apexXMm) * SWING_ARC_RIGHT_HANDLE_X_RATIO),
      yMm: driverPeakYMm,
    },
    {
      xMm: Math.round(arcEndXMm),
      yMm: Math.round(driverPeakYMm + (rearArcYMm - driverPeakYMm) * SWING_ARC_REAR_HANDLE_Y_RATIO),
    },
  ];

  const screenTopSideYMm = Math.max(0, floorYMm - optics.screenViewableHeightMm);
  const projLensSideYMm = Math.max(0, floorYMm - optics.projectorLensHeightMm);
  const projLensSideXMm = projLensYMm;

  let shadowZone: BlueprintPolygon | null = null;
  const rayDxFromGolferToLensMm = optics.recommendedMountThrowMm - optics.ballToScreenMm;
  if (
    optics.mountedBehindGolfer &&
    projLensSideXMm > optics.ballYMm &&
    optics.ballYMm > optics.screenPlaneYMm &&
    rayDxFromGolferToLensMm > 0 &&
    optics.bottomRayHeightAtGolferMm < optics.golferShoulderHeightMm &&
    optics.shadowStatus !== "safe"
  ) {
    // Project shadow from golfer's shoulder height down onto the lower screen using optics' exact ray baseline
    const dyFromLensToShoulder = optics.projectorLensHeightMm - optics.golferShoulderHeightMm;
    const shadowCutHeightOnScreenMm =
      dyFromLensToShoulder <= 0
        ? optics.screenViewableHeightMm
        : Math.max(
            0,
            Math.min(
              optics.screenViewableHeightMm,
              Math.round(
                optics.projectorLensHeightMm -
                  (optics.recommendedMountThrowMm / rayDxFromGolferToLensMm) * dyFromLensToShoulder,
              ),
            ),
          );
    const shadowTopOnScreenYMm = Math.max(screenTopSideYMm, floorYMm - shadowCutHeightOnScreenMm);
    shadowZone = {
      points: [
        { xMm: optics.ballYMm, yMm: golferShoulderSideYMm },
        { xMm: optics.ballYMm, yMm: matTopSideYMm },
        { xMm: optics.screenPlaneYMm, yMm: floorYMm },
        { xMm: optics.screenPlaneYMm, yMm: shadowTopOnScreenYMm },
      ],
    };
  }

  const sideObstacles: BlueprintObstacleShape[] = [];
  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener") {
      const dropMm = Math.max(LOW_BEAM_MIN_DROP_MM, room.obstacles.openerDropMm ?? DEFAULT_OVERHEAD_OPENER_DROP_MM);
      const motorSpanMm = Math.min(
        OPENER_MOTOR_MAX_SPAN_MM,
        Math.max(OPENER_MOTOR_MIN_SPAN_MM, Math.round(room.depthMm * OPENER_MOTOR_DEPTH_RATIO)),
      );
      sideObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Overhead Opener",
        rect: {
          xMm: Math.max(
            optics.screenPlaneYMm + OPENER_MIN_SCREEN_OFFSET_MM,
            Math.round(optics.ballYMm - motorSpanMm / 2),
          ),
          yMm: 0,
          widthMm: motorSpanMm,
          heightMm: dropMm,
        },
      });
    } else if (conflict.kind === "low_beam_or_duct" && room.obstacles.lowBeamHeightMm !== null) {
      const beamDropMm = Math.max(LOW_BEAM_MIN_DROP_MM, Math.round(room.ceilingMm - room.obstacles.lowBeamHeightMm));
      sideObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Low Beam / Duct",
        rect: {
          xMm: Math.max(
            optics.screenPlaneYMm + LOW_BEAM_MIN_SCREEN_OFFSET_MM,
            Math.round(optics.ballYMm - LOW_BEAM_BALL_LEAD_MM),
          ),
          yMm: 0,
          widthMm: LOW_BEAM_RENDER_DEPTH_MM,
          heightMm: beamDropMm,
        },
      });
    }
  }

  const sideAnnotations: BlueprintAnnotation[] = [
    {
      id: "effective-ceiling",
      xMm: Math.round(apexXMm),
      yMm: driverPeakYMm,
      text: `Net Ceiling ${formatDimensionByUnit(swing.effectiveCeilingMm, unitSystem)} (${formatSignedMarginByUnit(swing.driverMarginMm, 1, unitSystem)})`,
      status: swing.ceilingStatus,
    },
    {
      id: "throw-zone",
      xMm: Math.round((optics.screenPlaneYMm + projLensSideXMm) / 2),
      yMm: Math.round((screenTopSideYMm + floorYMm) * 0.42),
      text: `Throw ${formatDimensionByUnit(optics.throwMinMm, unitSystem)}–${formatDimensionByUnit(optics.throwMaxMm, unitSystem)}`,
      status: optics.throwFitsRoomDepth ? "safe" : "danger",
    },
  ];
  if (optics.wedgeHitsProjector) {
    sideAnnotations.push({
      id: "wedge-projector-risk",
      xMm: Math.round((optics.ballYMm + projLensSideXMm) / 2),
      yMm: Math.round(room.ceilingMm * 0.34),
      text: `${String(WEDGE_LAUNCH_ANGLE_DEG)}° Wedge Projector Risk`,
      status: "warn",
    });
  }
  if (shadowZone !== null) {
    sideAnnotations.push({
      id: "shadow-hazard",
      xMm: Math.round((optics.screenPlaneYMm + optics.ballYMm) / 2),
      yMm: Math.max(screenTopSideYMm, floorYMm - ANNOTATION_SHADOW_FLOOR_OFFSET_MM),
      text: optics.shadowStatus === "danger" ? "Shadow Hazard" : "Use Horizontal Lens Shift",
      status: optics.shadowStatus,
    });
  }
  for (const obs of sideObstacles) {
    sideAnnotations.push({
      id: `obs-${obs.kind}`,
      xMm: Math.round(obs.rect.xMm + obs.rect.widthMm / 2),
      yMm: Math.round(obs.rect.yMm + obs.rect.heightMm / 2),
      text: obs.label,
      status: obs.severity,
    });
  }

  const bounceBackDepthMm = Math.min(MIN_BALL_TO_SCREEN_MM, Math.max(0, room.depthMm - optics.screenPlaneYMm));

  // 55-degree high-lofted lob wedge launch ray from ball on hitting mat toward impact screen / canopy / ceiling
  const wedgeTan = Math.tan((WEDGE_LAUNCH_ANGLE_DEG * Math.PI) / 180);
  const wedgeBallZMm = Math.min(room.ceilingMm, room.matThicknessMm + GOLF_BALL_RADIUS_MM);
  const wedgeStartY = Math.max(0, floorYMm - wedgeBallZMm);
  const canopyFrontXMm = optics.screenPlaneYMm + optics.enclosureOuterDepthMm;
  const canopyTopZMm = Math.min(room.ceilingMm, optics.enclosureOuterHeightMm);

  let wedgeEndX = optics.screenPlaneYMm;
  let wedgeEndZ = wedgeBallZMm + Math.max(0, optics.ballYMm - optics.screenPlaneYMm) * wedgeTan;

  if (optics.ballYMm > optics.screenPlaneYMm && room.ceilingMm > wedgeBallZMm) {
    const xAtBareCeiling = optics.ballYMm - (room.ceilingMm - wedgeBallZMm) / wedgeTan;
    const xAtCanopyCeiling = optics.ballYMm - Math.max(0, canopyTopZMm - wedgeBallZMm) / wedgeTan;

    if (optics.ballYMm > canopyFrontXMm && xAtBareCeiling >= canopyFrontXMm) {
      wedgeEndX = Math.max(optics.screenPlaneYMm, Math.round(xAtBareCeiling));
      wedgeEndZ = room.ceilingMm;
    } else if (xAtCanopyCeiling >= optics.screenPlaneYMm && xAtCanopyCeiling <= canopyFrontXMm) {
      wedgeEndX = Math.max(optics.screenPlaneYMm, Math.round(xAtCanopyCeiling));
      wedgeEndZ = canopyTopZMm;
    } else {
      wedgeEndX = optics.screenPlaneYMm;
      wedgeEndZ = Math.min(room.ceilingMm, wedgeEndZ);
    }
  }
  const wedgeEndY = Math.max(0, Math.min(floorYMm, floorYMm - Math.round(wedgeEndZ)));

  const projectorMountStatus: SafetyStatus = optics.throwFitsRoomDepth ? optics.shadowStatus : "danger";

  return {
    topView: {
      viewBox: { xMm: 0, yMm: 0, widthMm: room.widthMm, heightMm: room.depthMm },
      roomBoundary: { xMm: 0, yMm: 0, widthMm: room.widthMm, heightMm: room.depthMm },
      rearBufferZone: { xMm: 0, yMm: 0, widthMm: room.widthMm, heightMm: optics.rearWallBufferMm },
      sideClearanceZones,
      enclosureOuterRect: {
        xMm: enclosureLeftXMm,
        yMm: optics.screenPlaneYMm,
        widthMm: optics.enclosureOuterWidthMm,
        heightMm: optics.enclosureOuterDepthMm,
      },
      screenLine: {
        x1Mm: screenLeftXMm,
        y1Mm: optics.screenPlaneYMm,
        x2Mm: screenRightXMm,
        y2Mm: optics.screenPlaneYMm,
      },
      bounceBackZone: {
        xMm: screenLeftXMm,
        yMm: optics.screenPlaneYMm,
        widthMm: optics.screenViewableWidthMm,
        heightMm: bounceBackDepthMm,
      },
      hittingMatRect: {
        xMm: matLeftXMm,
        yMm: matTopYMm,
        widthMm: matWidthMm,
        heightMm: matLengthMm,
      },
      screenCenterPoint: { xMm: swing.usableCenterXMm, yMm: optics.ballYMm },
      hittingBallPoint: { xMm: swing.hittingPointXMm, yMm: optics.ballYMm },
      hittingBallPoints,
      hittingOffsetArrow,
      swingEnvelope: {
        centerXMm: swing.hittingPointXMm + swingCenterOffsetFromBallMm,
        centerYMm: optics.ballYMm,
        radiusXMm: swingRadiusXMm,
        radiusYMm: swingRadiusYMm,
        status: swing.lateralStatus,
      },
      launchMonitorZone,
      projectorMountZone: {
        label: "Projector Mount Zone",
        rect: {
          xMm: Math.round(projLensXMm - projMountWidthMm / 2),
          yMm: Math.min(Math.max(0, room.depthMm - PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM), projMountStartYMm),
          widthMm: projMountWidthMm,
          heightMm: Math.max(PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM, projMountEndYMm - projMountStartYMm),
        },
        status: projectorMountStatus,
      },
      projectorCone: {
        points: [
          { xMm: projLensXMm, yMm: projLensYMm },
          { xMm: screenLeftXMm, yMm: optics.screenPlaneYMm },
          { xMm: screenRightXMm, yMm: optics.screenPlaneYMm },
        ],
      },
      obstacleShapes: topObstacles,
      annotations: topAnnotations,
    },
    sideView: {
      viewBox: { xMm: 0, yMm: 0, widthMm: room.depthMm, heightMm: room.ceilingMm },
      roomBoundary: { xMm: 0, yMm: 0, widthMm: room.depthMm, heightMm: room.ceilingMm },
      rearBufferZone: { xMm: 0, yMm: 0, widthMm: optics.rearWallBufferMm, heightMm: room.ceilingMm },
      enclosureOuterRect: {
        xMm: optics.screenPlaneYMm,
        yMm: Math.max(0, floorYMm - optics.enclosureOuterHeightMm),
        widthMm: optics.enclosureOuterDepthMm,
        heightMm: optics.enclosureOuterHeightMm,
      },
      screenLine: {
        x1Mm: optics.screenPlaneYMm,
        y1Mm: screenTopSideYMm,
        x2Mm: optics.screenPlaneYMm,
        y2Mm: floorYMm,
      },
      hittingMatRect: {
        xMm: Math.max(optics.screenPlaneYMm, Math.round(optics.ballYMm - matLengthMm / 2)),
        yMm: matTopSideYMm,
        widthMm: matLengthMm,
        heightMm: Math.max(MIN_MAT_RENDER_THICKNESS_MM, room.matThicknessMm),
      },
      golferSilhouette: {
        xMm: optics.ballYMm,
        footYMm: matTopSideYMm,
        shoulderYMm: golferShoulderSideYMm,
        headTopYMm: golferHeadTopYMm,
        heightMm: room.golferHeightMm,
      },
      swingArc: {
        centerXMm: optics.ballYMm,
        peakYMm: driverPeakYMm,
        ceilingOvershootMm,
        requiredCeilingFromFloorMm: room.matThicknessMm + swing.driverMinCeilingMm,
        radiusMm: Math.round(swing.driverMinCeilingMm * SWING_ARC_RADIUS_SCALE),
        status: swing.ceilingStatus,
        startPoint: swingArcStartPoint,
        apexPoint: swingArcApexPoint,
        endPoint: swingArcEndPoint,
        controlPoints: swingArcControlPoints,
      },
      wedgeTrajectory: {
        startPoint: { xMm: optics.ballYMm, yMm: wedgeStartY },
        endPoint: { xMm: wedgeEndX, yMm: wedgeEndY },
        launchAngleDeg: WEDGE_LAUNCH_ANGLE_DEG,
        hitsBareCeiling: optics.wedgeHitsBareCeiling,
        hitsProjector: optics.wedgeHitsProjector,
      },
      projectorMountZone: {
        label: "Projector Mount Zone",
        rect: {
          xMm: Math.min(Math.max(0, room.depthMm - PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM), projMountStartYMm),
          yMm: 0,
          widthMm: Math.max(PROJECTOR_MOUNT_ZONE_MIN_DEPTH_MM, projMountEndYMm - projMountStartYMm),
          heightMm: PROJECTOR_CEILING_MOUNT_DROP_MM,
        },
        status: projectorMountStatus,
      },
      projectorLensPoint: { xMm: projLensSideXMm, yMm: projLensSideYMm },
      projectorCone: {
        points: [
          { xMm: projLensSideXMm, yMm: projLensSideYMm },
          { xMm: optics.screenPlaneYMm, yMm: screenTopSideYMm },
          { xMm: optics.screenPlaneYMm, yMm: floorYMm },
        ],
      },
      shadowZone,
      obstacleShapes: sideObstacles,
      annotations: sideAnnotations,
    },
  };
}
