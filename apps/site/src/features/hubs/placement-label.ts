import type { MonitorPlacementKind } from "@golfsim/sim-core";

export const PLACEMENT_LABELS: Readonly<Record<MonitorPlacementKind, string>> = {
  behind_ball: "Behind the ball",
  side_of_ball: "Beside the ball",
  overhead: "Ceiling mount",
};
