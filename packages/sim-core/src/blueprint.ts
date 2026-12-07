import { STANDARD_PARAM_KEYS, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import { DEFAULT_OVERHEAD_OPENER_DROP_MM, detectObstacleConflicts } from "./obstacles";
import { calculateOpticsLayout, MIN_BALL_TO_SCREEN_MM, WEDGE_LAUNCH_ANGLE_DEG } from "./optics";
import {
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  getNumberParam,
  getStringParam,
  worstSafetyStatus,
} from "./param-helpers";
import {
  BACK_SWING_COMFORT_CLEARANCE_MM,
  calculateSwingClearance,
  FRONT_SIDE_MIN_CLEARANCE_MM,
  MIN_OFFSET_VIABLE_WIDTH_MM,
} from "./swing";
import type {
  BlueprintAnnotation,
  BlueprintDeviceZone,
  BlueprintGeometry,
  BlueprintObstacleShape,
  BlueprintOffsetIndicator,
  BlueprintPolygon,
  BlueprintRect,
  BlueprintSummaryPill,
  ObstacleConflict,
  OpticsLayoutResult,
  RoomEvaluationOptions,
  RoomEvaluationResult,
  RoomSpec,
  SafetyStatus,
  SwingClearanceResult,
} from "./types";

const DEFAULT_MAT_WIDTH_MM = 1524;
const DEFAULT_MAT_LENGTH_MM = 1219;

function resolveLaunchMonitorZoneTop(
  room: RoomSpec,
  swing: SwingClearanceResult,
  optics: OpticsLayoutResult,
  launchMonitor: CatalogProduct | null,
): BlueprintDeviceZone {
  const placement = (
    getStringParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.placement) ?? "side_floor"
  ).toLowerCase();
  const unitToBallMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

  if (placement.includes("rear") || placement.includes("behind")) {
    const rearOffsetMm = unitToBallMm ?? 2134;
    const zoneWidthMm = 360;
    const zoneDepthMm = 320;
    const targetYMm = optics.ballYMm + rearOffsetMm;
    const fitsRear = targetYMm + Math.round(zoneDepthMm / 2) <= room.depthMm;
    return {
      label: launchMonitor ? launchMonitor.modelName : "Rear Radar Zone",
      rect: {
        xMm: Math.round(swing.hittingPointXMm - zoneWidthMm / 2),
        yMm: Math.min(Math.max(0, room.depthMm - zoneDepthMm), Math.round(targetYMm - zoneDepthMm / 2)),
        widthMm: zoneWidthMm,
        heightMm: zoneDepthMm,
      },
      status: fitsRear ? "safe" : "danger",
    };
  }

  if (placement.includes("overhead") || placement.includes("ceiling")) {
    const zoneWidthMm = 760;
    const zoneDepthMm = 420;
    const aheadOffsetMm = unitToBallMm ?? 914;
    return {
      label: launchMonitor ? launchMonitor.modelName : "Overhead Monitor Zone",
      rect: {
        xMm: Math.round(swing.hittingPointXMm - zoneWidthMm / 2),
        yMm: Math.max(optics.screenPlaneYMm + 200, Math.round(optics.ballYMm - aheadOffsetMm - zoneDepthMm / 2)),
        widthMm: zoneWidthMm,
        heightMm: zoneDepthMm,
      },
      status: "safe",
    };
  }

  // Default: side floor photometric unit placed across the ball on the toe/chest side
  const zoneWidthMm = 260;
  const zoneDepthMm = 380;
  const sideGapMm = unitToBallMm ?? 420;
  const monitorXMm =
    room.handedness === "left"
      ? Math.max(0, Math.round(swing.hittingPointXMm - sideGapMm - zoneWidthMm))
      : Math.min(room.widthMm - zoneWidthMm, Math.round(swing.hittingPointXMm + sideGapMm));

  return {
    label: launchMonitor ? launchMonitor.modelName : "Floor Monitor Zone",
    rect: {
      xMm: monitorXMm,
      yMm: Math.round(optics.ballYMm - zoneDepthMm / 2),
      widthMm: zoneWidthMm,
      heightMm: zoneDepthMm,
    },
    status: "safe",
  };
}

/**
 * Builds pure millimeter-coordinate 2D SVG geometry for both Top View and Side View.
 */
export function buildBlueprintGeometry(
  room: RoomSpec,
  swing: SwingClearanceResult,
  obstacles: readonly ObstacleConflict[],
  optics: OpticsLayoutResult,
  options?: RoomEvaluationOptions,
): BlueprintGeometry {
  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const mat = options?.mat ?? null;
  const launchMonitor = options?.launchMonitor ?? null;

  const matWidthMm = Math.min(
    Math.max(900, swing.usableWidthMm),
    Math.round(getNumberParam(mat, STANDARD_PARAM_KEYS.mat.matWidthMm) ?? DEFAULT_MAT_WIDTH_MM),
  );
  const matLengthMm = Math.round(getNumberParam(mat, STANDARD_PARAM_KEYS.mat.matLengthMm) ?? DEFAULT_MAT_LENGTH_MM);

  // --- TOP VIEW ---
  const enclosureLeftXMm = Math.max(0, Math.round(swing.usableCenterXMm - optics.enclosureOuterWidthMm / 2));
  const screenLeftXMm = Math.max(0, Math.round(swing.usableCenterXMm - optics.screenViewableWidthMm / 2));
  const screenRightXMm = screenLeftXMm + optics.screenViewableWidthMm;

  const safeRoomWidthMm = Math.max(0, Math.round(room.widthMm));
  const sideClearanceZones: BlueprintRect[] = [];
  const clampedLeftClearanceMm = Math.min(safeRoomWidthMm, Math.max(0, Math.round(room.obstacles.sideClearanceLeftMm)));
  if (clampedLeftClearanceMm > 0) {
    sideClearanceZones.push({
      xMm: 0,
      yMm: 0,
      widthMm: clampedLeftClearanceMm,
      heightMm: room.depthMm,
    });
  }
  const clampedRightClearanceMm = Math.min(
    safeRoomWidthMm - clampedLeftClearanceMm,
    Math.max(0, Math.round(room.obstacles.sideClearanceRightMm)),
  );
  if (clampedRightClearanceMm > 0) {
    sideClearanceZones.push({
      xMm: safeRoomWidthMm - clampedRightClearanceMm,
      yMm: 0,
      widthMm: clampedRightClearanceMm,
      heightMm: room.depthMm,
    });
  }

  // Center the hitting mat around the golfer's stance + ball footprint
  const stanceShiftXMm = room.handedness === "right" ? -300 : room.handedness === "left" ? 300 : 0;
  const rawMatLeftXMm = Math.round(swing.hittingPointXMm + stanceShiftXMm - matWidthMm / 2);
  const matLeftXMm = Math.max(0, Math.min(room.widthMm - matWidthMm, rawMatLeftXMm));
  const matTopYMm = Math.max(optics.screenPlaneYMm, Math.round(optics.ballYMm - matLengthMm / 2));

  let hittingOffsetArrow: BlueprintOffsetIndicator | null = null;
  if (swing.recommendedOffsetMm > 0) {
    const fromXMm =
      swing.offsetDirection === "none"
        ? Math.max(0, swing.usableCenterXMm - swing.recommendedOffsetMm)
        : swing.usableCenterXMm;
    const targetXMm =
      swing.offsetDirection === "left"
        ? Math.max(0, swing.usableCenterXMm - swing.recommendedOffsetMm)
        : Math.min(safeRoomWidthMm, swing.usableCenterXMm + swing.recommendedOffsetMm);
    const dirLabel =
      swing.offsetDirection === "right" ? "Right" : swing.offsetDirection === "left" ? "Left" : "Split RH/LH";
    hittingOffsetArrow = {
      fromXMm,
      toXMm: targetXMm,
      yMm: optics.ballYMm,
      offsetMm: swing.recommendedOffsetMm,
      direction: swing.offsetDirection,
      label: `Offset ${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} ${dirLabel}`,
    };
  }

  // Swing envelope ellipse centered on golfer torso/arc center
  const swingCenterOffsetFromBallMm =
    room.handedness === "right"
      ? -Math.round((BACK_SWING_COMFORT_CLEARANCE_MM - FRONT_SIDE_MIN_CLEARANCE_MM) / 2)
      : room.handedness === "left"
        ? Math.round((BACK_SWING_COMFORT_CLEARANCE_MM - FRONT_SIDE_MIN_CLEARANCE_MM) / 2)
        : 0;
  const swingRadiusXMm =
    room.handedness === "both"
      ? Math.max(
          BACK_SWING_COMFORT_CLEARANCE_MM - swing.recommendedOffsetMm,
          FRONT_SIDE_MIN_CLEARANCE_MM + swing.recommendedOffsetMm,
        )
      : Math.round((BACK_SWING_COMFORT_CLEARANCE_MM + FRONT_SIDE_MIN_CLEARANCE_MM) / 2);
  const swingRadiusYMm = 1524;

  const projMountStartYMm = optics.screenPlaneYMm + optics.throwMinMm;
  const projMountEndYMm = Math.min(
    room.depthMm,
    optics.screenPlaneYMm + Math.max(optics.throwMinMm + 160, optics.throwMaxMm),
  );
  const projMountWidthMm = 460;
  const projLensYMm = Math.min(room.depthMm, optics.screenPlaneYMm + optics.recommendedMountThrowMm);
  const projLensXMm =
    optics.requiresHorizontalLensShift && optics.supportsHorizontalLensShift
      ? Math.min(room.widthMm - 300, swing.usableCenterXMm + 750)
      : swing.usableCenterXMm;

  const topObstacles: BlueprintObstacleShape[] = [];
  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener") {
      const motorWidthMm = 520;
      const motorDepthMm = Math.min(1800, Math.max(900, Math.round(room.depthMm * 0.3)));
      topObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Overhead Opener",
        rect: {
          xMm: Math.round(room.widthMm / 2 - motorWidthMm / 2),
          yMm: Math.max(optics.screenPlaneYMm + 900, Math.round(optics.ballYMm - motorDepthMm / 2)),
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
          yMm: Math.max(optics.screenPlaneYMm + 600, Math.round(optics.ballYMm - 200)),
          widthMm: room.widthMm,
          heightMm: 350,
        },
      });
    }
  }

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
      yMm: optics.ballYMm + 240,
      text: hittingOffsetArrow.label,
      status: swing.lateralStatus,
    });
  }

  // --- SIDE VIEW (xMm = depth from front wall 0..depthMm, yMm = 0 at ceiling .. ceilingMm at floor) ---
  const floorYMm = room.ceilingMm;
  const matTopSideYMm = Math.max(0, floorYMm - room.matThicknessMm);
  const golferHeadTopYMm = Math.max(0, matTopSideYMm - room.golferHeightMm);
  const golferShoulderSideYMm = Math.max(0, floorYMm - optics.golferShoulderHeightMm);
  const driverPeakYMm = Math.max(0, matTopSideYMm - swing.driverMinCeilingMm);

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
      const dropMm = Math.max(50, room.obstacles.openerDropMm ?? DEFAULT_OVERHEAD_OPENER_DROP_MM);
      const motorSpanMm = Math.min(1800, Math.max(900, Math.round(room.depthMm * 0.3)));
      sideObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Overhead Opener",
        rect: {
          xMm: Math.max(optics.screenPlaneYMm + 900, Math.round(optics.ballYMm - motorSpanMm / 2)),
          yMm: 0,
          widthMm: motorSpanMm,
          heightMm: dropMm,
        },
      });
    } else if (conflict.kind === "low_beam_or_duct" && room.obstacles.lowBeamHeightMm !== null) {
      const beamDropMm = Math.max(50, Math.round(room.ceilingMm - room.obstacles.lowBeamHeightMm));
      sideObstacles.push({
        kind: conflict.kind,
        severity: conflict.severity,
        label: "Low Beam / Duct",
        rect: {
          xMm: Math.max(optics.screenPlaneYMm + 600, Math.round(optics.ballYMm - 200)),
          yMm: 0,
          widthMm: 350,
          heightMm: beamDropMm,
        },
      });
    }
  }

  const sideAnnotations: BlueprintAnnotation[] = [
    {
      id: "effective-ceiling",
      xMm: optics.ballYMm,
      yMm: Math.max(120, driverPeakYMm),
      text: `Effective Ceiling ${formatDimensionByUnit(swing.effectiveCeilingMm, unitSystem)}`,
      status: swing.ceilingStatus,
    },
    {
      id: "throw-zone",
      xMm: projLensSideXMm,
      yMm: projLensSideYMm + 140,
      text: `Throw ${formatDimensionByUnit(optics.throwMinMm, unitSystem)}-${formatDimensionByUnit(optics.throwMaxMm, unitSystem)}`,
      status: optics.opticsStatus,
    },
  ];
  if (shadowZone !== null) {
    sideAnnotations.push({
      id: "shadow-hazard",
      xMm: Math.round((optics.screenPlaneYMm + optics.ballYMm) / 2),
      yMm: Math.max(screenTopSideYMm, floorYMm - 500),
      text: optics.shadowStatus === "danger" ? "Shadow Hazard" : "Use Horizontal Lens Shift",
      status: optics.shadowStatus,
    });
  }

  const bounceBackDepthMm = Math.min(MIN_BALL_TO_SCREEN_MM, Math.max(0, room.depthMm - optics.screenPlaneYMm));

  // 55-degree high-lofted lob wedge launch ray from ball on hitting mat toward impact screen / canopy / ceiling
  const wedgeTan = Math.tan((WEDGE_LAUNCH_ANGLE_DEG * Math.PI) / 180);
  const wedgeBallZMm = Math.min(room.ceilingMm, Math.max(0, room.matThicknessMm) + 22);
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
      hittingOffsetArrow,
      swingEnvelope: {
        centerXMm: swing.hittingPointXMm + swingCenterOffsetFromBallMm,
        centerYMm: optics.ballYMm,
        radiusXMm: swingRadiusXMm,
        radiusYMm: swingRadiusYMm,
        status: swing.lateralStatus,
      },
      launchMonitorZone: resolveLaunchMonitorZoneTop(room, swing, optics, launchMonitor),
      projectorMountZone: {
        label: "Projector Mount Zone",
        rect: {
          xMm: Math.round(projLensXMm - projMountWidthMm / 2),
          yMm: Math.min(room.depthMm - 160, projMountStartYMm),
          widthMm: projMountWidthMm,
          heightMm: Math.max(160, projMountEndYMm - projMountStartYMm),
        },
        status: optics.throwFitsRoomDepth ? optics.shadowStatus : "danger",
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
        heightMm: Math.max(10, room.matThicknessMm),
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
        requiredCeilingFromFloorMm: room.matThicknessMm + swing.driverMinCeilingMm,
        radiusMm: Math.round(swing.driverMinCeilingMm * 0.55),
        status: swing.ceilingStatus,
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
          xMm: Math.min(room.depthMm - 160, projMountStartYMm),
          yMm: 0,
          widthMm: Math.max(160, projMountEndYMm - projMountStartYMm),
          heightMm: 180,
        },
        status: optics.throwFitsRoomDepth ? optics.shadowStatus : "danger",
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

/**
 * Generates 3~4 concise English summary pills highlighting ceiling margin, hitting offset,
 * projector shadow clearance, and any critical garage obstacle.
 */
export function buildSummaryPills(
  room: RoomSpec,
  swing: SwingClearanceResult,
  obstacles: readonly ObstacleConflict[],
  optics: OpticsLayoutResult,
  unitSystem: UnitSystem = "imperial",
): readonly BlueprintSummaryPill[] {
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

  // 4. Optional top obstacle pill when overhead opener or beam interferes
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

/**
 * Full single-call room evaluation combining swing clearance, obstacle detection,
 * screen/projector optics, dual-view 2D blueprint geometry, and summary pills.
 */
export function evaluateRoom(room: RoomSpec, options?: RoomEvaluationOptions): RoomEvaluationResult {
  const matThicknessOverride = getNumberParam(options?.mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const effectiveRoom: RoomSpec =
    matThicknessOverride !== null
      ? {
          ...room,
          matThicknessMm: Math.round(matThicknessOverride),
        }
      : room;

  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const swing = calculateSwingClearance(effectiveRoom);
  const obstacles = detectObstacleConflicts(effectiveRoom, swing, unitSystem);
  const optics = calculateOpticsLayout(effectiveRoom, swing, {
    enclosure: options?.enclosure ?? null,
    projector: options?.projector ?? null,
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
