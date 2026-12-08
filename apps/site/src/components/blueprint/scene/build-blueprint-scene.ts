import type { UnitSystem } from "@golfsim/catalog";
import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { buildSideViewScene } from "./build-side-view-scene";
import { buildTopViewScene } from "./build-top-view-scene";
import { resolveClampedProjectorPosition } from "./projector-shapes";
import type { BlueprintScene, SceneLegendItem } from "./types";

export interface BuildBlueprintSceneOptions {
  readonly evaluation: RoomEvaluationResult;
  readonly unitSystem: UnitSystem;
  readonly topViewportSize: { readonly width: number; readonly height: number };
  readonly sideViewportSize: { readonly width: number; readonly height: number };
  readonly compact?: boolean | undefined;
  readonly measureTextWidth?: ((text: string, fontSize: number, fontWeight: number) => number) | undefined;
}

const DEFAULT_LEGEND_ITEMS: readonly SceneLegendItem[] = [
  { id: "safe-swing", label: "Safe Swing Envelope", swatchKind: "safe-line", icon: "check" },
  { id: "warn-margin", label: "Offset / Tight Margin", swatchKind: "warn-dash", icon: "warn" },
  { id: "danger-hazard", label: "Collision / Shadow Hazard", swatchKind: "danger-hatch", icon: "danger" },
  { id: "optics-cone", label: "Projector Throw Cone", swatchKind: "optics-cone", icon: "none" },
  { id: "wedge-ray", label: "55° Wedge Trajectory", swatchKind: "wedge-dash", icon: "none" },
];

/**
 * Generates the unified, platform-independent 2D scene consumed by both the interactive
 * SVG renderer and the offscreen Canvas share-card exporter.
 */
export function buildBlueprintScene({
  evaluation,
  unitSystem,
  topViewportSize,
  sideViewportSize,
  compact = false,
  measureTextWidth,
}: BuildBlueprintSceneOptions): BlueprintScene {
  const { room, optics, blueprint } = evaluation;
  const clampedProjPos = resolveClampedProjectorPosition(room, optics, blueprint.sideView.projectorLensPoint.xMm);

  const topView = buildTopViewScene(
    evaluation,
    unitSystem,
    topViewportSize.width,
    topViewportSize.height,
    compact,
    clampedProjPos,
    measureTextWidth,
  );
  const sideView = buildSideViewScene(
    evaluation,
    unitSystem,
    sideViewportSize.width,
    sideViewportSize.height,
    compact,
    clampedProjPos,
    measureTextWidth,
  );

  return {
    topView,
    sideView,
    legendItems: DEFAULT_LEGEND_ITEMS,
  };
}
