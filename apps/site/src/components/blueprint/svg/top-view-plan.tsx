import { useId } from "react";
import type { UnitSystem } from "@golfsim/catalog";
import { cn } from "@/lib/utils";
import { formatBlueprintDimension } from "../blueprint-helpers";
import type { BlueprintTopViewScene } from "../scene";
import { BlueprintDefs, createBlueprintSvgIds, statusBgVar, statusStrokeVar } from "./blueprint-defs";
import { SvgCalloutsLayer, SvgRulerTicks, SvgSceneLine, SvgSceneRect, SvgWallCollar } from "./blueprint-primitives";
import { TopViewGolferSvg } from "./golfer-svg";
import { TopViewProjectorSvg } from "./projector-svg";

export interface TopViewPlanSvgProps {
  readonly scene: BlueprintTopViewScene;
  readonly roomWidthMm: number;
  readonly roomDepthMm: number;
  readonly unitSystem: UnitSystem;
  readonly compact: boolean;
}

export function TopViewPlanSvg({ scene, roomWidthMm, roomDepthMm, unitSystem, compact }: TopViewPlanSvgProps) {
  const uid = useId().replace(/:/g, "");
  const ids = createBlueprintSvgIds(`top-${uid}`);
  const conePts = scene.projectorCone.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs leading-4 font-semibold tracking-wide text-foreground uppercase">Top View (Plan)</span>
        <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
          {formatBlueprintDimension(roomWidthMm, unitSystem)} W × {formatBlueprintDimension(roomDepthMm, unitSystem)} D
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
          aria-label={`Top view plan: ${formatBlueprintDimension(roomWidthMm, unitSystem)} wide by ${formatBlueprintDimension(roomDepthMm, unitSystem)} deep`}
          viewBox={`0 0 ${String(scene.viewWidth)} ${String(scene.viewHeight)}`}
          className="h-full w-full select-none"
        >
          <BlueprintDefs ids={ids} roomRect={scene.roomRect} viewWidth={scene.viewWidth} />

          <SvgWallCollar collar={scene.wallCollar} wallHatchId={ids.wallHatchId} />

          <g clipPath={`url(#${ids.roomClipId})`}>
            {scene.gridLines.map((line) => (
              <SvgSceneLine key={line.id} line={line} />
            ))}

            <rect
              x={scene.rearBufferRect.x}
              y={scene.rearBufferRect.y}
              width={Math.max(0, scene.rearBufferRect.width)}
              height={Math.max(0, scene.rearBufferRect.height)}
              fill={`url(#${ids.bufferHatchId})`}
            />

            {scene.bounceBackOverlayRect !== null && (
              <g aria-hidden="true">
                <rect
                  x={scene.bounceBackOverlayRect.x}
                  y={scene.bounceBackOverlayRect.y}
                  width={Math.max(0, scene.bounceBackOverlayRect.width)}
                  height={Math.max(0, scene.bounceBackOverlayRect.height)}
                  fill="var(--status-danger-bg)"
                  fillOpacity={0.14}
                />
                <line
                  x1={scene.bounceBackOverlayRect.x}
                  y1={scene.bounceBackOverlayRect.y + scene.bounceBackOverlayRect.height}
                  x2={scene.bounceBackOverlayRect.x + scene.bounceBackOverlayRect.width}
                  y2={scene.bounceBackOverlayRect.y + scene.bounceBackOverlayRect.height}
                  stroke="var(--status-danger-stroke)"
                  strokeOpacity={0.65}
                  strokeWidth={1.1}
                  strokeDasharray="3 3"
                />
              </g>
            )}

            {scene.sideClearanceRects.map((rectItem) => (
              <SvgSceneRect key={rectItem.id} item={rectItem} ids={ids} />
            ))}

            <polygon
              points={conePts}
              fill="var(--optics-bg)"
              stroke="var(--optics-stroke)"
              strokeWidth={scene.projectorCone.strokeWidth}
              strokeOpacity={scene.projectorCone.strokeOpacity}
            />

            <SvgSceneRect item={scene.enclosureRect} ids={ids} />

            <SvgSceneLine line={scene.screenLine} />
            <SvgSceneLine line={scene.centerline} />

            <ellipse
              cx={scene.swingEnvelope.cx}
              cy={scene.swingEnvelope.cy}
              rx={scene.swingEnvelope.rx}
              ry={scene.swingEnvelope.ry}
              fill={
                scene.swingEnvelope.hatch === "danger"
                  ? `url(#${ids.dangerHatchId})`
                  : statusBgVar(scene.swingEnvelope.fillTone)
              }
              fillOpacity={scene.swingEnvelope.fillOpacity}
              stroke={statusStrokeVar(scene.swingEnvelope.strokeTone)}
              strokeWidth={scene.swingEnvelope.strokeWidth}
              strokeDasharray={scene.swingEnvelope.strokeDash ? scene.swingEnvelope.strokeDash.join(" ") : undefined}
            />

            <SvgSceneRect item={scene.hittingMatRect} ids={ids} />
            {scene.hittingStripRects.map((strip) => (
              <SvgSceneRect key={strip.id} item={strip} ids={ids} />
            ))}
            {scene.hittingZoneRect !== null && <SvgSceneRect item={scene.hittingZoneRect} ids={ids} />}

            {scene.golfers.map((golfer) => (
              <TopViewGolferSvg key={golfer.id} golfer={golfer} />
            ))}

            <SvgSceneRect item={scene.projectorMountZone} ids={ids} />
            <TopViewProjectorSvg unit={scene.projectorUnit} />
            {scene.launchMonitorDistanceLine !== null && <SvgSceneLine line={scene.launchMonitorDistanceLine} />}
            <SvgSceneRect item={scene.launchMonitorZone} ids={ids} />

            {scene.obstacles.map((obs) => (
              <SvgSceneRect key={obs.id} item={obs} ids={ids} />
            ))}

            {scene.offsetArrow !== null && (
              <g aria-hidden="true">
                <circle
                  cx={scene.offsetArrow.originDot.x}
                  cy={scene.offsetArrow.originDot.y}
                  r={scene.offsetArrow.originRadius}
                  fill="var(--card)"
                  stroke="var(--muted-foreground)"
                  strokeWidth={1.4}
                />
                {scene.offsetArrow.segments.map((seg) => (
                  <SvgSceneLine key={seg.id} line={seg} ids={ids} />
                ))}
              </g>
            )}

            {scene.ballMarkers.map((ball) => (
              <g key={ball.id} aria-hidden="true">
                <circle
                  cx={ball.center.x}
                  cy={ball.center.y}
                  r={ball.radius}
                  fill="var(--card)"
                  stroke="var(--foreground)"
                  strokeWidth={2.25}
                />
                {ball.handednessTag !== undefined && ball.tagPos !== undefined && (
                  <text
                    x={ball.tagPos.x}
                    y={ball.tagPos.y}
                    textAnchor="middle"
                    fill="var(--foreground)"
                    fontSize={compact ? 8 : 9}
                    fontWeight={700}
                    className="tabular-nums"
                  >
                    {ball.handednessTag}
                  </text>
                )}
              </g>
            ))}
          </g>

          <rect
            x={scene.roomRect.x}
            y={scene.roomRect.y}
            width={Math.max(0, scene.roomRect.width)}
            height={Math.max(0, scene.roomRect.height)}
            fill="none"
            stroke="var(--foreground)"
            strokeWidth={2.5}
          />

          {!compact && <SvgRulerTicks xTicks={scene.xTicks} yTicks={scene.yTicks} fontSize={scene.tickFontSize} />}
          <SvgCalloutsLayer callouts={scene.callouts} />
        </svg>
      </div>
    </div>
  );
}
