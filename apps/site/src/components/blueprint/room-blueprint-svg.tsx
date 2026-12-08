"use client";

import { memo, useMemo } from "react";
import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { cn } from "@/lib/utils";
import { buildBlueprintAriaLabel } from "./blueprint-helpers";
import { buildBlueprintScene } from "./scene";
import { BlueprintLegend } from "./svg/blueprint-legend";
import { SideViewElevationSvg } from "./svg/side-view-elevation";
import { TopViewPlanSvg } from "./svg/top-view-plan";

export interface RoomBlueprintSvgProps {
  readonly evaluation: RoomEvaluationResult;
  readonly unitSystem: UnitSystem;
  readonly compact?: boolean | undefined;
  readonly showLegend?: boolean | undefined;
  readonly className?: string | undefined;
}

const FULL_VIEWPORT_SIZE = { width: 420, height: 360 } as const;
const COMPACT_VIEWPORT_SIZE = { width: 380, height: 230 } as const;

export const RoomBlueprintSvg = memo(function RoomBlueprintSvg({
  evaluation,
  unitSystem,
  compact = false,
  showLegend = true,
  className,
}: RoomBlueprintSvgProps) {
  const ariaLabel = useMemo(() => buildBlueprintAriaLabel(evaluation, unitSystem), [evaluation, unitSystem]);

  const scene = useMemo(() => {
    const viewportSize = compact ? COMPACT_VIEWPORT_SIZE : FULL_VIEWPORT_SIZE;
    return buildBlueprintScene({
      evaluation,
      unitSystem,
      topViewportSize: viewportSize,
      sideViewportSize: viewportSize,
      compact,
    });
  }, [compact, evaluation, unitSystem]);

  return (
    <div role="region" aria-label={ariaLabel} className={cn("flex flex-col gap-3", className)}>
      <div className={cn("grid grid-cols-1 gap-3", compact ? "sm:grid-cols-2" : "md:grid-cols-2 md:gap-4")}>
        <TopViewPlanSvg
          scene={scene.topView}
          roomWidthMm={evaluation.room.widthMm}
          roomDepthMm={evaluation.room.depthMm}
          unitSystem={unitSystem}
          compact={compact}
        />
        <SideViewElevationSvg
          scene={scene.sideView}
          roomDepthMm={evaluation.room.depthMm}
          roomCeilingMm={evaluation.room.ceilingMm}
          unitSystem={unitSystem}
          compact={compact}
        />
      </div>

      {showLegend && <BlueprintLegend items={scene.legendItems} unitSystem={unitSystem} />}
    </div>
  );
});
