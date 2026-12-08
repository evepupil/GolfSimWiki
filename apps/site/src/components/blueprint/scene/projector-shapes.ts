import type { OpticsLayoutResult, RoomSpec } from "@golfsim/sim-core";
import type { SceneLineItem, SceneProjectorSide, SceneProjectorTop, SemanticTone, ViewportPoint } from "./types";
import type { ViewportTransform } from "./viewport";

const SIDE_BODY_WIDTH_MM = 280;
const SIDE_BODY_HEIGHT_MM = 114;
const SIDE_LENS_BODY_GAP_MM = 10;
const SIDE_REAR_MARGIN_MM = 24;

const TOP_CHASSIS_WIDTH_MM = 280;
const TOP_CHASSIS_DEPTH_MM = 190;
const TOP_LENS_WIDTH_MM = 84;
const TOP_LENS_DEPTH_MM = 30;
const TOP_REAR_MARGIN_MM = 20;

export interface ClampedProjectorPosition {
  readonly lensXMmSide: number;
  readonly lensYMmTop: number;
  readonly isRearClamped: boolean;
  readonly status: SemanticTone;
}

/**
 * Keeps the projector chassis and ceiling bracket inside the rear wall perimeter when
 * throw distance pushes the lens within 314 mm of (or beyond) the rear wall (1208-21).
 */
export function resolveClampedProjectorPosition(
  room: RoomSpec,
  optics: OpticsLayoutResult,
  rawLensSideXMm: number,
): ClampedProjectorPosition {
  const maxBodyRightMm = Math.max(optics.screenPlaneYMm + 310, room.depthMm - SIDE_REAR_MARGIN_MM);
  const maxLensSideXMm = Math.max(
    optics.screenPlaneYMm + 20,
    maxBodyRightMm - SIDE_LENS_BODY_GAP_MM - SIDE_BODY_WIDTH_MM,
  );
  const maxLensTopYMm = Math.max(optics.screenPlaneYMm + 20, room.depthMm - TOP_REAR_MARGIN_MM - TOP_CHASSIS_DEPTH_MM);

  const clampedSideXMm = Math.min(rawLensSideXMm, maxLensSideXMm);
  const clampedTopYMm = Math.min(rawLensSideXMm, maxLensTopYMm);
  const isBodyClamped = rawLensSideXMm > maxLensSideXMm || rawLensSideXMm > maxLensTopYMm;
  const isRearClamped = !optics.throwFitsRoomDepth || isBodyClamped;

  let status: SemanticTone = "optics";
  if (!optics.throwFitsRoomDepth) {
    status = "danger";
  } else if (isBodyClamped) {
    status = "warn";
  }

  return {
    lensXMmSide: clampedSideXMm,
    lensYMmTop: clampedTopYMm,
    isRearClamped,
    status,
  };
}

export function buildTopProjectorShape(
  vp: ViewportTransform,
  lensCenterXMm: number,
  clampedPos: ClampedProjectorPosition,
): { readonly unit: SceneProjectorTop; readonly coneApex: ViewportPoint } {
  const lensX = vp.toX(lensCenterXMm);
  const lensY = vp.toY(clampedPos.lensYMmTop);

  const chassisW = Math.max(12, vp.scaleMm(TOP_CHASSIS_WIDTH_MM));
  const chassisH = Math.max(8, vp.scaleMm(TOP_CHASSIS_DEPTH_MM));
  const lensW = Math.max(4, vp.scaleMm(TOP_LENS_WIDTH_MM));
  const lensH = Math.max(3, vp.scaleMm(TOP_LENS_DEPTH_MM));

  // Lens points toward front screen (-Y); body sits immediately behind lens toward rear wall (+Y)
  const chassisY = Math.min(vp.roomRect.y + vp.roomRect.height - chassisH - 2, lensY);
  const lensRectY = Math.max(vp.roomRect.y + 1, chassisY - lensH * 0.75);

  return {
    unit: {
      chassisRect: {
        x: lensX - chassisW / 2,
        y: chassisY,
        width: chassisW,
        height: chassisH,
      },
      lensRect: {
        x: lensX - lensW / 2,
        y: lensRectY,
        width: lensW,
        height: lensH,
      },
      status: clampedPos.status,
      isRearClamped: clampedPos.isRearClamped,
    },
    coneApex: {
      x: lensX,
      y: lensRectY,
    },
  };
}

export function buildSideProjectorShape(
  vp: ViewportTransform,
  rawLensYMm: number,
  clampedPos: ClampedProjectorPosition,
): { readonly unit: SceneProjectorSide; readonly coneApex: ViewportPoint } {
  const lensX = vp.toX(clampedPos.lensXMmSide);
  const lensY = vp.toY(rawLensYMm);

  const bodyWidth = Math.max(16, vp.scaleMm(SIDE_BODY_WIDTH_MM));
  const bodyHeight = Math.max(8, vp.scaleMm(SIDE_BODY_HEIGHT_MM));
  const gap = Math.max(1, vp.scaleMm(SIDE_LENS_BODY_GAP_MM));
  const maxBodyX = vp.roomRect.x + vp.roomRect.width - bodyWidth - 2;
  const bodyX = Math.min(maxBodyX, lensX + gap);
  const clampedLensX = Math.min(lensX, bodyX - gap);

  const roomTopY = vp.roomRect.y;
  const bodyY = Math.max(roomTopY + Math.max(4, vp.scaleMm(26)), lensY - bodyHeight * 0.56);

  const plateWidth = Math.max(12, bodyWidth * 0.68);
  const plateHeight = Math.max(2.5, vp.scaleMm(24));
  const plateX = bodyX + (bodyWidth - plateWidth) / 2;

  const mastWidth = Math.max(2.5, vp.scaleMm(34));
  const mastX = bodyX + (bodyWidth - mastWidth) / 2;
  const mastTopY = roomTopY + plateHeight * 0.9;
  const mastHeight = Math.max(2, bodyY - mastTopY + 2);

  const lensBarrelW = Math.max(4, vp.scaleMm(36));
  const lensBarrelH = Math.max(5, bodyHeight * 0.49);

  const louverTone: SceneLineItem["strokeTone"] = clampedPos.status === "optics" ? "muted" : clampedPos.status;
  const louverStart = bodyX + bodyWidth * 0.26;
  const louverEndLong = bodyX + bodyWidth * 0.84;
  const louverEndShort = bodyX + bodyWidth * 0.72;

  const louverLines: readonly SceneLineItem[] = [
    {
      id: "pj-louver-1",
      x1: louverStart,
      y1: bodyY + bodyHeight * 0.3,
      x2: louverEndLong,
      y2: bodyY + bodyHeight * 0.3,
      strokeTone: louverTone,
      strokeWidth: 1.1,
    },
    {
      id: "pj-louver-2",
      x1: louverStart,
      y1: bodyY + bodyHeight * 0.51,
      x2: louverEndLong,
      y2: bodyY + bodyHeight * 0.51,
      strokeTone: louverTone,
      strokeWidth: 1.1,
    },
    {
      id: "pj-louver-3",
      x1: louverStart,
      y1: bodyY + bodyHeight * 0.72,
      x2: louverEndShort,
      y2: bodyY + bodyHeight * 0.72,
      strokeTone: louverTone,
      strokeWidth: 1.1,
    },
  ];

  return {
    unit: {
      mountPlateRect: {
        x: plateX,
        y: roomTopY,
        width: plateWidth,
        height: plateHeight,
      },
      dropMastRect: {
        x: mastX,
        y: mastTopY,
        width: mastWidth,
        height: mastHeight,
      },
      lensPivot: { x: clampedLensX, y: lensY },
      bodyRect: {
        x: bodyX,
        y: bodyY,
        width: bodyWidth,
        height: bodyHeight,
      },
      lensRect: {
        x: clampedLensX - lensBarrelW * 0.44,
        y: lensY - lensBarrelH / 2,
        width: lensBarrelW,
        height: lensBarrelH,
      },
      louverLines,
      tiltDeg: -5,
      status: clampedPos.status,
      isRearClamped: clampedPos.isRearClamped,
    },
    coneApex: {
      x: clampedLensX,
      y: lensY,
    },
  };
}
