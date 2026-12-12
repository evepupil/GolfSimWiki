"use client";

import type { RoomEvaluationResult } from "@golfsim/sim-core";
import { RoomBlueprintSvg } from "@/components/blueprint";
import { useUnitSystem } from "@/lib/unit-context";

/** Static room blueprint that follows the site-wide unit toggle. */
export function ReferenceBlueprint({ evaluation }: { readonly evaluation: RoomEvaluationResult }) {
  const { unitSystem } = useUnitSystem();
  return <RoomBlueprintSvg evaluation={evaluation} unitSystem={unitSystem} compact />;
}
