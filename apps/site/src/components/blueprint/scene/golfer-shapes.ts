import type { BlueprintHittingPoint, Handedness } from "@golfsim/sim-core";
import type { PathCommand, SceneGolferSide, SceneGolferTop, ViewportPoint, ViewportRect } from "./types";
import type { ViewportTransform } from "./viewport";

const STANCE_DISTANCE_MM = 500;
const MIN_WALL_MARGIN_MM = 210;

function createTopGolferAtBall(
  id: string,
  vp: ViewportTransform,
  roomWidthMm: number,
  ballPoint: BlueprintHittingPoint,
  dir: 1 | -1,
  ghost: boolean,
): SceneGolferTop {
  const rawStanceX = ballPoint.xMm - dir * STANCE_DISTANCE_MM;
  const stanceXMm = Math.max(
    MIN_WALL_MARGIN_MM,
    Math.min(Math.max(MIN_WALL_MARGIN_MM, roomWidthMm - MIN_WALL_MARGIN_MM), rawStanceX),
  );

  const ballX = vp.toX(ballPoint.xMm);
  const gripX = vp.toX(stanceXMm + dir * 235);
  const gripY = vp.toY(ballPoint.yMm + 48);
  const clubheadX = vp.toX(ballPoint.xMm - dir * 12);
  const clubheadY = vp.toY(ballPoint.yMm + 76);

  const shoeWidth = Math.max(4, vp.scaleMm(215));
  const shoeHeight = Math.max(2.5, vp.scaleMm(88));
  const shoeRadius = Math.max(1.5, vp.scaleMm(42));

  const leadShoePivot: ViewportPoint = {
    x: vp.toX(stanceXMm + dir * 18),
    y: vp.toY(ballPoint.yMm - 126),
  };
  const trailShoePivot: ViewportPoint = {
    x: vp.toX(stanceXMm - dir * 8),
    y: vp.toY(ballPoint.yMm + 254),
  };

  const leadShoeRect: ViewportRect = {
    x: vp.toX(stanceXMm - 100 + dir * 18),
    y: vp.toY(ballPoint.yMm - 170),
    width: shoeWidth,
    height: shoeHeight,
  };
  const trailShoeRect: ViewportRect = {
    x: vp.toX(stanceXMm - 108 - dir * 8),
    y: vp.toY(ballPoint.yMm + 210),
    width: shoeWidth,
    height: shoeHeight,
  };

  const forearms: readonly ViewportPoint[] = [
    { x: vp.toX(stanceXMm + dir * 32), y: vp.toY(ballPoint.yMm - 115) },
    { x: gripX, y: vp.toY(ballPoint.yMm + 48 - 16) },
    { x: gripX, y: vp.toY(ballPoint.yMm + 48 + 20) },
    { x: vp.toX(stanceXMm + dir * 24), y: vp.toY(ballPoint.yMm + 225) },
  ];

  const torso = {
    cx: vp.toX(stanceXMm - dir * 12),
    cy: vp.toY(ballPoint.yMm + 65),
    rx: Math.max(4, vp.scaleMm(126)),
    ry: Math.max(7, vp.scaleMm(238)),
  };

  const clubYBase = ballPoint.yMm + 76;
  const clubheadCommands: readonly PathCommand[] = [
    { type: "M", x: vp.toX(ballPoint.xMm - dir * 36), y: vp.toY(clubYBase - 16) },
    {
      type: "Q",
      cx: vp.toX(ballPoint.xMm + dir * 42),
      cy: vp.toY(clubYBase - 20),
      x: vp.toX(ballPoint.xMm + dir * 38),
      y: vp.toY(clubYBase + 30),
    },
    {
      type: "Q",
      cx: ballX,
      cy: vp.toY(clubYBase + 46),
      x: vp.toX(ballPoint.xMm - dir * 36),
      y: vp.toY(clubYBase + 20),
    },
    { type: "Z" },
  ];

  const capVisor = {
    cx: vp.toX(stanceXMm + dir * 74),
    cy: vp.toY(ballPoint.yMm + 62),
    rx: Math.max(2.5, vp.scaleMm(62)),
    ry: Math.max(3, vp.scaleMm(72)),
  };

  const head = {
    cx: vp.toX(stanceXMm + dir * 22),
    cy: vp.toY(ballPoint.yMm + 62),
    r: Math.max(3.5, vp.scaleMm(96)),
  };

  const minX = Math.min(torso.cx - torso.rx, ballX - vp.scaleMm(45));
  const maxX = Math.max(torso.cx + torso.rx, ballX + vp.scaleMm(45));
  const bounds: ViewportRect = {
    x: minX,
    y: torso.cy - torso.ry,
    width: Math.max(12, maxX - minX),
    height: Math.max(18, torso.ry * 2),
  };

  return {
    id,
    ghost,
    shoes: [
      { rect: leadShoeRect, radius: shoeRadius, rotateDeg: -7 * dir, pivot: leadShoePivot },
      { rect: trailShoeRect, radius: shoeRadius, rotateDeg: 9 * dir, pivot: trailShoePivot },
    ],
    forearms,
    torso,
    shaft: { x1: gripX, y1: gripY, x2: clubheadX, y2: clubheadY },
    clubheadCommands,
    capVisor,
    head,
    bounds,
  };
}

/**
 * Builds overhead architectural CAD golfer silhouettes aligned to actual hitting ball points.
 * In `both` split-tee mode (two ball points), renders both RH and LH silhouettes at their
 * respective split positions rather than centering on the middle line.
 */
export function buildTopViewGolfers(
  vp: ViewportTransform,
  roomWidthMm: number,
  handedness: Handedness,
  hittingBallPoints: readonly BlueprintHittingPoint[],
): readonly SceneGolferTop[] {
  const firstBall = hittingBallPoints[0];
  if (!firstBall) {
    return [];
  }

  if (hittingBallPoints.length >= 2) {
    const rightPoint = hittingBallPoints.find((pt) => pt.handedness === "right") ?? firstBall;
    const leftPoint = hittingBallPoints.find((pt) => pt.handedness === "left") ?? hittingBallPoints[1];
    const golfers: SceneGolferTop[] = [createTopGolferAtBall("golfer-rh", vp, roomWidthMm, rightPoint, 1, false)];
    if (leftPoint) {
      golfers.push(createTopGolferAtBall("golfer-lh", vp, roomWidthMm, leftPoint, -1, true));
    }
    return golfers;
  }

  if (handedness === "left") {
    return [createTopGolferAtBall("golfer-lh", vp, roomWidthMm, firstBall, -1, false)];
  }

  const golfers: SceneGolferTop[] = [createTopGolferAtBall("golfer-rh", vp, roomWidthMm, firstBall, 1, false)];
  if (handedness === "both") {
    // Wide >= 14' both-handed bay: show ghosted opposite-hand footprint at shared center ball
    golfers.push(createTopGolferAtBall("golfer-lh-ghost", vp, roomWidthMm, firstBall, -1, true));
  }
  return golfers;
}

export function buildSideViewGolfer(
  vp: ViewportTransform,
  stanceCenterXMm: number,
  headTopYMm: number,
  footYMm: number,
): SceneGolferSide {
  const anchorX = vp.toX(stanceCenterXMm);
  const headTopY = vp.toY(headTopYMm);
  const footY = vp.toY(footYMm);
  const heightPx = Math.max(24, footY - headTopY);
  const scale = heightPx / 1000;

  return {
    anchorX,
    headTopY,
    scale,
    bounds: {
      x: anchorX - 200 * scale,
      y: headTopY,
      width: 630 * scale,
      height: heightPx,
    },
  };
}

/**
 * Shared normalized 0..1000 anatomical side-view golfer CAD paths consumed identically by SVG and Canvas.
 */
export const SIDE_GOLFER_CAD = {
  underlayTrousers: [
    { type: "M", x: -70, y: 486 },
    { type: "L", x: -150, y: 956 },
    { type: "L", x: -74, y: 956 },
    { type: "L", x: -10, y: 582 },
    { type: "L", x: 74, y: 956 },
    { type: "L", x: 146, y: 956 },
    { type: "L", x: 76, y: 486 },
    { type: "Z" },
  ] as readonly PathCommand[],
  underlayTorso: [
    { type: "M", x: -92, y: 208 },
    { type: "C", x1: -106, y1: 270, x2: -84, y2: 392, x: -72, y: 490 },
    { type: "L", x: 76, y: 490 },
    { type: "C", x1: 90, y1: 392, x2: 102, y2: 276, x: 92, y: 198 },
    { type: "Z" },
  ] as readonly PathCommand[],
  underlayHead: { cx: -10, cy: 96, r: 62 },
  leadShoe: [
    { type: "M", x: -154, y: 954 },
    { type: "L", x: -74, y: 954 },
    { type: "L", x: -68, y: 996 },
    { type: "L", x: -196, y: 996 },
    { type: "C", x1: -198, y1: 978, x2: -178, y2: 964, x: -154, y: 954 },
    { type: "Z" },
  ] as readonly PathCommand[],
  trailShoe: [
    { type: "M", x: 74, y: 954 },
    { type: "L", x: 148, y: 954 },
    { type: "C", x1: 166, y1: 968, x2: 176, y2: 980, x: 174, y: 996 },
    { type: "L", x: 68, y: 996 },
    { type: "Z" },
  ] as readonly PathCommand[],
  trousers: [
    { type: "M", x: -72, y: 488 },
    { type: "L", x: -150, y: 956 },
    { type: "L", x: -80, y: 956 },
    { type: "L", x: -8, y: 594 },
    { type: "L", x: 76, y: 956 },
    { type: "L", x: 144, y: 956 },
    { type: "L", x: 76, y: 488 },
    { type: "Z" },
  ] as readonly PathCommand[],
  torso: [
    { type: "M", x: -92, y: 206 },
    { type: "C", x1: -54, y1: 176, x2: 46, y2: 174, x: 90, y: 198 },
    { type: "C", x1: 102, y1: 278, x2: 88, y2: 394, x: 76, y: 488 },
    { type: "L", x: -72, y: 488 },
    { type: "C", x1: -84, y1: 392, x2: -102, y2: 276, x: -92, y: 206 },
    { type: "Z" },
  ] as readonly PathCommand[],
  belt: { x: -73, y: 476, width: 149, height: 16, radius: 4 },
  neck: [
    { type: "M", x: -32, y: 146 },
    { type: "L", x: 16, y: 146 },
    { type: "L", x: 24, y: 188 },
    { type: "L", x: -38, y: 188 },
    { type: "Z" },
  ] as readonly PathCommand[],
  head: { cx: -10, cy: 98, r: 58 },
  capCrown: [
    { type: "M", x: -68, y: 86 },
    { type: "C", x1: -68, y1: 32, x2: 48, y2: 28, x: 48, y: 84 },
    { type: "Z" },
  ] as readonly PathCommand[],
  capBrim: [
    { type: "M", x: -66, y: 82 },
    { type: "L", x: -118, y: 96 },
    { type: "C", x1: -106, y1: 104, x2: -82, y2: 102, x: -54, y: 92 },
    { type: "Z" },
  ] as readonly PathCommand[],
  leadArm: [
    { type: "M", x: -84, y: 218 },
    { type: "L", x: 72, y: 86 },
    { type: "L", x: 98, y: 106 },
    { type: "L", x: -48, y: 252 },
    { type: "Z" },
  ] as readonly PathCommand[],
  trailArm: [
    { type: "M", x: 86, y: 206 },
    { type: "L", x: 138, y: 148 },
    { type: "L", x: 96, y: 92 },
    { type: "L", x: 72, y: 106 },
    { type: "L", x: 106, y: 148 },
    { type: "L", x: 62, y: 198 },
    { type: "Z" },
  ] as readonly PathCommand[],
  glove: { cx: 86, cy: 94, r: 22 },
  shaft: { x1: 88, y1: 94, x2: 395, y2: 278 },
  clubhead: [
    { type: "M", x: 388, y: 272 },
    { type: "C", x1: 424, y1: 282, x2: 442, y2: 308, x: 424, y: 334 },
    { type: "C", x1: 406, y1: 352, x2: 376, y2: 336, x: 372, y: 308 },
    { type: "Z" },
  ] as readonly PathCommand[],
} as const;

export function pathCommandsToSvgD(commands: readonly PathCommand[]): string {
  return commands
    .map((cmd) => {
      switch (cmd.type) {
        case "M":
          return `M ${cmd.x.toFixed(1)} ${cmd.y.toFixed(1)}`;
        case "L":
          return `L ${cmd.x.toFixed(1)} ${cmd.y.toFixed(1)}`;
        case "C":
          return `C ${cmd.x1.toFixed(1)} ${cmd.y1.toFixed(1)} ${cmd.x2.toFixed(1)} ${cmd.y2.toFixed(1)} ${cmd.x.toFixed(1)} ${cmd.y.toFixed(1)}`;
        case "Q":
          return `Q ${cmd.cx.toFixed(1)} ${cmd.cy.toFixed(1)} ${cmd.x.toFixed(1)} ${cmd.y.toFixed(1)}`;
        case "Z":
          return "Z";
      }
    })
    .join(" ");
}
