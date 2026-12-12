import type { CatalogProduct } from "@golfsim/catalog";
import { evaluateRoom } from "../blueprint";
import { formatFeetInches, worstSafetyStatus } from "../param-helpers";
import { DEPTH_ESTIMATED_NOTE, checkProductRoomFit } from "../product-fit";
import type { RoomEvaluationResult, SafetyStatus } from "../types";
import { formatDualLength } from "./format";
import { REFERENCE_ROOMS, type ReferenceRoom, type ReferenceRoomId } from "./reference-rooms";

export type RoomFitVerdict = "fits" | "tight" | "no";

export interface RoomFitCell {
  readonly roomId: ReferenceRoomId;
  readonly roomLabel: string;
  readonly status: SafetyStatus;
  readonly verdict: RoomFitVerdict;
  /** Whether the reference golfer can make a full driver swing under this ceiling. */
  readonly driverClears: boolean;
  /** Plain-English reasons, most severe first; empty when everything clears comfortably. */
  readonly reasons: readonly string[];
}

export interface LaunchMonitorRoomFitMatrix {
  readonly productSlug: string;
  readonly cells: readonly RoomFitCell[];
  /** Smallest reference room (by floor area) with no hard conflicts where the driver clears, or null. */
  readonly smallestFittingRoomId: ReferenceRoomId | null;
}

export function safetyStatusToVerdict(status: SafetyStatus): RoomFitVerdict {
  if (status === "danger") {
    return "no";
  }
  return status === "warn" ? "tight" : "fits";
}

/** When the published minimum depth already fails, drop the derived "total depth" restatement. */
function dedupeDepthReasons(reasons: readonly string[]): string[] {
  const hasPublishedDepth = reasons.some((reason) => reason.startsWith("Needs ") && reason.includes("room depth"));
  if (!hasPublishedDepth) {
    return [...reasons];
  }
  return reasons.filter((reason) => !reason.includes("total depth") && !reason.includes("general space guidelines"));
}

/** Short offsets read better in inches ("6 in") than as feet-inches ("0'6\""). */
function formatOffset(mm: number): string {
  const inches = Math.round(mm / 25.4);
  return inches < 12 ? `${String(inches)} in` : formatFeetInches(mm);
}

/**
 * Swing verdict for the reference golfer. Irons-only ceilings count as "warn" (usable with limits);
 * no room for irons, or no room to swing sideways even off-center, counts as "danger".
 */
function describeSwing(evaluation: RoomEvaluationResult): { status: SafetyStatus; reasons: string[] } {
  const { swing } = evaluation;
  const reasons: string[] = [];
  let ceilingStatus: SafetyStatus = swing.ceilingStatus;
  if (!swing.canSwingIrons) {
    ceilingStatus = "danger";
    reasons.push(
      `Not enough headroom even for irons: ${formatDualLength(swing.effectiveCeilingMm)} above the mat vs ${formatDualLength(swing.ironMinCeilingMm)} needed.`,
    );
  } else if (!swing.canSwingDriver) {
    ceilingStatus = "warn";
    reasons.push(
      `Irons only: ${formatFeetInches(swing.effectiveCeilingMm)} above the mat, driver needs ${formatFeetInches(swing.driverMinCeilingMm)}.`,
    );
  } else if (swing.ceilingStatus === "warn") {
    reasons.push(
      `Driver clears by ${formatOffset(swing.effectiveCeilingMm - swing.driverMinCeilingMm)}; comfortable at ${formatFeetInches(swing.driverComfortCeilingMm)}.`,
    );
  }
  if (swing.lateralStatus === "danger") {
    reasons.push("Too narrow for a full swing even with the ball moved off-center.");
  } else if (swing.recommendedOffsetMm > 0) {
    reasons.push(
      `Ball ${formatOffset(swing.recommendedOffsetMm)} ${swing.offsetDirection} of center for wall clearance.`,
    );
  }
  return { status: worstSafetyStatus([ceilingStatus, swing.lateralStatus]), reasons };
}

/**
 * Checks one launch monitor against the six reference rooms using the same rules as the calculator:
 * the monitor's own depth/width/ceiling needs, the golfer's swing envelope and overhead obstacles.
 */
export function buildLaunchMonitorRoomFitMatrix(
  product: CatalogProduct,
  rooms: readonly ReferenceRoom[] = REFERENCE_ROOMS,
): LaunchMonitorRoomFitMatrix {
  const cells: RoomFitCell[] = rooms.map((reference) => {
    const fit = checkProductRoomFit(product, reference.room);
    const evaluation = evaluateRoom(reference.room, { launchMonitor: product });
    const swing = describeSwing(evaluation);
    const obstacleReasons = evaluation.obstacles.map((item) => item.title);
    const monitorReasons = dedupeDepthReasons(fit.reasons.filter((reason) => reason !== DEPTH_ESTIMATED_NOTE));

    const status = worstSafetyStatus([fit.status, swing.status, ...evaluation.obstacles.map((item) => item.severity)]);

    return {
      roomId: reference.id,
      roomLabel: reference.label,
      status,
      verdict: safetyStatusToVerdict(status),
      driverClears: evaluation.swing.canSwingDriver,
      reasons: [...monitorReasons, ...obstacleReasons, ...swing.reasons],
    };
  });

  const fitting = rooms
    .filter((_reference, idx) => cells[idx]?.verdict !== "no" && cells[idx]?.driverClears === true)
    .sort((a, b) => a.room.widthMm * a.room.depthMm - b.room.widthMm * b.room.depthMm);

  return {
    productSlug: product.slug,
    cells,
    smallestFittingRoomId: fitting[0]?.id ?? null,
  };
}
