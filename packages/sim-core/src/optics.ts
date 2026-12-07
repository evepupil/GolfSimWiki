import { STANDARD_PARAM_KEYS, type AspectRatioId } from "@golfsim/catalog";
import {
  aspectRatioToNumber,
  getBooleanParam,
  getNumberParam,
  getStringParam,
  isAspectRatioId,
  worstSafetyStatus,
} from "./param-helpers";
import { calculateSwingClearance } from "./swing";
import type {
  OpticsCalculationOptions,
  OpticsLayoutResult,
  RoomSpec,
  SafetyStatus,
  SwingClearanceResult,
} from "./types";

/** Default air buffer behind impact screen to prevent wall impact & high-velocity bounce-back: 12 in (305 mm). */
export const DEFAULT_REAR_WALL_BUFFER_MM = 305;

/** Typical enclosure side/top protective canopy frame depth: 4 ft (1219 mm). */
export const DEFAULT_ENCLOSURE_OUTER_DEPTH_MM = 1219;

/** Assembly gap around outer enclosure poles inside walls and ceiling. */
const SIDE_INSTALL_GAP_MM = 152;
const TOP_INSTALL_GAP_MM = 102;

/** Pipe frame + foam surround difference between outer enclosure dimensions and viewable screen opening. */
const FRAME_HORIZONTAL_BORDER_MM = 152;
const FRAME_VERTICAL_BORDER_MM = 127;

/** Ball-to-screen distance thresholds (8' compact min, 9'~10' ideal). */
export const MIN_BALL_TO_SCREEN_MM = 2438;
export const IDEAL_MIN_BALL_TO_SCREEN_MM = 2743;
export const IDEAL_MAX_BALL_TO_SCREEN_MM = 3048;

/** Minimum clearance behind the ball to the back wall for golfer's rear driver backswing: 5 ft (1524 mm). */
export const MIN_REAR_BACKSWING_DEPTH_MM = 1524;
const COMFORT_REAR_BACKSWING_DEPTH_MM = 1829;

/** Default short-throw golf simulator projector throw ratio range when no specific projector is chosen. */
export const DEFAULT_THROW_RATIO_MIN = 0.5;
export const DEFAULT_THROW_RATIO_MAX = 0.75;

/** Ceiling mount bracket drop to lens centerline (180 mm) and rear housing clearance (200 mm). */
export const PROJECTOR_CEILING_MOUNT_DROP_MM = 180;
const PROJECTOR_REAR_WALL_CLEARANCE_MM = 200;

/** Shoulder/upper-torso shadow cutoff ratio relative to standing golfer height. */
export const GOLFER_SHOULDER_HEIGHT_RATIO = 0.88;

/** High-lofted 56°/60° lob wedge upper launch angle (degrees) for ceiling & projector strike checks. */
export const WEDGE_LAUNCH_ANGLE_DEG = 55;
const WEDGE_LAUNCH_TAN = Math.tan((WEDGE_LAUNCH_ANGLE_DEG * Math.PI) / 180);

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
  room: RoomSpec,
  precomputedSwing?: SwingClearanceResult,
  options?: OpticsCalculationOptions,
): OpticsLayoutResult {
  const swing = precomputedSwing ?? calculateSwingClearance(room);
  const enclosure = options?.enclosure ?? null;
  const projector = options?.projector ?? null;

  const rearWallBufferMm = Math.max(
    100,
    Math.round(
      getNumberParam(enclosure, STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm) ?? DEFAULT_REAR_WALL_BUFFER_MM,
    ),
  );
  const screenPlaneYMm = rearWallBufferMm;

  const enclosureAspectRaw = getStringParam(enclosure, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
  const aspectRatio: AspectRatioId =
    enclosureAspectRaw !== null && isAspectRatioId(enclosureAspectRaw) ? enclosureAspectRaw : room.targetAspectRatio;
  const numericAspect = aspectRatioToNumber(aspectRatio);

  const usableWidthMm = Math.max(600, swing.usableWidthMm);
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
      explicitViewW ?? Math.max(800, (explicitOuterW ?? usableWidthMm) - FRAME_HORIZONTAL_BORDER_MM),
    );
    screenViewableHeightMm = Math.round(
      explicitViewH ?? Math.max(800, (explicitOuterH ?? room.ceilingMm) - FRAME_VERTICAL_BORDER_MM),
    );
    enclosureOuterWidthMm = Math.round(explicitOuterW ?? screenViewableWidthMm + FRAME_HORIZONTAL_BORDER_MM);
    enclosureOuterHeightMm = Math.round(explicitOuterH ?? screenViewableHeightMm + FRAME_VERTICAL_BORDER_MM);
    enclosureOuterDepthMm = Math.round(explicitOuterD ?? DEFAULT_ENCLOSURE_OUTER_DEPTH_MM);
  } else {
    const maxOuterWidthMm = Math.max(900, usableWidthMm - SIDE_INSTALL_GAP_MM);
    const maxOuterHeightMm = Math.max(900, room.ceilingMm - TOP_INSTALL_GAP_MM);
    const maxViewableWidthMm = Math.max(750, maxOuterWidthMm - FRAME_HORIZONTAL_BORDER_MM);
    const maxViewableHeightMm = Math.max(750, maxOuterHeightMm - FRAME_VERTICAL_BORDER_MM);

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
      Math.max(610, Math.round((room.depthMm - screenPlaneYMm) * 0.35)),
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

  // Determine ball-to-screen flight distance and remaining depth behind ball
  let ballToScreenMm: number;
  let depthStatus: SafetyStatus;

  if (availableDepthFromScreenMm >= IDEAL_MAX_BALL_TO_SCREEN_MM + COMFORT_REAR_BACKSWING_DEPTH_MM) {
    ballToScreenMm = IDEAL_MAX_BALL_TO_SCREEN_MM;
    depthStatus = "safe";
  } else if (availableDepthFromScreenMm >= IDEAL_MIN_BALL_TO_SCREEN_MM + MIN_REAR_BACKSWING_DEPTH_MM) {
    ballToScreenMm = Math.min(
      IDEAL_MAX_BALL_TO_SCREEN_MM,
      Math.max(IDEAL_MIN_BALL_TO_SCREEN_MM, availableDepthFromScreenMm - 1676),
    );
    depthStatus = "safe";
  } else if (availableDepthFromScreenMm >= MIN_BALL_TO_SCREEN_MM + MIN_REAR_BACKSWING_DEPTH_MM) {
    ballToScreenMm = Math.max(MIN_BALL_TO_SCREEN_MM, availableDepthFromScreenMm - MIN_REAR_BACKSWING_DEPTH_MM);
    depthStatus = "warn";
  } else {
    const minRearWallMarginMm = Math.min(305, Math.floor(availableDepthFromScreenMm * 0.3));
    const maxBallToScreenMm = Math.max(0, availableDepthFromScreenMm - minRearWallMarginMm);
    ballToScreenMm = Math.min(maxBallToScreenMm, Math.round(availableDepthFromScreenMm * 0.6));
    depthStatus = "danger";
  }

  ballToScreenMm = Math.max(0, Math.min(ballToScreenMm, availableDepthFromScreenMm));
  const ballYMm = screenPlaneYMm + ballToScreenMm;
  const availableBehindBallMm = Math.max(0, room.depthMm - ballYMm);
  if (availableBehindBallMm < MIN_REAR_BACKSWING_DEPTH_MM || ballToScreenMm < MIN_BALL_TO_SCREEN_MM) {
    depthStatus = "danger";
  }

  // Projector throw range
  const rawThrowMin = getNumberParam(projector, STANDARD_PARAM_KEYS.projector.throwRatioMin) ?? DEFAULT_THROW_RATIO_MIN;
  const rawThrowMax =
    getNumberParam(projector, STANDARD_PARAM_KEYS.projector.throwRatioMax) ??
    (projector !== null ? rawThrowMin : DEFAULT_THROW_RATIO_MAX);
  const throwRatioMin = Math.max(0.15, Math.min(rawThrowMin, rawThrowMax));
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
  } else if (throwMinMm <= ballToScreenMm - 150) {
    // Prefer mounting in front of the golfer's hitting plane for guaranteed zero shadow
    const frontMax = Math.min(usableThrowMaxMm, ballToScreenMm - 150);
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
    Math.max(Math.min(500, safeCeilingMm), safeCeilingMm - PROJECTOR_CEILING_MOUNT_DROP_MM),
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
  const ballSurfaceHeightMm = Math.min(safeCeilingMm, Math.max(0, room.matThicknessMm) + 22);
  const canopyFrontYMm = screenPlaneYMm + enclosureOuterDepthMm;
  const dxToCeilingMm = Math.max(0, (safeCeilingMm - ballSurfaceHeightMm) / WEDGE_LAUNCH_TAN);
  const yAtBareCeilingMm = ballYMm - dxToCeilingMm;
  const wedgeHitsBareCeiling =
    safeCeilingMm > ballSurfaceHeightMm && ballYMm > canopyFrontYMm && yAtBareCeilingMm >= canopyFrontYMm;

  const projLensYMm = screenPlaneYMm + recommendedMountThrowMm;
  const projFrontEdgeYMm = Math.max(screenPlaneYMm, projLensYMm - 170);
  const projHousingBottomZMm = Math.max(0, projectorLensHeightMm - 80);
  const wedgeHeightAtProjFrontMm =
    projFrontEdgeYMm < ballYMm
      ? ballSurfaceHeightMm + (ballYMm - projFrontEdgeYMm) * WEDGE_LAUNCH_TAN
      : ballSurfaceHeightMm;
  const wedgeHitsProjector =
    throwFitsRoomDepth &&
    projFrontEdgeYMm < ballYMm &&
    projLensYMm > canopyFrontYMm &&
    wedgeHeightAtProjFrontMm >= projHousingBottomZMm;

  const fitPenaltyStatus: SafetyStatus = !enclosureFitsRoom || !throwFitsRoomDepth ? "danger" : "safe";
  const opticsStatus = worstSafetyStatus([depthStatus, shadowStatus, fitPenaltyStatus]);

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
    opticsStatus,
  };
}
