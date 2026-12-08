import { useId } from "react";
import type { UnitSystem } from "@golfsim/catalog";
import { cn } from "@/lib/utils";
import { formatBlueprintDimension } from "../blueprint-helpers";
import type { BlueprintSideViewScene } from "../scene";
import { BlueprintDefs, createBlueprintSvgIds, statusBgVar, statusStrokeVar } from "./blueprint-defs";
import { SvgCalloutsLayer, SvgRulerTicks, SvgSceneLine, SvgSceneRect, SvgWallCollar } from "./blueprint-primitives";
import { SideViewGolferSvg } from "./golfer-svg";
import { SideViewProjectorSvg } from "./projector-svg";

export interface SideViewElevationSvgProps {
  readonly scene: BlueprintSideViewScene;
  readonly roomDepthMm: number;
  readonly roomCeilingMm: number;
  readonly unitSystem: UnitSystem;
  readonly compact: boolean;
}

export function SideViewElevationSvg({
  scene,
  roomDepthMm,
  roomCeilingMm,
  unitSystem,
  compact,
}: SideViewElevationSvgProps) {
  const uid = useId().replace(/:/g, "");
  const ids = createBlueprintSvgIds(`side-${uid}`);
  const conePts = scene.projectorCone.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
  const arc = scene.swingArc;

  const swingArcD = [
    `M ${arc.start.x.toFixed(2)} ${arc.start.y.toFixed(2)}`,
    `C ${arc.c1.x.toFixed(2)} ${arc.c1.y.toFixed(2)}, ${arc.c2.x.toFixed(2)} ${arc.c2.y.toFixed(2)}, ${arc.apex.x.toFixed(2)} ${arc.apex.y.toFixed(2)}`,
    `C ${arc.c3.x.toFixed(2)} ${arc.c3.y.toFixed(2)}, ${arc.c4.x.toFixed(2)} ${arc.c4.y.toFixed(2)}, ${arc.end.x.toFixed(2)} ${arc.end.y.toFixed(2)}`,
  ].join(" ");
  const swingFillD = `${swingArcD} L ${arc.fillClosePoints[0].x.toFixed(2)} ${arc.fillClosePoints[0].y.toFixed(2)} L ${arc.fillClosePoints[1].x.toFixed(2)} ${arc.fillClosePoints[1].y.toFixed(2)} Z`;

  const hasOvershootAboveCeiling = arc.ceilingOvershootMm > 0 && arc.apex.y < arc.ceilingLineY;

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs leading-4 font-semibold tracking-wide text-foreground uppercase">
          Side View (Elevation)
        </span>
        <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
          {formatBlueprintDimension(roomDepthMm, unitSystem)} D × {formatBlueprintDimension(roomCeilingMm, unitSystem)}{" "}
          H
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
          aria-label={`Side view elevation: ${formatBlueprintDimension(roomDepthMm, unitSystem)} deep by ${formatBlueprintDimension(roomCeilingMm, unitSystem)} ceiling height`}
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

            <SvgSceneRect item={scene.enclosureRect} ids={ids} />

            <polygon
              points={conePts}
              fill={`url(#${ids.coneGradId})`}
              stroke="var(--optics-stroke)"
              strokeWidth={scene.projectorCone.strokeWidth}
              strokeOpacity={scene.projectorCone.strokeOpacity}
            />

            {scene.shadowZone !== null && (
              <polygon
                points={scene.shadowZone.points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ")}
                fill={scene.shadowZone.hatch === "danger" ? `url(#${ids.dangerHatchId})` : `url(#${ids.warnHatchId})`}
                stroke={statusStrokeVar(scene.shadowZone.strokeTone)}
                strokeWidth={scene.shadowZone.strokeWidth}
                strokeDasharray={scene.shadowZone.strokeDash ? scene.shadowZone.strokeDash.join(" ") : undefined}
              />
            )}

            {arc.collisionBandRect !== null && (
              <rect
                x={arc.collisionBandRect.x}
                y={arc.collisionBandRect.y}
                width={arc.collisionBandRect.width}
                height={arc.collisionBandRect.height}
                fill={`url(#${ids.dangerHatchId})`}
                stroke="var(--status-danger-stroke)"
                strokeWidth={1.4}
              />
            )}

            <SvgSceneLine line={scene.screenLine} />
            <SvgSceneRect item={scene.hittingMatRect} ids={ids} />

            {scene.obstacles.map((obs) => (
              <SvgSceneRect key={obs.id} item={obs} ids={ids} />
            ))}

            {scene.wedgeTrajectory !== null && (
              <g aria-hidden="true">
                <line
                  x1={scene.wedgeTrajectory.start.x}
                  y1={scene.wedgeTrajectory.start.y}
                  x2={scene.wedgeTrajectory.end.x}
                  y2={scene.wedgeTrajectory.end.y}
                  stroke={scene.wedgeTrajectory.tone === "warn" ? "var(--status-warn-stroke)" : "var(--brand)"}
                  strokeWidth={1.75}
                  strokeDasharray="6 4"
                  strokeOpacity={0.88}
                  markerEnd={`url(#${scene.wedgeTrajectory.tone === "warn" ? ids.arrowWedgeWarnId : ids.arrowWedgeSafeId})`}
                />
                <path
                  d={`M ${scene.wedgeTrajectory.arcStartPoint.x.toFixed(2)} ${scene.wedgeTrajectory.arcStartPoint.y.toFixed(2)} A ${scene.wedgeTrajectory.arcRadius.toFixed(2)} ${scene.wedgeTrajectory.arcRadius.toFixed(2)} 0 0 1 ${scene.wedgeTrajectory.arcEndPoint.x.toFixed(2)} ${scene.wedgeTrajectory.arcEndPoint.y.toFixed(2)}`}
                  fill="none"
                  stroke={scene.wedgeTrajectory.tone === "warn" ? "var(--status-warn-stroke)" : "var(--brand)"}
                  strokeOpacity={0.68}
                  strokeWidth={1.25}
                />
                {scene.wedgeTrajectory.labelText !== null && (
                  <text
                    x={scene.wedgeTrajectory.labelPos.x}
                    y={scene.wedgeTrajectory.labelPos.y}
                    textAnchor={scene.wedgeTrajectory.labelAlign}
                    fill={scene.wedgeTrajectory.tone === "warn" ? "var(--status-warn-fg)" : "var(--brand)"}
                    fontSize={scene.wedgeTrajectory.fontSize}
                    fontWeight={600}
                    className="tabular-nums"
                  >
                    {scene.wedgeTrajectory.labelText}
                  </text>
                )}
              </g>
            )}

            <path d={swingFillD} fill={statusBgVar(arc.status)} fillOpacity={0.22} />
            <path
              d={swingArcD}
              fill="none"
              stroke={statusStrokeVar(arc.status)}
              strokeWidth={2.25}
              strokeDasharray={arc.dashed ? "5 4" : undefined}
            />

            <SideViewGolferSvg golfer={scene.golfer} />
            {scene.launchMonitorZone !== null && <SvgSceneRect item={scene.launchMonitorZone} ids={ids} />}
            <SvgSceneRect item={scene.projectorMountZone} ids={ids} />
            <SideViewProjectorSvg unit={scene.projectorUnit} />

            <circle
              cx={scene.ballMarker.center.x}
              cy={scene.ballMarker.center.y}
              r={scene.ballMarker.radius}
              fill="var(--card)"
              stroke="var(--foreground)"
              strokeWidth={2.1}
            />
          </g>

          {/* Proportional unclipped ceiling overshoot arc above y = ceilingLineY (1208-26) */}
          {hasOvershootAboveCeiling && (
            <g clipPath={`url(#${ids.overshootClipId})`} aria-hidden="true">
              <path d={`${swingArcD} Z`} fill="var(--status-danger-bg)" fillOpacity={0.32} />
              <path
                d={swingArcD}
                fill="none"
                stroke="var(--status-danger-stroke)"
                strokeWidth={2.15}
                strokeDasharray="4 3"
              />
            </g>
          )}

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
