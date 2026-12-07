"use client";

import { useId } from "react";
import { AlertTriangle, Check, XCircle } from "lucide-react";
import type { UnitSystem } from "@golfsim/catalog";
import type { BlueprintPoint, RoomEvaluationResult, SafetyStatus } from "@golfsim/sim-core";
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

export function RoomBlueprintSvg({
  evaluation,
  unitSystem,
  compact = false,
  showLegend = true,
  className,
}: RoomBlueprintSvgProps) {
  const rawId = useId().replace(/:/g, "");
  const bufferHatchId = `bp-buffer-${rawId}`;
  const dangerHatchId = `bp-danger-${rawId}`;
  const warnHatchId = `bp-warn-${rawId}`;
  const offsetWarnArrowId = `bp-arrow-warn-${rawId}`;
  const offsetDangerArrowId = `bp-arrow-danger-${rawId}`;
  const topClipId = `bp-top-clip-${rawId}`;
  const sideClipId = `bp-side-clip-${rawId}`;

  const { room, swing, optics, blueprint } = evaluation;
  const { topView, sideView } = blueprint;

  const ariaLabel = buildBlueprintAriaLabel(evaluation, unitSystem);

  // Top View padding & grid ticks (x: 0..widthMm, y: 0..depthMm)
  const topPadMm = Math.round(Math.max(room.widthMm, room.depthMm) * 0.08);
  const topVbWidth = room.widthMm + topPadMm * 2;
  const topVbHeight = room.depthMm + topPadMm * 2;
  const topXTicks = computeGridLines(room.widthMm, unitSystem);
  const topYTicks = computeGridLines(room.depthMm, unitSystem);
  const topFontMm = Math.max(110, Math.round(Math.max(room.widthMm, room.depthMm) * 0.028));

  // Side View padding & grid ticks (x: 0..depthMm, y: 0..ceilingMm)
  const sidePadMm = Math.round(Math.max(room.depthMm, room.ceilingMm) * 0.08);
  const sideVbWidth = room.depthMm + sidePadMm * 2;
  const sideVbHeight = room.ceilingMm + sidePadMm * 2;
  const sideXTicks = computeGridLines(room.depthMm, unitSystem);
  const sideYTicks = computeGridLines(room.ceilingMm, unitSystem);
  const sideFontMm = Math.max(95, Math.round(Math.max(room.depthMm, room.ceilingMm) * 0.032));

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
      yRatio: (topPadMm + (optics.screenPlaneYMm + optics.ballYMm) * 0.48) / topVbHeight,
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
      yRatio: (topPadMm + Math.min(room.depthMm - 220, optics.ballYMm + 420)) / topVbHeight,
      text: `Offset ${formatBlueprintSmallLength(topView.hittingOffsetArrow.offsetMm, unitSystem, 0)} ${dirLabel}`,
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
      yRatio: (topPadMm + obs.rect.yMm + obs.rect.heightMm / 2) / topVbHeight,
      text: obs.label,
      status: obs.severity,
    });
  }

  // Build unit-aware Side View callout pills
  const sideCallouts: BlueprintCallout[] = [
    {
      id: "side-ceiling",
      xRatio: (sidePadMm + optics.ballYMm) / sideVbWidth,
      yRatio: (sidePadMm + Math.max(200, sideView.swingArc.peakYMm + 130)) / sideVbHeight,
      text: compact
        ? `Driver ${formatSignedClearance(swing.driverMarginMm, unitSystem)}`
        : `Net Ceiling ${formatBlueprintDimension(swing.effectiveCeilingMm, unitSystem)} (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`,
      status: swing.ceilingStatus,
    },
    {
      id: "side-throw",
      xRatio: (sidePadMm + sideView.projectorLensPoint.xMm) / sideVbWidth,
      yRatio: (sidePadMm + Math.min(room.ceilingMm - 320, sideView.projectorLensPoint.yMm + 260)) / sideVbHeight,
      text: `Throw ${formatBlueprintDimension(optics.throwMinMm, unitSystem)}–${formatBlueprintDimension(optics.throwMaxMm, unitSystem)}`,
      status: !optics.throwFitsRoomDepth ? "danger" : "optics",
    },
  ];

  if (sideView.shadowZone !== null) {
    sideCallouts.push({
      id: "side-shadow",
      xRatio: (sidePadMm + (optics.screenPlaneYMm + optics.ballYMm) * 0.5) / sideVbWidth,
      yRatio: (sidePadMm + room.ceilingMm * 0.76) / sideVbHeight,
      text: optics.shadowStatus === "danger" ? "Shadow Hazard" : "Use Horizontal Lens Shift",
      status: optics.shadowStatus,
    });
  }

  for (const obs of sideView.obstacleShapes) {
    sideCallouts.push({
      id: `side-obs-${obs.kind}`,
      xRatio: (sidePadMm + obs.rect.xMm + obs.rect.widthMm / 2) / sideVbWidth,
      yRatio: (sidePadMm + Math.max(140, obs.rect.heightMm * 0.55)) / sideVbHeight,
      text: obs.label,
      status: obs.severity,
    });
  }

  // Side-view swing arc path around golfer stance with strict non-negative width protection
  const arcHalfSpanMm = Math.min(1350, Math.round(room.depthMm * 0.24));
  const maxSafeStartMm = Math.max(0, room.depthMm - 80);
  const arcStartX = Math.min(
    maxSafeStartMm,
    Math.max(optics.screenPlaneYMm + 80, sideView.swingArc.centerXMm - arcHalfSpanMm),
  );
  const arcEndX = Math.max(
    arcStartX,
    Math.min(Math.max(arcStartX, room.depthMm - 60), sideView.swingArc.centerXMm + arcHalfSpanMm),
  );
  const collisionBandWidthMm = Math.max(0, Math.round(arcEndX - arcStartX));
  const arcStartY = Math.min(room.ceilingMm - 200, sideView.golferSilhouette.shoulderYMm + 240);
  const controlPeakY = Math.max(-120, 2 * sideView.swingArc.peakYMm - arcStartY);
  const swingArcPathD = `M ${String(Math.round(arcStartX))} ${String(Math.round(arcStartY))} Q ${String(Math.round(sideView.swingArc.centerXMm))} ${String(Math.round(controlPeakY))} ${String(Math.round(arcEndX))} ${String(Math.round(arcStartY))}`;

  // Golfer silhouette coordinates in Side View
  const golferX = sideView.golferSilhouette.xMm;
  const footY = sideView.golferSilhouette.footYMm;
  const headTopY = sideView.golferSilhouette.headTopYMm;
  const golferH = Math.max(600, footY - headTopY);
  const headRadius = Math.round(golferH * 0.068);
  const headCenterY = headTopY + headRadius;
  const neckY = headTopY + headRadius * 2 + 25;
  const hipY = Math.round(footY - golferH * 0.46);
  const handX = Math.max(optics.screenPlaneYMm + 120, golferX - Math.round(golferH * 0.16));
  const handY = Math.round(footY - golferH * 0.48);
  const ballSideX = Math.max(optics.screenPlaneYMm + 80, golferX - Math.round(golferH * 0.24));

  const offsetIsDanger = swing.lateralStatus === "danger";

  return (
    <div role="region" aria-label={ariaLabel} className={cn("flex flex-col gap-3", className)}>
      {/* Shared SVG pattern & marker definitions */}
      <svg width="0" height="0" className="sr-only" aria-hidden="true" focusable="false">
        <defs>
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

          {/* Directional arrowheads for hitting offset indicator (warn & danger) */}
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
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Enclosure outer metal frame footprint */}
                <rect
                  x={topView.enclosureOuterRect.xMm}
                  y={topView.enclosureOuterRect.yMm}
                  width={Math.max(0, topView.enclosureOuterRect.widthMm)}
                  height={Math.max(0, topView.enclosureOuterRect.heightMm)}
                  fill="var(--secondary)"
                  fillOpacity={0.35}
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Viewable impact screen line */}
                <line
                  x1={topView.screenLine.x1Mm}
                  y1={topView.screenLine.y1Mm}
                  x2={topView.screenLine.x2Mm}
                  y2={topView.screenLine.y2Mm}
                  stroke="var(--brand)"
                  strokeWidth={4}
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
                  strokeWidth={1}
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
                  fillOpacity={topView.swingEnvelope.status === "danger" ? 0.85 : 0.35}
                  stroke={statusStrokeVar(topView.swingEnvelope.status)}
                  strokeWidth={2}
                  strokeDasharray={topView.swingEnvelope.status === "warn" ? "6 4" : undefined}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Hitting mat */}
                <rect
                  x={topView.hittingMatRect.xMm}
                  y={topView.hittingMatRect.yMm}
                  width={Math.max(0, topView.hittingMatRect.widthMm)}
                  height={Math.max(0, topView.hittingMatRect.heightMm)}
                  rx={45}
                  fill="var(--status-safe-bg)"
                  fillOpacity={0.65}
                  stroke="var(--status-safe-stroke)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Projector ceiling mount zone */}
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
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />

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
                      r={Math.max(40, Math.round(room.widthMm * 0.013))}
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
                  r={Math.max(55, Math.round(room.widthMm * 0.017))}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={2.5}
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Sharp 0px right-angle room walls */}
              <rect
                x={0}
                y={0}
                width={Math.max(0, room.widthMm)}
                height={Math.max(0, room.depthMm)}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />

              {/* Outer ruler tick labels */}
              {!compact &&
                topXTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`tx-lbl-${String(tick.positionMm)}`}
                      x={tick.positionMm}
                      y={-Math.round(topPadMm * 0.28)}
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
                      x={-Math.round(topPadMm * 0.24)}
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

                {/* Enclosure canopy profile */}
                <rect
                  x={sideView.enclosureOuterRect.xMm}
                  y={sideView.enclosureOuterRect.yMm}
                  width={Math.max(0, sideView.enclosureOuterRect.widthMm)}
                  height={Math.max(0, sideView.enclosureOuterRect.heightMm)}
                  fill="var(--secondary)"
                  fillOpacity={0.38}
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Projector optical light cone */}
                <polygon
                  points={pointsToSvgString(sideView.projectorCone.points)}
                  fill="var(--optics-bg)"
                  stroke="var(--optics-stroke)"
                  strokeWidth={1.5}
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
                  strokeWidth={4}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Hitting mat thickness on floor */}
                <rect
                  x={sideView.hittingMatRect.xMm}
                  y={sideView.hittingMatRect.yMm}
                  width={Math.max(0, sideView.hittingMatRect.widthMm)}
                  height={Math.max(45, sideView.hittingMatRect.heightMm)}
                  fill="var(--status-safe-stroke)"
                  fillOpacity={0.75}
                />

                {/* Projector ceiling mount zone & lens dot */}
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
                  stroke={
                    sideView.projectorMountZone.status === "safe"
                      ? "var(--optics-stroke)"
                      : statusStrokeVar(sideView.projectorMountZone.status)
                  }
                  strokeDasharray="3 3"
                  strokeWidth={1.5}
                  vectorEffect="non-scaling-stroke"
                />
                <circle
                  cx={sideView.projectorLensPoint.xMm}
                  cy={sideView.projectorLensPoint.yMm}
                  r={65}
                  fill="var(--optics-stroke)"
                  stroke="var(--card)"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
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

                {/* Driver swing peak arc */}
                <path
                  d={swingArcPathD}
                  fill="none"
                  stroke={statusStrokeVar(sideView.swingArc.status)}
                  strokeWidth={2.25}
                  strokeDasharray={sideView.swingArc.status === "safe" ? undefined : "5 4"}
                  vectorEffect="non-scaling-stroke"
                />

                {/* Golfer standing architectural silhouette + driver club */}
                <g stroke="var(--foreground)" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round">
                  <circle
                    cx={golferX}
                    cy={headCenterY}
                    r={headRadius}
                    fill="var(--card)"
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* Torso */}
                  <line x1={golferX} y1={neckY} x2={golferX + 35} y2={hipY} vectorEffect="non-scaling-stroke" />
                  {/* Legs */}
                  <line x1={golferX + 35} y1={hipY} x2={golferX - 55} y2={footY} vectorEffect="non-scaling-stroke" />
                  <line x1={golferX + 35} y1={hipY} x2={golferX + 85} y2={footY} vectorEffect="non-scaling-stroke" />
                  {/* Arms & address club shaft */}
                  <line
                    x1={golferX + 10}
                    y1={sideView.golferSilhouette.shoulderYMm}
                    x2={handX}
                    y2={handY}
                    vectorEffect="non-scaling-stroke"
                  />
                  <line
                    x1={handX}
                    y1={handY}
                    x2={ballSideX}
                    y2={footY}
                    stroke="var(--muted-foreground)"
                    strokeWidth={1.75}
                    vectorEffect="non-scaling-stroke"
                  />
                </g>

                {/* Golf ball on mat */}
                <circle
                  cx={ballSideX}
                  cy={footY - 32}
                  r={38}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={2}
                  vectorEffect="non-scaling-stroke"
                />
              </g>

              {/* Sharp 0px room boundary (ceiling, floor, front & rear walls) */}
              <rect
                x={0}
                y={0}
                width={Math.max(0, room.depthMm)}
                height={Math.max(0, room.ceilingMm)}
                fill="none"
                stroke="var(--foreground)"
                strokeWidth={3}
                vectorEffect="non-scaling-stroke"
              />

              {/* Outer ruler tick labels */}
              {!compact &&
                sideXTicks
                  .filter((tick) => tick.label !== null)
                  .map((tick) => (
                    <text
                      key={`sx-lbl-${String(tick.positionMm)}`}
                      x={tick.positionMm}
                      y={room.ceilingMm + Math.round(sidePadMm * 0.68)}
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
                      x={-Math.round(sidePadMm * 0.22)}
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

      {/* Dual-encoded visual legend (including 45-deg red diagonal hatch swatch) */}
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
          <span className="ml-auto text-[11px] leading-[14px] tabular-nums">
            Grid: {unitSystem === "metric" ? "0.5 m" : "1 ft"}
          </span>
        </div>
      )}
    </div>
  );
}
