import { STANDARD_PARAM_KEYS, type AspectRatioId, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import {
  aspectRatioToNumber,
  formatDimensionByUnit,
  formatSmallLengthByUnit,
  getBooleanParam,
  getNumberParam,
  getStringParam,
  isAspectRatioId,
  normalizeRoomSpec,
  worstSafetyStatus,
} from "./param-helpers";
import { normalizeCustomThrowRatio } from "./room-bounds";
import { calculateSwingClearance } from "./swing";
import type {
  OpticsCalculationOptions,
  OpticsLayoutResult,
  OverheadProjectorCollision,
  RoomSpec,
  SafetyStatus,
  SwingClearanceResult,
} from "./types";

/** Default air buffer behind impact screen to prevent wall impact & high-velocity bounce-back: 12 in (305 mm). */
export const DEFAULT_REAR_WALL_BUFFER_MM = 305;
export const MIN_REAR_WALL_BUFFER_MM = 100;

/** Typical enclosure side/top protective canopy frame depth: 4 ft (1219 mm). */
export const DEFAULT_ENCLOSURE_OUTER_DEPTH_MM = 1219;

/** Assembly gap around outer enclosure poles inside walls and ceiling. */
const SIDE_INSTALL_GAP_MM = 152;
const TOP_INSTALL_GAP_MM = 102;

/** Pipe frame + foam surround difference between outer enclosure dimensions and viewable screen opening. */
const FRAME_HORIZONTAL_BORDER_MM = 152;
const FRAME_VERTICAL_BORDER_MM = 127;

/** Auto-sized fallback enclosure minimums when no enclosure product is selected. */
const MIN_USABLE_BAY_WIDTH_MM = 600;
const MIN_AUTO_ENCLOSURE_WIDTH_MM = 900;
const MIN_AUTO_ENCLOSURE_HEIGHT_MM = 900;
const MIN_AUTO_ENCLOSURE_DEPTH_MM = 610;
const AUTO_ENCLOSURE_DEPTH_RATIO = 0.35;
const MIN_AUTO_SCREEN_DIMENSION_MM = 750;
const MIN_EXPLICIT_SCREEN_DIMENSION_MM = 800;

/** Ball-to-screen distance thresholds (8' compact min, 9'~10' ideal). */
export const MIN_BALL_TO_SCREEN_MM = 2438;
export const IDEAL_MIN_BALL_TO_SCREEN_MM = 2743;
export const IDEAL_MAX_BALL_TO_SCREEN_MM = 3048;

/** Minimum clearance behind the ball to the back wall for golfer's rear driver backswing: 5 ft (1524 mm). */
export const MIN_REAR_BACKSWING_DEPTH_MM = 1524;
const COMFORT_REAR_BACKSWING_DEPTH_MM = 1829;
const COMFORT_BEHIND_BALL_MIN_RESERVE_MM = 1676;
const SHALLOW_ROOM_REAR_MARGIN_RATIO = 0.3;
const SHALLOW_ROOM_BALL_DEPTH_RATIO = 0.6;

/** Launch monitor physical zone dimensions and default unit-to-ball distances (shared with blueprint & fit checks). */
export const REAR_MONITOR_ZONE_WIDTH_MM = 360;
export const REAR_MONITOR_ZONE_DEPTH_MM = 320;
export const REAR_MONITOR_HALF_DEPTH_MM = REAR_MONITOR_ZONE_DEPTH_MM / 2;
export const DEFAULT_REAR_UNIT_TO_BALL_MM = 2134;
export const SIDE_MONITOR_ZONE_WIDTH_MM = 260;
export const SIDE_MONITOR_ZONE_DEPTH_MM = 380;
export const DEFAULT_SIDE_UNIT_TO_BALL_MM = 420;
export const OVERHEAD_MONITOR_ZONE_WIDTH_MM = 760;
export const OVERHEAD_MONITOR_ZONE_DEPTH_MM = 420;
export const OVERHEAD_MIN_SCREEN_GAP_MM = 200;
export const OVERHEAD_MONITOR_CEILING_DROP_MM = 120;
export const REAR_MONITOR_STAND_HEIGHT_MM = 140;
export const DEFAULT_OVERHEAD_UNIT_TO_BALL_MM = 914;
export const REAR_RADAR_INFERRED_SETBACK_MM = 1300;

/** Default short-throw golf simulator projector throw ratio range when no specific projector is chosen. */
export const DEFAULT_THROW_RATIO_MIN = 0.5;
export const DEFAULT_THROW_RATIO_MAX = 0.75;
const MIN_THROW_RATIO = 0.15;

/** Ceiling mount bracket drop to lens centerline (180 mm), front clearance ahead of ball (150 mm), and rear housing clearance (200 mm). */
export const PROJECTOR_CEILING_MOUNT_DROP_MM = 180;
export const PROJECTOR_MOUNT_ZONE_WIDTH_MM = 460;
export const PROJECTOR_MOUNT_CHASSIS_DEPTH_MM = 290;
export const PROJECTOR_LENS_SHIFT_OFFSET_MM = 750;
export const PROJECTOR_SIDE_WALL_MARGIN_MM = 300;
export const OVERHEAD_PROJECTOR_MIN_CLEARANCE_MM = 254;
const PROJECTOR_REAR_WALL_CLEARANCE_MM = 200;
const PROJECTOR_CLEAR_FRONT_GAP_MM = 150;
const MIN_PROJECTOR_LENS_FLOOR_CLEARANCE_MM = 500;
const PROJECTOR_HOUSING_FRONT_OFFSET_MM = 170;
const PROJECTOR_HOUSING_BOTTOM_DROP_MM = 80;
const LATERAL_CEILING_SEPARATION_BUFFER_MM = 100;

/** Shoulder/upper-torso shadow cutoff ratio relative to standing golfer height. */
export const GOLFER_SHOULDER_HEIGHT_RATIO = 0.88;

/** Golf ball height offset above hitting mat surface (radius ~22 mm for 42.67 mm ball). */
export const GOLF_BALL_RADIUS_MM = 22;

/** High-lofted 56°/60° lob wedge upper launch angle (degrees) for ceiling & projector strike checks. */
export const WEDGE_LAUNCH_ANGLE_DEG = 55;
const WEDGE_LAUNCH_TAN = Math.tan((WEDGE_LAUNCH_ANGLE_DEG * Math.PI) / 180);

export function isRearPlacedMonitor(product: CatalogProduct): boolean {
  const placement = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement) ?? "").toLowerCase();
  const tech = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.trackingTech) ?? "").toLowerCase();
  const unitToBallMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

  if (placement.includes("rear") || placement.includes("behind")) {
    return true;
  }
  if (placement.includes("side") || placement.includes("overhead") || placement.includes("ceiling")) {
    return false;
  }
  if (tech.includes("radar") || tech.includes("doppler")) {
    return true;
  }
  return unitToBallMinMm !== null && unitToBallMinMm >= REAR_RADAR_INFERRED_SETBACK_MM;
}

export function isOverheadPlacedMonitor(product: CatalogProduct): boolean {
  const placement = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement) ?? "").toLowerCase();
  return placement.includes("overhead") || placement.includes("ceiling");
}

function resolveProjectorNativeAspect(rawAspect: string | null, fallbackAspect: number): number {
  if (rawAspect === null) {
    return fallbackAspect;
  }
  const normalized = rawAspect.trim().toLowerCase();
  if (isAspectRatioId(normalized)) {
    return aspectRatioToNumber(normalized);
  }
  if (normalized === "16x9" || normalized === "uhd" || normalized === "1080p") {
    return 16 / 9;
  }
  if (normalized === "16x10" || normalized === "wuxga") {
    return 16 / 10;
  }
  if (normalized === "4x3" || normalized === "xga") {
    return 4 / 3;
  }
  return fallbackAspect;
}

/**
 * Calculates enclosure outer footprint vs viewable screen area, recommended hitting depth,
 * projector throw distance interval, and side-view similar-triangles human shadow detection.
 */
export function calculateOpticsLayout(
  rawRoom: RoomSpec,
  precomputedSwing?: SwingClearanceResult,
  options?: OpticsCalculationOptions,
): OpticsLayoutResult {
  const room = normalizeRoomSpec(rawRoom);
  const swing = precomputedSwing ?? calculateSwingClearance(room);
  const enclosure = options?.enclosure ?? null;
  const projector = options?.projector ?? null;
  const launchMonitor = options?.launchMonitor ?? null;
  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const customThrowRatio = projector === null ? normalizeCustomThrowRatio(options?.customThrowRatio) : null;
  const isCustomThrowRatio = customThrowRatio !== null;

  const rawRearBufferMm = Math.max(
    MIN_REAR_WALL_BUFFER_MM,
    Math.round(
      getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm) ?? DEFAULT_REAR_WALL_BUFFER_MM,
    ),
  );
  const rearWallBufferMm = Math.min(room.depthMm, rawRearBufferMm);
  const screenPlaneYMm = rearWallBufferMm;

  const enclosureAspectRaw = getStringParam(enclosure, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
  const aspectRatio: AspectRatioId =
    enclosureAspectRaw !== null && isAspectRatioId(enclosureAspectRaw) ? enclosureAspectRaw : room.targetAspectRatio;
  const numericAspect = aspectRatioToNumber(aspectRatio);

  const usableWidthMm = Math.max(MIN_USABLE_BAY_WIDTH_MM, swing.usableWidthMm);
  let enclosureOuterWidthMm: number;
  let enclosureOuterHeightMm: number;
  let enclosureOuterDepthMm: number;
  let screenViewableWidthMm: number;
  let screenViewableHeightMm: number;

  const explicitOuterW = getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.outerWidthMm);
  const explicitOuterH = getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.outerHeightMm);
  const explicitOuterD = getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.outerDepthMm);
  const explicitViewW = getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.viewableWidthMm);
  const explicitViewH = getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.viewableHeightMm);

  if (
    enclosure !== null &&
    (explicitOuterW !== null || explicitViewW !== null) &&
    (explicitOuterH !== null || explicitViewH !== null)
  ) {
    screenViewableWidthMm = Math.round(
      explicitViewW ??
        Math.max(MIN_EXPLICIT_SCREEN_DIMENSION_MM, (explicitOuterW ?? usableWidthMm) - FRAME_HORIZONTAL_BORDER_MM),
    );
    screenViewableHeightMm = Math.round(
      explicitViewH ??
        Math.max(MIN_EXPLICIT_SCREEN_DIMENSION_MM, (explicitOuterH ?? room.ceilingMm) - FRAME_VERTICAL_BORDER_MM),
    );
    enclosureOuterWidthMm = Math.round(explicitOuterW ?? screenViewableWidthMm + FRAME_HORIZONTAL_BORDER_MM);
    enclosureOuterHeightMm = Math.round(explicitOuterH ?? screenViewableHeightMm + FRAME_VERTICAL_BORDER_MM);
    enclosureOuterDepthMm = Math.round(explicitOuterD ?? DEFAULT_ENCLOSURE_OUTER_DEPTH_MM);
  } else {
    const maxOuterWidthMm = Math.max(MIN_AUTO_ENCLOSURE_WIDTH_MM, usableWidthMm - SIDE_INSTALL_GAP_MM);
    const maxOuterHeightMm = Math.max(MIN_AUTO_ENCLOSURE_HEIGHT_MM, room.ceilingMm - TOP_INSTALL_GAP_MM);
    const maxViewableWidthMm = Math.max(MIN_AUTO_SCREEN_DIMENSION_MM, maxOuterWidthMm - FRAME_HORIZONTAL_BORDER_MM);
    const maxViewableHeightMm = Math.max(MIN_AUTO_SCREEN_DIMENSION_MM, maxOuterHeightMm - FRAME_VERTICAL_BORDER_MM);

    if (maxViewableWidthMm / numericAspect <= maxViewableHeightMm) {
      screenViewableWidthMm = Math.round(maxViewableWidthMm);
      screenViewableHeightMm = Math.round(maxViewableWidthMm / numericAspect);
    } else {
      screenViewableHeightMm = Math.round(maxViewableHeightMm);
      screenViewableWidthMm = Math.round(maxViewableHeightMm * numericAspect);
    }

    enclosureOuterWidthMm = screenViewableWidthMm + FRAME_HORIZONTAL_BORDER_MM;
    enclosureOuterHeightMm = screenViewableHeightMm + FRAME_VERTICAL_BORDER_MM;
    enclosureOuterDepthMm = Math.min(
      DEFAULT_ENCLOSURE_OUTER_DEPTH_MM,
      Math.max(MIN_AUTO_ENCLOSURE_DEPTH_MM, Math.round((room.depthMm - screenPlaneYMm) * AUTO_ENCLOSURE_DEPTH_RATIO)),
    );
  }

  const availableDepthFromScreenMm = Math.max(0, room.depthMm - screenPlaneYMm);
  const enclosureFitsRoom =
    enclosureOuterWidthMm <= usableWidthMm &&
    enclosureOuterHeightMm <= room.ceilingMm &&
    enclosureOuterDepthMm <= Math.max(0, availableDepthFromScreenMm - MIN_REAR_BACKSWING_DEPTH_MM);

  const wallArea = Math.max(1, usableWidthMm * room.ceilingMm);
  const wallFillRatio = Math.min(
    1,
    Math.round(((screenViewableWidthMm * screenViewableHeightMm) / wallArea) * 1000) / 1000,
  );

  const projectorNativeAspectRaw = getStringParam(projector, STANDARD_PARAM_KEYS.projector.nativeAspectRatio);
  const projectorNativeAspect = resolveProjectorNativeAspect(projectorNativeAspectRaw, numericAspect);
  const aspectFillRatio =
    Math.round(
      (Math.min(numericAspect, projectorNativeAspect) / Math.max(numericAspect, projectorNativeAspect)) * 1000,
    ) / 1000;

  // Determine ball-to-screen flight distance and remaining depth behind ball (respecting launch monitor limits)
  const lmBallToScreenMinMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm);
  const lmUnitToBallMinMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);
  const lmMinRoomDepthMm = getNumberParam(launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
  const isRearLm = launchMonitor !== null && isRearPlacedMonitor(launchMonitor);

  const effectiveMinBallToScreenMm = Math.max(
    MIN_BALL_TO_SCREEN_MM,
    lmBallToScreenMinMm !== null ? Math.round(lmBallToScreenMinMm) : MIN_BALL_TO_SCREEN_MM,
  );
  const requiredBehindBallMm = isRearLm
    ? Math.max(
        MIN_REAR_BACKSWING_DEPTH_MM,
        Math.round(lmUnitToBallMinMm ?? DEFAULT_REAR_UNIT_TO_BALL_MM) + REAR_MONITOR_HALF_DEPTH_MM,
      )
    : MIN_REAR_BACKSWING_DEPTH_MM;
  const comfortBehindBallMm = Math.max(COMFORT_REAR_BACKSWING_DEPTH_MM, requiredBehindBallMm);
  const idealMinBallToScreenMm = Math.max(IDEAL_MIN_BALL_TO_SCREEN_MM, effectiveMinBallToScreenMm);
  const idealMaxBallToScreenMm = Math.max(IDEAL_MAX_BALL_TO_SCREEN_MM, effectiveMinBallToScreenMm);

  let ballToScreenMm: number;
  let depthStatus: SafetyStatus;

  if (availableDepthFromScreenMm >= idealMaxBallToScreenMm + comfortBehindBallMm) {
    ballToScreenMm = idealMaxBallToScreenMm;
    depthStatus = "safe";
  } else if (availableDepthFromScreenMm >= idealMinBallToScreenMm + requiredBehindBallMm) {
    const behindReserveMm = Math.max(COMFORT_BEHIND_BALL_MIN_RESERVE_MM, requiredBehindBallMm);
    ballToScreenMm = Math.min(
      idealMaxBallToScreenMm,
      Math.max(idealMinBallToScreenMm, availableDepthFromScreenMm - behindReserveMm),
    );
    depthStatus = "safe";
  } else if (availableDepthFromScreenMm >= effectiveMinBallToScreenMm + requiredBehindBallMm) {
    ballToScreenMm = Math.max(effectiveMinBallToScreenMm, availableDepthFromScreenMm - requiredBehindBallMm);
    depthStatus = "warn";
  } else {
    const minRearWallMarginMm = Math.min(
      DEFAULT_REAR_WALL_BUFFER_MM,
      Math.floor(availableDepthFromScreenMm * SHALLOW_ROOM_REAR_MARGIN_RATIO),
    );
    const maxBallToScreenMm = Math.max(0, availableDepthFromScreenMm - minRearWallMarginMm);
    ballToScreenMm = Math.min(
      maxBallToScreenMm,
      Math.round(availableDepthFromScreenMm * SHALLOW_ROOM_BALL_DEPTH_RATIO),
    );
    depthStatus = "danger";
  }

  ballToScreenMm = Math.max(0, Math.min(ballToScreenMm, availableDepthFromScreenMm));
  const ballYMm = screenPlaneYMm + ballToScreenMm;
  const availableBehindBallMm = Math.max(0, room.depthMm - ballYMm);
  if (
    availableBehindBallMm < requiredBehindBallMm ||
    ballToScreenMm < effectiveMinBallToScreenMm ||
    (lmMinRoomDepthMm !== null && room.depthMm < lmMinRoomDepthMm)
  ) {
    depthStatus = "danger";
  }

  // Projector throw range (catalog projector > manual custom throw ratio > default 0.50–0.75:1)
  const rawThrowMin =
    projector !== null
      ? (getNumberParam(projector, STANDARD_PARAM_KEYS.projector.throwRatioMin) ?? DEFAULT_THROW_RATIO_MIN)
      : (customThrowRatio ?? DEFAULT_THROW_RATIO_MIN);
  const rawThrowMax =
    projector !== null
      ? (getNumberParam(projector, STANDARD_PARAM_KEYS.projector.throwRatioMax) ?? rawThrowMin)
      : (customThrowRatio ?? DEFAULT_THROW_RATIO_MAX);
  const throwRatioMin = Math.max(MIN_THROW_RATIO, Math.min(rawThrowMin, rawThrowMax));
  const throwRatioMax = Math.max(throwRatioMin, rawThrowMax);

  // Throw ratio is defined relative to the projector chip's full native horizontal image width.
  // When filling vertical height on a narrower aspect screen (e.g. 16:9 projector on 4:3 or 1:1 screen),
  // the chip projects an effective full width of screenViewableHeightMm * projectorNativeAspect.
  const effectiveNativeWidthMm = Math.max(
    screenViewableWidthMm,
    Math.round(screenViewableHeightMm * projectorNativeAspect),
  );
  const throwMinMm = Math.round(throwRatioMin * effectiveNativeWidthMm);
  const throwMaxMm = Math.round(throwRatioMax * effectiveNativeWidthMm);
  const maxMountableThrowMm = Math.max(0, availableDepthFromScreenMm - PROJECTOR_REAR_WALL_CLEARANCE_MM);
  const throwFitsRoomDepth = throwMinMm <= maxMountableThrowMm;

  const usableThrowMaxMm = throwFitsRoomDepth ? Math.min(throwMaxMm, maxMountableThrowMm) : throwMinMm;
  let recommendedMountThrowMm: number;

  if (!throwFitsRoomDepth) {
    recommendedMountThrowMm = throwMinMm;
  } else if (throwMinMm <= ballToScreenMm - PROJECTOR_CLEAR_FRONT_GAP_MM) {
    // Prefer mounting in front of the golfer's hitting plane for guaranteed zero shadow
    const frontMax = Math.min(usableThrowMaxMm, ballToScreenMm - PROJECTOR_CLEAR_FRONT_GAP_MM);
    recommendedMountThrowMm = Math.round((throwMinMm + frontMax) / 2);
  } else if (throwMinMm <= ballToScreenMm) {
    recommendedMountThrowMm = throwMinMm;
  } else {
    // Mounted behind golfer: pick closest valid throw distance to maximize overhead ray angle
    recommendedMountThrowMm = throwMinMm;
  }

  // Side-view similar-triangles ray casting from lens (ceilingMm - 180) to bottom edge of screen (z = 0)
  const safeCeilingMm = Math.max(0, Math.round(room.ceilingMm));
  const projectorLensHeightMm = Math.min(
    safeCeilingMm,
    Math.max(
      Math.min(MIN_PROJECTOR_LENS_FLOOR_CLEARANCE_MM, safeCeilingMm),
      safeCeilingMm - PROJECTOR_CEILING_MOUNT_DROP_MM,
    ),
  );
  const golferShoulderHeightMm = Math.round(room.matThicknessMm + room.golferHeightMm * GOLFER_SHOULDER_HEIGHT_RATIO);
  const supportsHorizontalLensShift =
    getBooleanParam(projector, STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift) ?? false;

  const mountedBehindGolfer = recommendedMountThrowMm > ballToScreenMm;
  const bottomRayHeightAtGolferMm = mountedBehindGolfer
    ? Math.round((ballToScreenMm / Math.max(1, recommendedMountThrowMm)) * projectorLensHeightMm)
    : projectorLensHeightMm;

  let shadowStatus: SafetyStatus;
  let requiresHorizontalLensShift = false;

  if (!mountedBehindGolfer || bottomRayHeightAtGolferMm >= golferShoulderHeightMm) {
    shadowStatus = "safe";
  } else if (supportsHorizontalLensShift) {
    shadowStatus = "warn";
    requiresHorizontalLensShift = true;
  } else {
    shadowStatus = "danger";
    requiresHorizontalLensShift = true;
  }

  // 55-degree high-lofted lob wedge trajectory clearance check against bare ceiling and exposed ceiling projector
  const ballSurfaceHeightMm = Math.min(safeCeilingMm, room.matThicknessMm + GOLF_BALL_RADIUS_MM);
  const canopyFrontYMm = screenPlaneYMm + enclosureOuterDepthMm;
  const dxToCeilingMm = Math.max(0, (safeCeilingMm - ballSurfaceHeightMm) / WEDGE_LAUNCH_TAN);
  const yAtBareCeilingMm = ballYMm - dxToCeilingMm;
  const wedgeHitsBareCeiling =
    safeCeilingMm > ballSurfaceHeightMm && ballYMm > canopyFrontYMm && yAtBareCeilingMm >= canopyFrontYMm;

  const projLensYMm = screenPlaneYMm + recommendedMountThrowMm;
  const projFrontEdgeYMm = Math.max(screenPlaneYMm, projLensYMm - PROJECTOR_HOUSING_FRONT_OFFSET_MM);
  const projHousingBottomZMm = Math.max(0, projectorLensHeightMm - PROJECTOR_HOUSING_BOTTOM_DROP_MM);
  const wedgeHeightAtProjFrontMm =
    projFrontEdgeYMm < ballYMm
      ? ballSurfaceHeightMm + (ballYMm - projFrontEdgeYMm) * WEDGE_LAUNCH_TAN
      : ballSurfaceHeightMm;
  const wedgeHitsProjector =
    throwFitsRoomDepth &&
    projFrontEdgeYMm < ballYMm &&
    projLensYMm > canopyFrontYMm &&
    wedgeHeightAtProjFrontMm >= projHousingBottomZMm;

  // Overhead launch monitor vs ceiling projector depth interference check
  let overheadMonitorCollision: OverheadProjectorCollision | null = null;
  if (launchMonitor !== null && isOverheadPlacedMonitor(launchMonitor)) {
    const aheadOffsetMm = Math.round(lmUnitToBallMinMm ?? DEFAULT_OVERHEAD_UNIT_TO_BALL_MM);
    const lmFrontYMm = Math.max(
      screenPlaneYMm + OVERHEAD_MIN_SCREEN_GAP_MM,
      Math.round(ballYMm - aheadOffsetMm - OVERHEAD_MONITOR_ZONE_DEPTH_MM / 2),
    );
    const lmRearYMm = lmFrontYMm + OVERHEAD_MONITOR_ZONE_DEPTH_MM;

    const projStartYMm = screenPlaneYMm + recommendedMountThrowMm;
    const projEndYMm = projStartYMm + PROJECTOR_MOUNT_CHASSIS_DEPTH_MM;

    const lensShiftDir = room.handedness === "left" ? -1 : 1;
    const shiftedLensXMm = swing.usableCenterXMm + lensShiftDir * PROJECTOR_LENS_SHIFT_OFFSET_MM;
    const projCenterXMm =
      requiresHorizontalLensShift && supportsHorizontalLensShift
        ? Math.max(
            PROJECTOR_SIDE_WALL_MARGIN_MM,
            Math.min(
              Math.max(PROJECTOR_SIDE_WALL_MARGIN_MM, room.widthMm - PROJECTOR_SIDE_WALL_MARGIN_MM),
              shiftedLensXMm,
            ),
          )
        : swing.usableCenterXMm;
    const lateralGapMm =
      Math.abs(projCenterXMm - swing.hittingPointXMm) -
      (OVERHEAD_MONITOR_ZONE_WIDTH_MM / 2 + PROJECTOR_MOUNT_ZONE_WIDTH_MM / 2);

    const overlapMm = Math.min(lmRearYMm, projEndYMm) - Math.max(lmFrontYMm, projStartYMm);
    const gapMm = overlapMm > 0 ? -overlapMm : Math.max(projStartYMm - lmRearYMm, lmFrontYMm - projEndYMm);
    const zoomCanAvoid =
      throwMaxMm > throwMinMm &&
      (screenPlaneYMm + throwMinMm + PROJECTOR_MOUNT_CHASSIS_DEPTH_MM <= lmFrontYMm ||
        (throwFitsRoomDepth && screenPlaneYMm + usableThrowMaxMm >= lmRearYMm));

    const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
    const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);

    let collisionStatus: SafetyStatus = "safe";
    let detail: string;

    if (lateralGapMm >= LATERAL_CEILING_SEPARATION_BUFFER_MM) {
      collisionStatus = "safe";
      detail = `Overhead ${launchMonitor.modelName} and off-center lens-shifted projector sit in separate ceiling lanes.`;
    } else if (gapMm < 0) {
      const hasPinnedOptics = projector !== null || isCustomThrowRatio;
      collisionStatus = hasPinnedOptics && !zoomCanAvoid ? "danger" : "warn";
      detail =
        collisionStatus === "danger"
          ? `Overhead ${launchMonitor.modelName} (${fmtDim(lmFrontYMm)}–${fmtDim(lmRearYMm)} from front wall) collides with ceiling projector mount (${fmtDim(projStartYMm)}–${fmtDim(projEndYMm)}). Choose a longer-throw projector or floor monitor.`
          : `Projector throw depth (${fmtDim(projStartYMm)}–${fmtDim(projEndYMm)}) overlaps overhead ${launchMonitor.modelName} (${fmtDim(lmFrontYMm)}–${fmtDim(lmRearYMm)} from front wall); mount at a clear zoom position or verify ceiling clearance.`;
    } else if (gapMm < OVERHEAD_PROJECTOR_MIN_CLEARANCE_MM) {
      collisionStatus = "warn";
      detail = `Overhead ${launchMonitor.modelName} and ceiling projector mount are only ${fmtSmall(gapMm, 0)} apart — leave extra space for brackets, cables, and airflow.`;
    } else {
      collisionStatus = "safe";
      detail = `Overhead ${launchMonitor.modelName} and ceiling projector mount have ${fmtSmall(gapMm, 0)} depth clearance.`;
    }

    overheadMonitorCollision = {
      status: collisionStatus,
      gapMm,
      monitorDepthRangeMm: [lmFrontYMm, lmRearYMm],
      projectorDepthRangeMm: [projStartYMm, projEndYMm],
      zoomCanAvoid,
      detail,
    };
  }

  const fitPenaltyStatus: SafetyStatus = !enclosureFitsRoom || !throwFitsRoomDepth ? "danger" : "safe";
  const overheadCollisionStatus: SafetyStatus = overheadMonitorCollision?.status ?? "safe";
  const opticsStatus = worstSafetyStatus([depthStatus, shadowStatus, fitPenaltyStatus, overheadCollisionStatus]);

  return {
    aspectRatio,
    rearWallBufferMm,
    screenPlaneYMm,
    enclosureOuterWidthMm,
    enclosureOuterHeightMm,
    enclosureOuterDepthMm,
    screenViewableWidthMm,
    screenViewableHeightMm,
    enclosureFitsRoom,
    wallFillRatio,
    aspectFillRatio,
    ballToScreenMm,
    ballYMm,
    availableBehindBallMm,
    depthStatus,
    throwRatioMin,
    throwRatioMax,
    throwMinMm,
    throwMaxMm,
    recommendedMountThrowMm,
    throwFitsRoomDepth,
    projectorLensHeightMm,
    golferShoulderHeightMm,
    mountedBehindGolfer,
    bottomRayHeightAtGolferMm,
    supportsHorizontalLensShift,
    requiresHorizontalLensShift,
    shadowStatus,
    wedgeLaunchAngleDeg: WEDGE_LAUNCH_ANGLE_DEG,
    wedgeHitsBareCeiling,
    wedgeHitsProjector,
    isCustomThrowRatio,
    overheadMonitorCollision,
    opticsStatus,
  };
}
