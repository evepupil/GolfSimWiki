"use client";

import { useId } from "react";
import { AlertTriangle, Check, XCircle } from "lucide-react";
import type { UnitSystem } from "@golfsim/catalog";
import {
  formatNonZeroOffsetByUnit,
  type BlueprintPoint,
  type Handedness,
  type RoomEvaluationResult,
  type SafetyStatus,
} from "@golfsim/sim-core";
import { cn } from "@/lib/utils";
import {
  buildBlueprintAriaLabel,
  computeGridLines,
  formatBlueprintDimension,
  formatBlueprintSmallLength,
  formatSignedClearance,
  resolveNonOverlappingCallouts,
  type BlueprintCallout,
} from "./blueprint-helpers";

export interface RoomBlueprintSvgProps {
  readonly evaluation: RoomEvaluationResult;
  readonly unitSystem: UnitSystem;
  readonly compact?: boolean | undefined;
  readonly showLegend?: boolean | undefined;
  readonly className?: string | undefined;
}

function pointsToSvgString(points: readonly BlueprintPoint[]): string {
  return points.map((pt) => `${String(Math.round(pt.xMm))},${String(Math.round(pt.yMm))}`).join(" ");
}

function statusStrokeVar(status: SafetyStatus | "optics" | "neutral"): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-stroke)";
    case "warn":
      return "var(--status-warn-stroke)";
    case "danger":
      return "var(--status-danger-stroke)";
    case "optics":
      return "var(--optics-stroke)";
    case "neutral":
      return "var(--border)";
  }
}

function statusBgVar(status: SafetyStatus | "optics" | "neutral"): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-bg)";
    case "warn":
      return "var(--status-warn-bg)";
    case "danger":
      return "var(--status-danger-bg)";
    case "optics":
      return "var(--optics-bg)";
    case "neutral":
      return "var(--card)";
  }
}

function statusFgVar(status: SafetyStatus | "optics" | "neutral"): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-fg)";
    case "warn":
      return "var(--status-warn-fg)";
    case "danger":
      return "var(--status-danger-fg)";
    case "optics":
      return "var(--optics-fg)";
    case "neutral":
      return "var(--foreground)";
  }
}

function statusGlyphPrefix(status: SafetyStatus | "optics" | "neutral"): string {
  switch (status) {
    case "safe":
      return "✓ ";
    case "warn":
      return "⚠ ";
    case "danger":
      return "✕ ";
    case "optics":
    case "neutral":
      return "";
  }
}

interface SvgCalloutOverlayProps {
  readonly callouts: readonly BlueprintCallout[];
  readonly compact: boolean;
}

function SvgCalloutOverlay({ callouts, compact }: SvgCalloutOverlayProps) {
  const resolved = resolveNonOverlappingCallouts(callouts, compact ? 0.14 : 0.11, compact);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {resolved.map((callout) => (
        <span
          key={callout.id}
          style={{
            left: `${(callout.xRatio * 100).toFixed(2)}%`,
            top: `${(callout.yRatio * 100).toFixed(2)}%`,
            borderColor: statusStrokeVar(callout.status),
            backgroundColor: statusBgVar(callout.status),
            color: statusFgVar(callout.status),
          }}
          className={cn(
            "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border font-medium whitespace-nowrap tabular-nums shadow-2xs",
            callout.status === "warn" && "border-dashed",
            compact
              ? "max-w-[94%] truncate px-1.5 py-0.5 text-[10px] leading-3"
              : "max-w-[95%] truncate px-2 py-0.5 text-[11px] leading-[14px]",
          )}
        >
          {statusGlyphPrefix(callout.status)}
          {callout.text}
        </span>
      ))}
    </div>
  );
}

interface TopViewGolferProps {
  readonly ballX: number;
  readonly ballY: number;
  readonly roomWidthMm: number;
  readonly handedness: Handedness;
}

/**
 * Architectural CAD overhead golfer silhouette (Direction A):
 * Renders stance golf shoes, ergonomic shoulder/torso capsule, forearms gripping a driver shaft,
 * 460cc driver clubhead behind the ball, and a directional golf cap visor facing the ball.
 */
function TopViewGolferSilhouette({ ballX, ballY, roomWidthMm, handedness }: TopViewGolferProps) {
  // Facing screen (y = 0): right-handed stands left (-X) of ball facing +X; left-handed stands right (+X) facing -X.
  const dir = handedness === "left" ? -1 : 1;
  const rawStanceX = ballX - dir * 500;
  const stanceX = Math.max(210, Math.min(Math.max(210, roomWidthMm - 210), rawStanceX));
  const gripX = stanceX + dir * 235;
  const gripY = ballY + 48;
  const clubheadX = ballX - dir * 12;
  const clubheadY = ballY + 76;

  // Optional ghosted opposite-hand shoe footprints when handedness === "both"
  const ghostStanceX = Math.max(210, Math.min(Math.max(210, roomWidthMm - 210), ballX + 500));

  return (
    <g aria-hidden="true">
      {handedness === "both" && Math.abs(ghostStanceX - stanceX) > 350 && (
        <g
          fill="var(--foreground)"
          fillOpacity={0.05}
          stroke="var(--muted-foreground)"
          strokeWidth={1.1}
          strokeDasharray="3 3"
        >
          <rect
            x={ghostStanceX - 115}
            y={ballY - 170}
            width={215}
            height={88}
            rx={42}
            transform={`rotate(7 ${String(ghostStanceX)} ${String(ballY - 126)})`}
            vectorEffect="non-scaling-stroke"
          />
          <rect
            x={ghostStanceX - 105}
            y={ballY + 210}
            width={215}
            height={88}
            rx={42}
            transform={`rotate(-9 ${String(ghostStanceX)} ${String(ballY + 254)})`}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      )}

      {/* Stance golf shoes (lead foot closer to screen, trail foot behind) */}
      <g fill="var(--foreground)" fillOpacity={0.22} stroke="var(--foreground)" strokeWidth={1.35}>
        <rect
          x={stanceX - 100 + dir * 18}
          y={ballY - 170}
          width={215}
          height={88}
          rx={42}
          transform={`rotate(${String(-7 * dir)} ${String(stanceX + dir * 18)} ${String(ballY - 126)})`}
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x={stanceX - 108 - dir * 8}
          y={ballY + 210}
          width={215}
          height={88}
          rx={42}
          transform={`rotate(${String(9 * dir)} ${String(stanceX - dir * 8)} ${String(ballY + 254)})`}
          vectorEffect="non-scaling-stroke"
        />
      </g>

      {/* Tapered forearms reaching address grip */}
      <path
        d={`M ${String(stanceX + dir * 32)} ${String(ballY - 115)} L ${String(gripX)} ${String(gripY - 16)} L ${String(gripX)} ${String(gripY + 20)} L ${String(stanceX + dir * 24)} ${String(ballY + 225)} Z`}
        fill="var(--foreground)"
        fillOpacity={0.14}
        stroke="var(--foreground)"
        strokeWidth={1.35}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />

      {/* Ergonomic overhead shoulders & polo back silhouette */}
      <ellipse
        cx={stanceX - dir * 12}
        cy={ballY + 65}
        rx={126}
        ry={238}
        fill="var(--card)"
        vectorEffect="non-scaling-stroke"
      />
      <ellipse
        cx={stanceX - dir * 12}
        cy={ballY + 65}
        rx={126}
        ry={238}
        fill="var(--foreground)"
        fillOpacity={0.2}
        stroke="var(--foreground)"
        strokeWidth={1.65}
        vectorEffect="non-scaling-stroke"
      />

      {/* Driver graphite shaft & 460cc clubhead behind ball */}
      <line
        x1={gripX}
        y1={gripY}
        x2={clubheadX}
        y2={clubheadY}
        stroke="var(--foreground)"
        strokeWidth={1.9}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M ${String(ballX - 36)} ${String(clubheadY - 16)} Q ${String(ballX + 42)} ${String(clubheadY - 20)} ${String(ballX + 38)} ${String(clubheadY + 30)} Q ${String(ballX)} ${String(clubheadY + 46)} ${String(ballX - 36)} ${String(clubheadY + 20)} Z`}
        fill="var(--foreground)"
        fillOpacity={0.82}
        stroke="var(--foreground)"
        strokeWidth={1.2}
        vectorEffect="non-scaling-stroke"
      />

      {/* Golf cap visor pointing toward ball + head crown */}
      <ellipse
        cx={stanceX + dir * 74}
        cy={ballY + 62}
        rx={62}
        ry={72}
        fill="var(--foreground)"
        fillOpacity={0.72}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={stanceX + dir * 22}
        cy={ballY + 62}
        r={96}
        fill="var(--card)"
        stroke="var(--foreground)"
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={stanceX + dir * 22}
        cy={ballY + 62}
        r={96}
        fill="var(--foreground)"
        fillOpacity={0.12}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

interface SideViewGolferProps {
  readonly stanceCenterX: number;
  readonly headTopY: number;
  readonly footY: number;
}

/**
 * Architectural CAD side-elevation golfer silhouette (Direction A):
 * Replaces stick-figure lines with an anatomical, proportional golfer in dynamic high-hands
 * driver swing posture (structured golf cap, coiled polo torso, belted trousers, golf shoes,
 * gloved hands, tapered driver shaft & 460cc driver head), scaled isotropically to `golferHeightMm`.
 */
function SideViewGolferSilhouette({ stanceCenterX, headTopY, footY }: SideViewGolferProps) {
  const golferH = Math.max(600, footY - headTopY);
  const scale = golferH / 1000;

  return (
    <g
      transform={`translate(${String(Math.round(stanceCenterX))} ${String(Math.round(headTopY))}) scale(${scale.toFixed(4)})`}
      aria-hidden="true"
    >
      {/* Solid white underlay so grid lines do not cut noisily through the human silhouette */}
      <g fill="var(--card)">
        <path d="M -70 486 L -150 956 L -74 956 L -10 582 L 74 956 L 146 956 L 76 486 Z" />
        <path d="M -92 208 C -106 270 -84 392 -72 490 L 76 490 C 90 392 102 276 92 198 Z" />
        <circle cx="-10" cy="96" r="62" />
      </g>

      {/* Golf shoes planted on mat (y = 952..1000) */}
      <g fill="var(--foreground)" fillOpacity={0.78} stroke="var(--foreground)" strokeWidth={1.5}>
        {/* Lead shoe (left / screen side) */}
        <path
          d="M -154 954 L -74 954 L -68 996 L -196 996 C -198 978 -178 964 -154 954 Z"
          vectorEffect="non-scaling-stroke"
        />
        {/* Trail shoe (right / rear side) */}
        <path d="M 74 954 L 148 954 C 166 968 176 980 174 996 L 68 996 Z" vectorEffect="non-scaling-stroke" />
      </g>

      {/* Tailored athletic golf trousers */}
      <path
        d="M -72 488 L -150 956 L -80 956 L -8 594 L 76 956 L 144 956 L 76 488 Z"
        fill="var(--foreground)"
        fillOpacity={0.18}
        stroke="var(--foreground)"
        strokeWidth={1.65}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />

      {/* Coiled polo shirt torso & beltline */}
      <path
        d="M -92 206 C -54 176 46 174 90 198 C 102 278 88 394 76 488 L -72 488 C -84 392 -102 276 -92 206 Z"
        fill="var(--foreground)"
        fillOpacity={0.28}
        stroke="var(--foreground)"
        strokeWidth={1.7}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Belt detail */}
      <rect x={-73} y={476} width={149} height={16} rx={4} fill="var(--foreground)" fillOpacity={0.62} />

      {/* Neck, structured head & golf cap with forward visor */}
      <path
        d="M -32 146 L 16 146 L 24 188 L -38 188 Z"
        fill="var(--foreground)"
        fillOpacity={0.18}
        stroke="var(--foreground)"
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
      <circle
        cx={-10}
        cy={98}
        r={58}
        fill="var(--foreground)"
        fillOpacity={0.15}
        stroke="var(--foreground)"
        strokeWidth={1.65}
        vectorEffect="non-scaling-stroke"
      />
      {/* Structured golf cap crown & forward brim */}
      <path
        d="M -68 86 C -68 32 48 28 48 84 Z"
        fill="var(--foreground)"
        fillOpacity={0.78}
        stroke="var(--foreground)"
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
      <path d="M -66 82 L -118 96 C -106 104 -82 102 -54 92 Z" fill="var(--foreground)" fillOpacity={0.85} />

      {/* Raised athletic swing arms & gloved hands at top of driver coil */}
      <path d="M -84 218 L 72 86 L 98 106 L -48 252 Z" fill="var(--card)" />
      <path
        d="M -84 218 L 72 86 L 98 106 L -48 252 Z"
        fill="var(--foreground)"
        fillOpacity={0.24}
        stroke="var(--foreground)"
        strokeWidth={1.6}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Trail bent elbow supporting grip */}
      <path
        d="M 86 206 L 138 148 L 96 92 L 72 106 L 106 148 L 62 198 Z"
        fill="var(--foreground)"
        fillOpacity={0.22}
        stroke="var(--foreground)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Golf glove at grip */}
      <circle
        cx={86}
        cy={94}
        r={22}
        fill="var(--card)"
        stroke="var(--foreground)"
        strokeWidth={1.6}
        vectorEffect="non-scaling-stroke"
      />

      {/* Tapered graphite driver shaft & 460cc driver clubhead (echoing Direction A CAD pose) */}
      <line
        x1={88}
        y1={94}
        x2={395}
        y2={278}
        stroke="var(--foreground)"
        strokeWidth={2.2}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M 388 272 C 424 282 442 308 424 334 C 406 352 376 336 372 308 Z"
        fill="var(--foreground)"
        fillOpacity={0.88}
        stroke="var(--foreground)"
        strokeWidth={1.4}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

interface SideViewProjectorProps {
  readonly lensX: number;
  readonly lensY: number;
}

/**
 * Architectural ceiling-mounted short-throw projector assembly (Direction A):
 * Renders a flush ceiling flange bolted at y = 0, telescopic drop pipe, projector body with
 * cooling vents, and front optical lens barrel at `(lensX, lensY)` so the light cone clearly
 * originates from a ceiling-mounted projector rather than floating in mid-air.
 */
function SideViewProjectorUnit({ lensX, lensY }: SideViewProjectorProps) {
  const bodyWidth = 280;
  const bodyHeight = 114;
  const bodyX = lensX + 10;
  const bodyY = Math.max(26, lensY - Math.round(bodyHeight * 0.56));
  const plateWidth = 190;
  const plateX = bodyX + Math.round((bodyWidth - plateWidth) / 2);
  const mastWidth = 34;
  const mastX = bodyX + Math.round((bodyWidth - mastWidth) / 2);
  const mastHeight = Math.max(12, bodyY - 22);

  return (
    <g aria-hidden="true">
      {/* Flush ceiling mounting plate at y = 0 */}
      <rect x={plateX} y={0} width={plateWidth} height={24} rx={6} fill="var(--foreground)" fillOpacity={0.75} />
      {/* Vertical ceiling drop mast */}
      <rect
        x={mastX}
        y={22}
        width={mastWidth}
        height={mastHeight + 6}
        fill="var(--muted-foreground)"
        stroke="var(--foreground)"
        strokeWidth={1.2}
        vectorEffect="non-scaling-stroke"
      />
      {/* Tilted projector chassis & front optical lens barrel */}
      <g transform={`rotate(-5 ${String(lensX)} ${String(lensY)})`}>
        {/* Front optical lens barrel */}
        <rect
          x={lensX - 16}
          y={lensY - 28}
          width={36}
          height={56}
          rx={10}
          fill="var(--optics-stroke)"
          stroke="var(--card)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />
        {/* Projector main housing */}
        <rect
          x={bodyX}
          y={bodyY}
          width={bodyWidth}
          height={bodyHeight}
          rx={22}
          fill="var(--card)"
          stroke="var(--foreground)"
          strokeWidth={1.85}
          vectorEffect="non-scaling-stroke"
        />
        <rect
          x={bodyX}
          y={bodyY}
          width={bodyWidth}
          height={bodyHeight}
          rx={22}
          fill="var(--optics-bg)"
          fillOpacity={0.55}
        />
        {/* Side intake louver details */}
        <line
          x1={bodyX + 74}
          y1={bodyY + 34}
          x2={bodyX + bodyWidth - 44}
          y2={bodyY + 34}
          stroke="var(--muted-foreground)"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={bodyX + 74}
          y1={bodyY + 58}
          x2={bodyX + bodyWidth - 44}
          y2={bodyY + 58}
          stroke="var(--muted-foreground)"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
        <line
          x1={bodyX + 74}
          y1={bodyY + 82}
          x2={bodyX + bodyWidth - 74}
          y2={bodyY + 82}
          stroke="var(--muted-foreground)"
          strokeWidth={1.2}
          vectorEffect="non-scaling-stroke"
        />
      </g>
    </g>
  );
}

export function RoomBlueprintSvg({
  evaluation,
  unitSystem,
  compact = false,
  showLegend = true,
  className,
}: RoomBlueprintSvgProps) {
  const rawId = useId().replace(/:/g, "");
  const wallHatchId = `bp-wall-${rawId}`;
  const bufferHatchId = `bp-buffer-${rawId}`;
  const dangerHatchId = `bp-danger-${rawId}`;
  const warnHatchId = `bp-warn-${rawId}`;
  const offsetWarnArrowId = `bp-arrow-warn-${rawId}`;
  const offsetDangerArrowId = `bp-arrow-danger-${rawId}`;
  const wedgeSafeArrowId = `bp-wedge-safe-${rawId}`;
  const wedgeWarnArrowId = `bp-wedge-warn-${rawId}`;
  const coneGradSideId = `bp-cone-grad-${rawId}`;
  const topClipId = `bp-top-clip-${rawId}`;
  const sideClipId = `bp-side-clip-${rawId}`;

  const { room, swing, optics, blueprint } = evaluation;
  const { topView, sideView } = blueprint;

  const ariaLabel = buildBlueprintAriaLabel(evaluation, unitSystem);

  // Architectural wall thickness & outer padding for Top View and Side View
  const topWallMm = Math.round(Math.max(65, Math.min(115, Math.max(room.widthMm, room.depthMm) * 0.02)));
  const topPadMm = Math.round(Math.max(room.widthMm, room.depthMm) * 0.1) + topWallMm;
  const topVbWidth = room.widthMm + topPadMm * 2;
  const topVbHeight = room.depthMm + topPadMm * 2;
  const topXTicks = computeGridLines(room.widthMm, unitSystem);
  const topYTicks = computeGridLines(room.depthMm, unitSystem);
  const topFontMm = Math.max(115, Math.round(Math.max(room.widthMm, room.depthMm) * 0.028));

  const sideWallMm = Math.round(Math.max(60, Math.min(105, Math.max(room.depthMm, room.ceilingMm) * 0.02)));
  const sidePadMm = Math.round(Math.max(room.depthMm, room.ceilingMm) * 0.1) + sideWallMm;
  const sideVbWidth = room.depthMm + sidePadMm * 2;
  const sideVbHeight = room.ceilingMm + sidePadMm * 2;
  const sideXTicks = computeGridLines(room.depthMm, unitSystem);
  const sideYTicks = computeGridLines(room.ceilingMm, unitSystem);
  const sideFontMm = Math.max(100, Math.round(Math.max(room.depthMm, room.ceilingMm) * 0.032));

  // Build unit-aware Top View callout pills
  const topCallouts: BlueprintCallout[] = [
    {
      id: "top-buffer",
      xRatio: (topPadMm + swing.usableCenterXMm) / topVbWidth,
      yRatio: (topPadMm + Math.max(150, optics.rearWallBufferMm * 0.5)) / topVbHeight,
      text: `${formatBlueprintSmallLength(optics.rearWallBufferMm, unitSystem, 0)} Rear Buffer`,
      status: "neutral",
    },
    {
      id: "top-flight",
      xRatio: (topPadMm + swing.hittingPointXMm) / topVbWidth,
      yRatio: (topPadMm + (optics.screenPlaneYMm + optics.ballYMm) * 0.44) / topVbHeight,
      text: `${formatBlueprintDimension(optics.ballToScreenMm, unitSystem)} to Screen`,
      status: optics.depthStatus,
    },
  ];

  if (topView.hittingOffsetArrow !== null) {
    const dirLabel =
      topView.hittingOffsetArrow.direction === "right"
        ? "Right"
        : topView.hittingOffsetArrow.direction === "left"
          ? "Left"
          : "Split";
    topCallouts.push({
      id: "top-offset",
      xRatio: (topPadMm + (topView.hittingOffsetArrow.fromXMm + topView.hittingOffsetArrow.toXMm) / 2) / topVbWidth,
      yRatio: (topPadMm + Math.min(room.depthMm - 220, optics.ballYMm + 520)) / topVbHeight,
      text: `Offset ${formatNonZeroOffsetByUnit(topView.hittingOffsetArrow.offsetMm, unitSystem)} ${dirLabel}`,
      status: swing.lateralStatus === "danger" ? "danger" : "warn",
    });
  }

  if (!compact) {
    topCallouts.push({
      id: "top-lm",
      xRatio: (topPadMm + topView.launchMonitorZone.rect.xMm + topView.launchMonitorZone.rect.widthMm / 2) / topVbWidth,
      yRatio:
        (topPadMm +
          Math.min(
            room.depthMm - 180,
            topView.launchMonitorZone.rect.yMm + topView.launchMonitorZone.rect.heightMm + 190,
          )) /
        topVbHeight,
      text: topView.launchMonitorZone.label,
      status:
        topView.launchMonitorZone.status === "danger"
          ? "danger"
          : topView.launchMonitorZone.status === "warn"
            ? "warn"
            : "neutral",
    });
  }

  for (const obs of topView.obstacleShapes) {
    topCallouts.push({
      id: `top-obs-${obs.kind}`,
      xRatio: (topPadMm + obs.rect.xMm + obs.rect.widthMm / 2) / topVbWidth,
      yRatio: (topPadMm + obs.rect.yMm + obs.rect.heightMm * 0.22) / topVbHeight,
      text: obs.label,
      status: obs.severity,
    });
  }

  // Golfer & swing geometry in Side View
  const ballSideX = sideView.golferSilhouette.xMm;
  const footY = sideView.golferSilhouette.footYMm;
  const headTopY = sideView.golferSilhouette.headTopYMm;
  const golferH = Math.max(600, footY - headTopY);
  // Align golf ball off the golfer's lead heel (closer to screen on the left)
  const stanceCenterX = Math.min(
    Math.max(optics.screenPlaneYMm + 240, room.depthMm - 260),
    ballSideX + Math.round(golferH * 0.115),
  );

  // Asymmetric biomechanical driver swing envelope peaking strictly at sideView.swingArc.peakYMm
  const forwardReachMm = Math.min(1180, Math.round(room.depthMm * 0.22));
  const rearReachMm = Math.min(1420, Math.round(room.depthMm * 0.27));
  const maxSafeStartMm = Math.max(0, room.depthMm - 80);
  const arcStartX = Math.min(maxSafeStartMm, Math.max(optics.screenPlaneYMm + 90, ballSideX - forwardReachMm));
  const arcEndX = Math.max(arcStartX, Math.min(Math.max(arcStartX, room.depthMm - 70), stanceCenterX + rearReachMm));
  const collisionBandWidthMm = Math.max(0, Math.round(arcEndX - arcStartX));

  const apexX = Math.min(Math.max(arcStartX + 120, arcEndX - 120), stanceCenterX + Math.round(golferH * 0.075));
  const apexY = sideView.swingArc.peakYMm;
  const frontArcY = Math.min(room.ceilingMm - 220, sideView.golferSilhouette.shoulderYMm + 180);
  const rearArcY = Math.min(room.ceilingMm - 180, sideView.golferSilhouette.shoulderYMm + 360);

  const c1X = Math.round(arcStartX);
  const c1Y = Math.round(apexY + (frontArcY - apexY) * 0.34);
  const c2X = Math.round(apexX - (apexX - arcStartX) * 0.48);
  const c3X = Math.round(apexX + (arcEndX - apexX) * 0.54);
  const c4X = Math.round(arcEndX);
  const c4Y = Math.round(apexY + (rearArcY - apexY) * 0.38);

  const swingArcPathD = `M ${String(Math.round(arcStartX))} ${String(Math.round(frontArcY))} C ${String(c1X)} ${String(c1Y)}, ${String(c2X)} ${String(Math.round(apexY))}, ${String(Math.round(apexX))} ${String(Math.round(apexY))} C ${String(c3X)} ${String(Math.round(apexY))}, ${String(c4X)} ${String(c4Y)}, ${String(Math.round(arcEndX))} ${String(Math.round(rearArcY))}`;
  const swingBandFillD = `${swingArcPathD} L ${String(Math.round(stanceCenterX + 120))} ${String(Math.round(footY - golferH * 0.46))} L ${String(Math.round(ballSideX))} ${String(Math.round(footY - 30))} Z`;

  // Build unit-aware Side View callout pills positioned away from the ceiling projector mount & chassis
  const projLensX = sideView.projectorLensPoint.xMm;
  const coneMidX = Math.round(optics.screenPlaneYMm + (projLensX - optics.screenPlaneYMm) * 0.42);
  const ceilingBadgeX = Math.min(room.depthMm - 360, Math.max(projLensX + 620, apexX + 220));

  const sideCallouts: BlueprintCallout[] = [
    {
      id: "side-ceiling",
      xRatio: (sidePadMm + ceilingBadgeX) / sideVbWidth,
      yRatio: (sidePadMm + Math.max(310, apexY + 210)) / sideVbHeight,
      text: compact
        ? `Driver ${formatSignedClearance(swing.driverMarginMm, unitSystem)}`
        : `Net Ceiling ${formatBlueprintDimension(swing.effectiveCeilingMm, unitSystem)} (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`,
      status: swing.ceilingStatus,
    },
    {
      id: "side-throw",
      xRatio: (sidePadMm + coneMidX) / sideVbWidth,
      yRatio: (sidePadMm + Math.round(room.ceilingMm * 0.36)) / sideVbHeight,
      text: `Throw ${formatBlueprintDimension(optics.throwMinMm, unitSystem)}–${formatBlueprintDimension(optics.throwMaxMm, unitSystem)}`,
      status: !optics.throwFitsRoomDepth ? "danger" : "optics",
    },
  ];

  if (sideView.wedgeTrajectory.hitsProjector) {
    sideCallouts.push({
      id: "side-wedge-risk",
      xRatio: (sidePadMm + Math.round((ballSideX + projLensX) / 2)) / sideVbWidth,
      yRatio: (sidePadMm + Math.round(room.ceilingMm * 0.34)) / sideVbHeight,
      text: `${String(sideView.wedgeTrajectory.launchAngleDeg)}° Wedge Projector Risk`,
      status: "warn",
    });
  }

  if (sideView.shadowZone !== null) {
    sideCallouts.push({
      id: "side-shadow",
      xRatio: (sidePadMm + (optics.screenPlaneYMm + optics.ballYMm) * 0.5) / sideVbWidth,
      yRatio: (sidePadMm + room.ceilingMm * 0.78) / sideVbHeight,
      text: optics.shadowStatus === "danger" ? "Shadow Hazard" : "Use Horizontal Lens Shift",
      status: optics.shadowStatus,
    });
  }

  for (const obs of sideView.obstacleShapes) {
    // Shift overhead opener callout toward rear half of motor rail so it never covers the ceiling projector mount
    const obsAnchorX =
      obs.kind === "overhead_garage_opener"
        ? Math.min(room.depthMm - 320, Math.max(projLensX + 680, obs.rect.xMm + Math.round(obs.rect.widthMm * 0.72)))
        : obs.rect.xMm + Math.round(obs.rect.widthMm / 2);
    sideCallouts.push({
      id: `side-obs-${obs.kind}`,
      xRatio: (sidePadMm + obsAnchorX) / sideVbWidth,
      yRatio: (sidePadMm + Math.max(150, obs.rect.heightMm * 0.55)) / sideVbHeight,
      text: obs.label,
      status: obs.severity,
    });
  }

  const offsetIsDanger = swing.lateralStatus === "danger";
  const wedgeStart = sideView.wedgeTrajectory.startPoint;
  const wedgeEnd = sideView.wedgeTrajectory.endPoint;
  const wedgeMidX = Math.round(wedgeStart.xMm * 0.74 + wedgeEnd.xMm * 0.26);
  const wedgeMidY = Math.round(wedgeStart.yMm * 0.74 + wedgeEnd.yMm * 0.26);
  const projTopVertex = topView.projectorCone.points[0] ?? {
    xMm: swing.usableCenterXMm,
    yMm: optics.screenPlaneYMm + optics.recommendedMountThrowMm,
  };

  return (
    <div role="region" aria-label={ariaLabel} className={cn("flex flex-col gap-3", className)}>
      {/* Shared SVG pattern, gradient & marker definitions */}
      <svg width="0" height="0" className="sr-only" aria-hidden="true" focusable="false">
        <defs>
          {/* Architectural structural wall diagonal section hatch */}
          <pattern id={wallHatchId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="var(--secondary)" fillOpacity="0.65" />
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--foreground)" strokeOpacity="0.24" strokeWidth="1.25" />
          </pattern>

          {/* Neutral 45-degree diagonal hatch for rear safety air buffer */}
          <pattern
            id={bufferHatchId}
            width="10"
            height="10"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="10"
              stroke="var(--muted-foreground)"
              strokeOpacity="0.28"
              strokeWidth="1.5"
            />
          </pattern>

          {/* 45-degree red diagonal hatch for collisions, motor conflicts & shadow hazards */}
          <pattern id={dangerHatchId} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill="var(--status-danger-bg)" fillOpacity="0.55" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="9"
              stroke="var(--status-danger-stroke)"
              strokeOpacity="0.65"
              strokeWidth="2"
            />
          </pattern>

          {/* 45-degree amber hatch for tight caution zones */}
          <pattern id={warnHatchId} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="10" height="10" fill="var(--status-warn-bg)" fillOpacity="0.45" />
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="10"
              stroke="var(--status-warn-stroke)"
              strokeOpacity="0.5"
              strokeWidth="1.5"
            />
          </pattern>

          {/* Optical throw cone gradient from projector lens toward impact screen */}
          <linearGradient id={coneGradSideId} x1="100%" y1="0%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="var(--optics-stroke)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--optics-stroke)" stopOpacity="0.08" />
          </linearGradient>

          {/* Directional arrowheads */}
          <marker
            id={offsetWarnArrowId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-warn-stroke)" />
          </marker>
          <marker
            id={offsetDangerArrowId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-danger-stroke)" />
          </marker>
          <marker
            id={wedgeSafeArrowId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--brand)" />
          </marker>
          <marker
            id={wedgeWarnArrowId}
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="5.5"
            markerHeight="5.5"
            orient="auto"
          >
            <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-warn-stroke)" />
          </marker>
        </defs>
      </svg>

      {/* Dual-View Grid: Side-by-side on desktop (>=768px), stacked on mobile */}
      <div className={cn("grid grid-cols-1 gap-3", compact ? "sm:grid-cols-2" : "md:grid-cols-2 md:gap-4")}>
        {/* 1. TOP VIEW (Overhead Plan) */}
        <div className="flex flex-col rounded-xl border border-border bg-card p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs leading-4 font-semibold tracking-wide text-foreground uppercase">
              Top View (Plan)
            </span>
            <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
              {formatBlueprintDimension(room.widthMm, unitSystem)} W ×{" "}
              {formatBlueprintDimension(room.depthMm, unitSystem)} D
            </span>
          </div>

          <div
            className={cn(
              "relative flex w-full items-center justify-center overflow-hidden rounded-none bg-card",
              compact ? "h-[210px]" : "h-[310px] sm:h-[340px]",
            )}
          >
            <svg
              role="img"
              aria-label={`Top view plan: ${formatBlueprintDimension(room.widthMm, unitSystem)} wide by ${formatBlueprintDimension(room.depthMm, unitSystem)} deep`}
              viewBox={`${String(-topPadMm)} ${String(-topPadMm)} ${String(topVbWidth)} ${String(topVbHeight)}`}
              className="h-full w-full select-none"
            >
              <defs>
                <clipPath id={topClipId}>
                  <rect x={0} y={0} width={Math.max(0, room.widthMm)} height={Math.max(0, room.depthMm)} />
                </clipPath>
              </defs>

              {/* Architectural double-line hatched structural wall collar */}
              <path
                fillRule="evenodd"
                d={`M ${String(-topWallMm)} ${String(-topWallMm)} H ${String(room.widthMm + topWallMm)} V ${String(room.depthMm + topWallMm)} H ${String(-topWallMm)} Z M 0 0 V ${String(room.depthMm)} H ${String(room.widthMm)} V 0 Z`}
                fill={`url(#${wallHatchId})`}
                stroke="var(--foreground)"
                strokeOpacity={0.45}
                strokeWidth={1.25}
                vectorEffect="non-scaling-stroke"
              />

              {/* Scale grid inside room walls (1 ft imperial / 0.5 m metric) */}
              <g clipPath={`url(#${topClipId})`}>
                {topXTicks.map((tick) => (
                  <line
                    key={`tx-${String(tick.positionMm)}`}
                    x1={tick.positionMm}
                    y1={0}
                    x2={tick.positionMm}
                    y2={room.depthMm}
                    stroke="var(--blueprint-grid)"
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {topYTicks.map((tick) => (
                  <line
                    key={`ty-${String(tick.positionMm)}`}
                    x1={0}
                    y1={tick.positionMm}
                    x2={room.widthMm}
                    y2={tick.positionMm}
                    stroke="var(--blueprint-grid)"
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {/* Rear safety air buffer behind impact screen */}
                <rect
                  x={topView.rearBufferZone.xMm}
                  y={topView.rearBufferZone.yMm}
                  width={Math.max(0, topView.rearBufferZone.widthMm)}
                  height={Math.max(0, topView.rearBufferZone.heightMm)}
                  fill={`url(#${bufferHatchId})`}
                />

                {/* Side door / window reserved clearance zones */}
                {topView.sideClearanceZones.map((zone, idx) => (
                  <rect
                    key={`side-clear-${String(idx)}`}
                    x={zone.xMm}
                    y={zone.yMm}
                    width={Math.max(0, zone.widthMm)}
                    height={Math.max(0, zone.heightMm)}
                    fill={`url(#${warnHatchId})`}
                    stroke="var(--status-warn-stroke)"
                    strokeDasharray="4 4"
                    strokeWidth={1.25}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {/* Projector optical light cone */}
                <polygon
                  points={pointsToSvgString(topView.projectorCone.points)}
                  fill="var(--optics-bg)"
                  stroke="var(--optics-stroke)"
                  strokeWidth={1.35}
                  strokeOpacity={0.8}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Enclosure outer metal frame & side barrier walls */}
                <rect
                  x={topView.enclosureOuterRect.xMm}
                  y={topView.enclosureOuterRect.yMm}
                  width={Math.max(0, topView.enclosureOuterRect.widthMm)}
                  height={Math.max(0, topView.enclosureOuterRect.heightMm)}
                  fill="var(--secondary)"
                  fillOpacity={0.32}
                  stroke="var(--foreground)"
                  strokeOpacity={0.55}
                  strokeWidth={1.75}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Viewable impact screen line */}
                <line
                  x1={topView.screenLine.x1Mm}
                  y1={topView.screenLine.y1Mm}
                  x2={topView.screenLine.x2Mm}
                  y2={topView.screenLine.y2Mm}
                  stroke="var(--brand)"
                  strokeWidth={4.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Usable bay centerline reference */}
                <line
                  x1={topView.screenCenterPoint.xMm}
                  y1={topView.screenLine.y1Mm}
                  x2={topView.screenCenterPoint.xMm}
                  y2={room.depthMm}
                  stroke="var(--input)"
                  strokeDasharray="4 4"
                  strokeWidth={1.1}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Driver swing safety envelope (Dual-encoded: solid green / dashed amber / 45-deg red hatch) */}
                <ellipse
                  cx={topView.swingEnvelope.centerXMm}
                  cy={topView.swingEnvelope.centerYMm}
                  rx={Math.max(0, topView.swingEnvelope.radiusXMm)}
                  ry={Math.max(0, topView.swingEnvelope.radiusYMm)}
                  fill={
                    topView.swingEnvelope.status === "danger"
                      ? `url(#${dangerHatchId})`
                      : topView.swingEnvelope.status === "warn"
                        ? "var(--status-warn-bg)"
                        : "var(--status-safe-bg)"
                  }
                  fillOpacity={topView.swingEnvelope.status === "danger" ? 0.85 : 0.36}
                  stroke={statusStrokeVar(topView.swingEnvelope.status)}
                  strokeWidth={2}
                  strokeDasharray={topView.swingEnvelope.status === "warn" ? "6 4" : undefined}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Two-tone turf hitting mat (stance turf + replaceable hitting strip) */}
                <rect
                  x={topView.hittingMatRect.xMm}
                  y={topView.hittingMatRect.yMm}
                  width={Math.max(0, topView.hittingMatRect.widthMm)}
                  height={Math.max(0, topView.hittingMatRect.heightMm)}
                  rx={45}
                  fill="var(--status-safe-bg)"
                  fillOpacity={0.78}
                  stroke="var(--status-safe-stroke)"
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
                {topView.hittingMatRect.widthMm >= 650 && (
                  <rect
                    x={Math.max(
                      topView.hittingMatRect.xMm + 40,
                      Math.min(
                        topView.hittingMatRect.xMm + topView.hittingMatRect.widthMm - 320,
                        topView.hittingBallPoint.xMm - 140,
                      ),
                    )}
                    y={topView.hittingMatRect.yMm + 70}
                    width={280}
                    height={Math.max(120, topView.hittingMatRect.heightMm - 140)}
                    rx={26}
                    fill="var(--brand)"
                    fillOpacity={0.18}
                    stroke="var(--status-safe-stroke)"
                    strokeOpacity={0.55}
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                  />
                )}

                {/* Proportional Top-Down Architectural Golfer Silhouette */}
                <TopViewGolferSilhouette
                  ballX={topView.hittingBallPoint.xMm}
                  ballY={topView.hittingBallPoint.yMm}
                  roomWidthMm={room.widthMm}
                  handedness={room.handedness}
                />

                {/* Projector ceiling mount zone + top-down projector chassis icon */}
                <rect
                  x={topView.projectorMountZone.rect.xMm}
                  y={topView.projectorMountZone.rect.yMm}
                  width={Math.max(0, topView.projectorMountZone.rect.widthMm)}
                  height={Math.max(0, topView.projectorMountZone.rect.heightMm)}
                  rx={30}
                  fill={
                    topView.projectorMountZone.status === "danger"
                      ? `url(#${dangerHatchId})`
                      : topView.projectorMountZone.status === "warn"
                        ? `url(#${warnHatchId})`
                        : "var(--optics-bg)"
                  }
                  stroke={
                    topView.projectorMountZone.status === "safe"
                      ? "var(--optics-stroke)"
                      : statusStrokeVar(topView.projectorMountZone.status)
                  }
                  strokeDasharray="3 3"
                  strokeWidth={1.4}
                  vectorEffect="non-scaling-stroke"
                />
                <g aria-hidden="true">
                  <rect
                    x={projTopVertex.xMm - 140}
                    y={projTopVertex.yMm - 95}
                    width={280}
                    height={190}
                    rx={26}
                    fill="var(--card)"
                    stroke="var(--optics-stroke)"
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={projTopVertex.xMm - 42}
                    y={projTopVertex.yMm - 118}
                    width={84}
                    height={30}
                    rx={8}
                    fill="var(--optics-stroke)"
                  />
                </g>

                {/* Launch monitor placement zone */}
                <rect
                  x={topView.launchMonitorZone.rect.xMm}
                  y={topView.launchMonitorZone.rect.yMm}
                  width={Math.max(0, topView.launchMonitorZone.rect.widthMm)}
                  height={Math.max(0, topView.launchMonitorZone.rect.heightMm)}
                  rx={30}
                  fill={
                    topView.launchMonitorZone.status === "danger"
                      ? `url(#${dangerHatchId})`
                      : topView.launchMonitorZone.status === "warn"
                        ? `url(#${warnHatchId})`
                        : "var(--card)"
                  }
                  stroke={statusStrokeVar(topView.launchMonitorZone.status)}
                  strokeDasharray={topView.launchMonitorZone.status === "warn" ? "4 4" : undefined}
                  strokeWidth={1.75}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Overhead obstacles (garage opener motor / low beam) with 45-degree red hatch */}
                {topView.obstacleShapes.map((obs, idx) => (
                  <rect
                    key={`top-obs-rect-${String(idx)}`}
                    x={obs.rect.xMm}
                    y={obs.rect.yMm}
                    width={Math.max(0, obs.rect.widthMm)}
                    height={Math.max(0, obs.rect.heightMm)}
                    fill={obs.severity === "danger" ? `url(#${dangerHatchId})` : `url(#${warnHatchId})`}
                    stroke={statusStrokeVar(obs.severity)}
                    strokeWidth={2}
                    strokeDasharray={obs.severity === "warn" ? "4 4" : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {/* Narrow-room hitting offset dashed arrow */}
                {topView.hittingOffsetArrow !== null && (
                  <g>
                    <circle
                      cx={topView.hittingOffsetArrow.fromXMm}
                      cy={topView.hittingOffsetArrow.yMm}
                      r={Math.max(36, Math.round(room.widthMm * 0.012))}
                      fill="var(--card)"
                      stroke="var(--muted-foreground)"
                      strokeWidth={1.5}
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={topView.hittingOffsetArrow.fromXMm}
                      y1={topView.hittingOffsetArrow.yMm}
                      x2={topView.hittingOffsetArrow.toXMm}
                      y2={topView.hittingOffsetArrow.yMm}
                      stroke={offsetIsDanger ? "var(--status-danger-stroke)" : "var(--status-warn-stroke)"}
                      strokeWidth={2.25}
                      strokeDasharray="4 4"
                      markerEnd={`url(#${offsetIsDanger ? offsetDangerArrowId : offsetWarnArrowId})`}
                      vectorEffect="non-scaling-stroke"
                    />
                  </g>
                )}

                {/* Golf ball hitting point */}
                <circle
                  cx={topView.hittingBallPoint.xMm}
                  cy={topView.hittingBallPoint.yMm}
                  r={Math.max(46, Math.round(room.widthMm * 0.015))}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={2.5}
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Inner crisp room wall perimeter */}
              <rect
                x={0}
                y={0}
                width={Math.max(0, room.widthMm)}
                height={Math.max(0, room.depthMm)}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={2.5}
                vectorEffect="non-scaling-stroke"
              />

              {/* Outer ruler tick labels positioned cleanly outside the hatched wall collar */}
              {!compact &&
                topXTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`tx-lbl-${String(tick.positionMm)}`}
                      x={tick.positionMm}
                      y={-(topWallMm + Math.round((topPadMm - topWallMm) * 0.34))}
                      textAnchor="middle"
                      fill="var(--muted-foreground)"
                      fontSize={topFontMm}
                      className="tabular-nums"
                    >
                      {tick.label}
                    </text>
                  ))}
              {!compact &&
                topYTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`ty-lbl-${String(tick.positionMm)}`}
                      x={-(topWallMm + Math.round((topPadMm - topWallMm) * 0.24))}
                      y={tick.positionMm + Math.round(topFontMm * 0.34)}
                      textAnchor="end"
                      fill="var(--muted-foreground)"
                      fontSize={topFontMm}
                      className="tabular-nums"
                    >
                      {tick.label}
                    </text>
                  ))}
            </svg>

            <SvgCalloutOverlay callouts={topCallouts} compact={compact} />
          </div>
        </div>

        {/* 2. SIDE VIEW (Elevation & Light Cone) */}
        <div className="flex flex-col rounded-xl border border-border bg-card p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs leading-4 font-semibold tracking-wide text-foreground uppercase">
              Side View (Elevation)
            </span>
            <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
              {formatBlueprintDimension(room.depthMm, unitSystem)} D ×{" "}
              {formatBlueprintDimension(room.ceilingMm, unitSystem)} H
            </span>
          </div>

          <div
            className={cn(
              "relative flex w-full items-center justify-center overflow-hidden rounded-none bg-card",
              compact ? "h-[210px]" : "h-[310px] sm:h-[340px]",
            )}
          >
            <svg
              role="img"
              aria-label={`Side view elevation: ${formatBlueprintDimension(room.depthMm, unitSystem)} deep by ${formatBlueprintDimension(room.ceilingMm, unitSystem)} ceiling height`}
              viewBox={`${String(-sidePadMm)} ${String(-sidePadMm)} ${String(sideVbWidth)} ${String(sideVbHeight)}`}
              className="h-full w-full select-none"
            >
              <defs>
                <clipPath id={sideClipId}>
                  <rect x={0} y={0} width={Math.max(0, room.depthMm)} height={Math.max(0, room.ceilingMm)} />
                </clipPath>
              </defs>

              {/* Architectural double-line hatched ceiling, floor & wall slab collar */}
              <path
                fillRule="evenodd"
                d={`M ${String(-sideWallMm)} ${String(-sideWallMm)} H ${String(room.depthMm + sideWallMm)} V ${String(room.ceilingMm + sideWallMm)} H ${String(-sideWallMm)} Z M 0 0 V ${String(room.ceilingMm)} H ${String(room.depthMm)} V 0 Z`}
                fill={`url(#${wallHatchId})`}
                stroke="var(--foreground)"
                strokeOpacity={0.45}
                strokeWidth={1.25}
                vectorEffect="non-scaling-stroke"
              />

              <g clipPath={`url(#${sideClipId})`}>
                {/* Scale grid */}
                {sideXTicks.map((tick) => (
                  <line
                    key={`sx-${String(tick.positionMm)}`}
                    x1={tick.positionMm}
                    y1={0}
                    x2={tick.positionMm}
                    y2={room.ceilingMm}
                    stroke="var(--blueprint-grid)"
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {sideYTicks.map((tick) => (
                  <line
                    key={`sy-${String(tick.positionMm)}`}
                    x1={0}
                    y1={room.ceilingMm - tick.positionMm}
                    x2={room.depthMm}
                    y2={room.ceilingMm - tick.positionMm}
                    stroke="var(--blueprint-grid)"
                    strokeWidth={tick.isMajor ? 1.5 : 1}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {/* Rear safety buffer */}
                <rect
                  x={sideView.rearBufferZone.xMm}
                  y={sideView.rearBufferZone.yMm}
                  width={Math.max(0, sideView.rearBufferZone.widthMm)}
                  height={Math.max(0, sideView.rearBufferZone.heightMm)}
                  fill={`url(#${bufferHatchId})`}
                />

                {/* Enclosure canopy side profile */}
                <rect
                  x={sideView.enclosureOuterRect.xMm}
                  y={sideView.enclosureOuterRect.yMm}
                  width={Math.max(0, sideView.enclosureOuterRect.widthMm)}
                  height={Math.max(0, sideView.enclosureOuterRect.heightMm)}
                  fill="var(--secondary)"
                  fillOpacity={0.36}
                  stroke="var(--foreground)"
                  strokeOpacity={0.55}
                  strokeWidth={1.75}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Projector optical light cone */}
                <polygon
                  points={pointsToSvgString(sideView.projectorCone.points)}
                  fill={`url(#${coneGradSideId})`}
                  stroke="var(--optics-stroke)"
                  strokeWidth={1.5}
                  strokeOpacity={0.85}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Shadow zone (45-deg red hatch for hard shadow, amber hatch when lens shift resolves it) */}
                {sideView.shadowZone !== null && (
                  <polygon
                    points={pointsToSvgString(sideView.shadowZone.points)}
                    fill={optics.shadowStatus === "danger" ? `url(#${dangerHatchId})` : `url(#${warnHatchId})`}
                    stroke={statusStrokeVar(optics.shadowStatus)}
                    strokeWidth={1.75}
                    strokeDasharray="4 3"
                    vectorEffect="non-scaling-stroke"
                  />
                )}

                {/* Ceiling collision band when driver required height exceeds effective ceiling */}
                {!swing.canSwingDriver && collisionBandWidthMm > 0 && (
                  <rect
                    x={Math.round(arcStartX)}
                    y={0}
                    width={collisionBandWidthMm}
                    height={Math.min(420, Math.max(140, Math.abs(swing.driverMarginMm) + 120))}
                    fill={`url(#${dangerHatchId})`}
                    stroke="var(--status-danger-stroke)"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                  />
                )}

                {/* Viewable impact screen vertical surface */}
                <line
                  x1={sideView.screenLine.x1Mm}
                  y1={sideView.screenLine.y1Mm}
                  x2={sideView.screenLine.x2Mm}
                  y2={sideView.screenLine.y2Mm}
                  stroke="var(--brand)"
                  strokeWidth={4.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Hitting mat thickness on floor */}
                <rect
                  x={sideView.hittingMatRect.xMm}
                  y={sideView.hittingMatRect.yMm}
                  width={Math.max(0, sideView.hittingMatRect.widthMm)}
                  height={Math.max(45, sideView.hittingMatRect.heightMm)}
                  rx={14}
                  fill="var(--status-safe-stroke)"
                  fillOpacity={0.82}
                />

                {/* Overhead obstacles (garage opener motor / low beam) */}
                {sideView.obstacleShapes.map((obs, idx) => (
                  <rect
                    key={`side-obs-rect-${String(idx)}`}
                    x={obs.rect.xMm}
                    y={obs.rect.yMm}
                    width={Math.max(0, obs.rect.widthMm)}
                    height={Math.max(0, obs.rect.heightMm)}
                    fill={obs.severity === "danger" ? `url(#${dangerHatchId})` : `url(#${warnHatchId})`}
                    stroke={statusStrokeVar(obs.severity)}
                    strokeWidth={2}
                    strokeDasharray={obs.severity === "warn" ? "4 4" : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}

                {/* 55-degree high-lofted lob wedge launch trajectory ray */}
                {wedgeStart.xMm > wedgeEnd.xMm + 120 && (
                  <g aria-hidden="true">
                    <line
                      x1={wedgeStart.xMm}
                      y1={wedgeStart.yMm}
                      x2={wedgeEnd.xMm}
                      y2={wedgeEnd.yMm}
                      stroke={sideView.wedgeTrajectory.hitsProjector ? "var(--status-warn-stroke)" : "var(--brand)"}
                      strokeWidth={1.75}
                      strokeDasharray="6 4"
                      strokeOpacity={0.88}
                      markerEnd={`url(#${sideView.wedgeTrajectory.hitsProjector ? wedgeWarnArrowId : wedgeSafeArrowId})`}
                      vectorEffect="non-scaling-stroke"
                    />
                    {/* 55° launch angle arc indicator at ball */}
                    <path
                      d={`M ${String(wedgeStart.xMm - 260)} ${String(wedgeStart.yMm)} A 260 260 0 0 1 ${String(wedgeStart.xMm - 149)} ${String(wedgeStart.yMm - 213)}`}
                      fill="none"
                      stroke={sideView.wedgeTrajectory.hitsProjector ? "var(--status-warn-stroke)" : "var(--brand)"}
                      strokeOpacity={0.65}
                      strokeWidth={1.25}
                      vectorEffect="non-scaling-stroke"
                    />
                    {!compact && (
                      <text
                        x={wedgeMidX - 35}
                        y={Math.min(room.ceilingMm - 260, Math.max(260, wedgeMidY + 45))}
                        textAnchor="end"
                        fill={sideView.wedgeTrajectory.hitsProjector ? "var(--status-warn-fg)" : "var(--brand)"}
                        fontSize={Math.round(sideFontMm * 0.9)}
                        fontWeight={600}
                        className="tabular-nums"
                      >
                        {String(sideView.wedgeTrajectory.launchAngleDeg)}° Wedge
                      </text>
                    )}
                  </g>
                )}

                {/* Asymmetric biomechanical driver swing clearance envelope */}
                <path d={swingBandFillD} fill={statusBgVar(sideView.swingArc.status)} fillOpacity={0.22} />
                <path
                  d={swingArcPathD}
                  fill="none"
                  stroke={statusStrokeVar(sideView.swingArc.status)}
                  strokeWidth={2.25}
                  strokeDasharray={sideView.swingArc.status === "safe" ? undefined : "5 4"}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Proportional Architectural Golfer Silhouette (replaces stickman) */}
                <SideViewGolferSilhouette stanceCenterX={stanceCenterX} headTopY={headTopY} footY={footY} />

                {/* Projector ceiling mount zone + flush ceiling bracket & projector chassis */}
                <rect
                  x={sideView.projectorMountZone.rect.xMm}
                  y={sideView.projectorMountZone.rect.yMm}
                  width={Math.max(0, sideView.projectorMountZone.rect.widthMm)}
                  height={Math.max(0, sideView.projectorMountZone.rect.heightMm)}
                  fill={
                    sideView.projectorMountZone.status === "danger"
                      ? `url(#${dangerHatchId})`
                      : sideView.projectorMountZone.status === "warn"
                        ? `url(#${warnHatchId})`
                        : "var(--optics-bg)"
                  }
                  fillOpacity={0.5}
                  stroke={
                    sideView.projectorMountZone.status === "safe"
                      ? "var(--optics-stroke)"
                      : statusStrokeVar(sideView.projectorMountZone.status)
                  }
                  strokeDasharray="3 3"
                  strokeWidth={1.25}
                  vectorEffect="non-scaling-stroke"
                />
                <SideViewProjectorUnit
                  lensX={sideView.projectorLensPoint.xMm}
                  lensY={sideView.projectorLensPoint.yMm}
                />

                {/* Golf ball on mat */}
                <circle
                  cx={ballSideX}
                  cy={footY - 28}
                  r={34}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={2.2}
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Inner crisp room perimeter (ceiling, floor, front & rear walls) */}
              <rect
                x={0}
                y={0}
                width={Math.max(0, room.depthMm)}
                height={Math.max(0, room.ceilingMm)}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={2.5}
                vectorEffect="non-scaling-stroke"
              />

              {/* Outer ruler tick labels positioned cleanly outside the hatched slab collar */}
              {!compact &&
                sideXTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`sx-lbl-${String(tick.positionMm)}`}
                      x={tick.positionMm}
                      y={room.ceilingMm + sideWallMm + Math.round((sidePadMm - sideWallMm) * 0.68)}
                      textAnchor="middle"
                      fill="var(--muted-foreground)"
                      fontSize={sideFontMm}
                      className="tabular-nums"
                    >
                      {tick.label}
                    </text>
                  ))}
              {!compact &&
                sideYTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`sy-lbl-${String(tick.positionMm)}`}
                      x={-(sideWallMm + Math.round((sidePadMm - sideWallMm) * 0.22))}
                      y={room.ceilingMm - tick.positionMm + Math.round(sideFontMm * 0.34)}
                      textAnchor="end"
                      fill="var(--muted-foreground)"
                      fontSize={sideFontMm}
                      className="tabular-nums"
                    >
                      {tick.label}
                    </text>
                  ))}
            </svg>

            <SvgCalloutOverlay callouts={sideCallouts} compact={compact} />
          </div>
        </div>
      </div>

      {/* Dual-encoded visual legend (including 55° Wedge Trajectory & 45-deg red hatch swatch) */}
      {showLegend && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs leading-4 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />
            <span className="inline-block h-0.5 w-4 bg-status-safe-stroke" aria-hidden="true" />
            <span>Safe Swing Envelope</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="size-3.5 text-status-warn-fg" aria-hidden="true" />
            <span className="inline-block w-4 border-t-2 border-dashed border-status-warn-stroke" aria-hidden="true" />
            <span>Offset / Tight Margin</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <XCircle className="size-3.5 text-status-danger-fg" aria-hidden="true" />
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="shrink-0">
              <rect
                x="1"
                y="1"
                width="12"
                height="12"
                fill={`url(#${dangerHatchId})`}
                stroke="var(--status-danger-stroke)"
                strokeWidth="1.25"
              />
            </svg>
            <span>Collision / Shadow Hazard</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block size-3 rounded-xs border border-optics-stroke bg-optics-bg"
              aria-hidden="true"
            />
            <span>Projector Throw Cone</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-4 border-t-2 border-dashed border-brand" aria-hidden="true" />
            <span>55° Wedge Trajectory</span>
          </span>
          <span className="ml-auto text-[11px] leading-[14px] tabular-nums">
            Grid: {unitSystem === "metric" ? "0.5 m" : "1 ft"}
          </span>
        </div>
      )}
    </div>
  );
}
