import { STANDARD_PARAM_KEYS, formatLength, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import {
  evaluateRoom,
  formatNonZeroOffsetByUnit,
  getStringParam,
  mmToInches,
  type BlueprintSummaryPill,
  type BuildCompatibilityReport,
  type Handedness,
  type RoomEvaluationResult,
  type SafetyStatus,
} from "@golfsim/sim-core";

export interface GridLineTick {
  readonly positionMm: number;
  readonly isMajor: boolean;
  readonly label: string | null;
}

export interface BlueprintCallout {
  readonly id: string;
  readonly xRatio: number;
  readonly yRatio: number;
  readonly text: string;
  readonly status: SafetyStatus | "optics" | "neutral";
}

const MM_PER_FOOT = 304.8;
const METRIC_GRID_STEP_MM = 500;

/**
 * Formats primary room dimensions (width, depth, ceiling, throw distance) in the active unit system.
 */
export function formatBlueprintDimension(mm: number, unitSystem: UnitSystem): string {
  const safeMm = Math.max(0, Math.round(mm));
  return formatLength(safeMm, unitSystem, { precision: "feet_inches" });
}

/**
 * Formats smaller offsets, margins, and buffer gaps (inches in imperial, cm in metric).
 */
export function formatBlueprintSmallLength(mm: number, unitSystem: UnitSystem, decimals = 0): string {
  const absMm = Math.abs(mm);
  if (unitSystem === "metric") {
    if (absMm >= 1000) {
      return `${(absMm / 1000).toFixed(2)} m`;
    }
    const cm = absMm / 10;
    return `${cm.toFixed(decimals === 0 ? 0 : 1)} cm`;
  }
  const inches = mmToInches(absMm, decimals);
  return `${inches.toFixed(decimals)}"`;
}

/**
 * Formats signed clearance margin (+4.0" / -2.5" or +10.2 cm / -6.4 cm).
 */
export function formatSignedClearance(mm: number, unitSystem: UnitSystem): string {
  const sign = mm >= 0 ? "+" : "-";
  const absMm = Math.abs(mm);
  if (unitSystem === "metric") {
    const cm = absMm / 10;
    return `${sign}${cm.toFixed(1)} cm`;
  }
  const inches = mmToInches(absMm, 1);
  return `${sign}${inches.toFixed(1)}"`;
}

export function formatHandednessLabel(handedness: Handedness): string {
  switch (handedness) {
    case "right":
      return "Right-Handed";
    case "left":
      return "Left-Handed";
    case "both":
      return "Both RH & LH";
  }
}

export function computeGridStepMm(unitSystem: UnitSystem): number {
  return unitSystem === "metric" ? METRIC_GRID_STEP_MM : MM_PER_FOOT;
}

/**
 * Builds minor (1 ft or 0.5 m) and major (4 ft or 1.0 m) ruler grid lines along an axis.
 */
export function computeGridLines(spanMm: number, unitSystem: UnitSystem): readonly GridLineTick[] {
  const stepMm = computeGridStepMm(unitSystem);
  const ticks: GridLineTick[] = [];
  const maxSteps = Math.floor(spanMm / stepMm);

  for (let idx = 1; idx <= maxSteps; idx += 1) {
    const posMm = Math.round(idx * stepMm);
    if (posMm >= spanMm - 25) {
      continue;
    }
    if (unitSystem === "metric") {
      const isMajor = idx % 2 === 0;
      const meters = (idx * 0.5).toFixed(isMajor ? 0 : 1);
      ticks.push({
        positionMm: posMm,
        isMajor,
        label: isMajor ? `${meters}m` : null,
      });
    } else {
      const isMajor = idx % 4 === 0 || idx === 1;
      ticks.push({
        positionMm: posMm,
        isMajor: idx % 4 === 0,
        label: isMajor ? `${String(idx)}'` : null,
      });
    }
  }
  return ticks;
}

/**
 * Formats summary pills dynamically in the user's selected unit system so switching
 * ft/in <-> m/cm updates every visible figure immediately.
 */
export function formatUnitAwareSummaryPill(
  pill: BlueprintSummaryPill,
  evaluation: RoomEvaluationResult,
  unitSystem: UnitSystem,
): string {
  const { room, swing, optics } = evaluation;

  if (pill.id === "ceiling") {
    const marginText = formatSignedClearance(swing.driverMarginMm, unitSystem);
    if (swing.ceilingStatus === "safe") {
      return `Driver Swing Clear (${marginText})`;
    }
    if (swing.ceilingStatus === "warn") {
      return `Tight Driver Ceiling (${marginText})`;
    }
    if (swing.canSwingIrons) {
      return `Irons Only (${marginText} Driver)`;
    }
    return `Ceiling Too Low (${marginText})`;
  }

  if (pill.id === "offset") {
    if (swing.lateralStatus === "safe") {
      return room.handedness === "both"
        ? "Centered RH/LH Stance Clear"
        : `Centered Stance (${unitSystem === "metric" ? "0 cm" : '0"'} Offset)`;
    }
    if (swing.lateralStatus === "warn") {
      const offsetText = formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem);
      if (room.handedness === "both") {
        return `Split RH/LH Offset (${offsetText} Each Side)`;
      }
      const dirWord = swing.offsetDirection === "left" ? "Left" : "Right";
      return `${offsetText} ${dirWord} Offset Needed`;
    }
    return `Too Narrow (${formatBlueprintDimension(swing.usableWidthMm, unitSystem)} Usable)`;
  }

  if (pill.id === "optics") {
    if (!optics.throwFitsRoomDepth) {
      return `Throw Needs ${formatBlueprintDimension(optics.throwMinMm, unitSystem)} Depth`;
    }
    if (optics.shadowStatus === "safe") {
      return optics.mountedBehindGolfer
        ? `Clear Overhead Throw (${formatBlueprintDimension(optics.recommendedMountThrowMm, unitSystem)})`
        : `Zero Shadow (${formatBlueprintDimension(optics.throwMinMm, unitSystem)}–${formatBlueprintDimension(optics.throwMaxMm, unitSystem)})`;
    }
    if (optics.shadowStatus === "warn") {
      return "Side Lens Shift Required (Shadow)";
    }
    return "Shadow Hazard (Rear Long-Throw)";
  }

  return pill.label;
}

/**
 * Generates an accessible screen-reader summary of the dual-view 2D blueprint geometry and safety checks.
 */
export function buildBlueprintAriaLabel(evaluation: RoomEvaluationResult, unitSystem: UnitSystem): string {
  const { room, overallStatus, swing, optics, obstacles, summaryPills } = evaluation;
  const widthStr = formatBlueprintDimension(room.widthMm, unitSystem);
  const depthStr = formatBlueprintDimension(room.depthMm, unitSystem);
  const ceilingStr = formatBlueprintDimension(room.ceilingMm, unitSystem);
  const golferStr = formatBlueprintDimension(room.golferHeightMm, unitSystem);

  const statusWord =
    overallStatus === "safe"
      ? "Clear and compatible"
      : overallStatus === "warn"
        ? "Playable with adjustments"
        : "Physical clearance conflict detected";

  const pillSummaries = summaryPills.map((pill) => formatUnitAwareSummaryPill(pill, evaluation, unitSystem)).join("; ");

  const obstacleNote = obstacles.length > 0 ? ` Obstacles: ${obstacles.map((obs) => obs.title).join(", ")}.` : "";

  return `Dual-view 2D engineering blueprint for ${widthStr} wide by ${depthStr} deep by ${ceilingStr} high room, ${golferStr} ${formatHandednessLabel(room.handedness).toLowerCase()} golfer, ${optics.aspectRatio} screen. Overall status: ${statusWord}. ${pillSummaries}. Ball-to-screen flight ${formatBlueprintDimension(optics.ballToScreenMm, unitSystem)}, effective ceiling ${formatBlueprintDimension(swing.effectiveCeilingMm, unitSystem)}.${obstacleNote}`;
}

function estimateCalloutHalfWidthRatio(callout: BlueprintCallout, compact: boolean): number {
  const hasGlyphPrefix = callout.status === "safe" || callout.status === "warn" || callout.status === "danger";
  const charCount = callout.text.length + (hasGlyphPrefix ? 2 : 0);
  const charWidthRatio = compact ? 0.022 : 0.0165;
  const pillPaddingRatio = compact ? 0.055 : 0.045;
  const fullRatio = charCount * charWidthRatio + pillPaddingRatio;
  return Math.min(0.46, Math.max(0.12, fullRatio / 2));
}

/**
 * Adjusts normalized (0..1) callout coordinates using estimated pill half-width so labels
 * never clip horizontally against overflow-hidden edges, and runs a two-pass vertical solver
 * (top-down push + bottom-up pushback) so stacked labels never pile up at the bottom boundary.
 */
export function resolveNonOverlappingCallouts(
  rawCallouts: readonly BlueprintCallout[],
  minVerticalGapRatio = 0.11,
  compact = false,
): readonly BlueprintCallout[] {
  const minY = 0.08;
  const maxY = 0.91;

  interface WorkingCallout {
    readonly item: BlueprintCallout;
    readonly halfW: number;
    readonly xRatio: number;
    yRatio: number;
  }

  const working: WorkingCallout[] = rawCallouts
    .map((item) => {
      const halfW = estimateCalloutHalfWidthRatio(item, compact);
      const minX = Math.min(0.5, halfW + 0.02);
      const maxX = Math.max(0.5, 1 - halfW - 0.02);
      return {
        item,
        halfW,
        xRatio: Math.min(maxX, Math.max(minX, item.xRatio)),
        yRatio: Math.min(maxY, Math.max(minY, item.yRatio)),
      };
    })
    .sort((a, b) => a.yRatio - b.yRatio);

  const horizontallyOverlaps = (a: WorkingCallout, b: WorkingCallout): boolean =>
    Math.abs(a.xRatio - b.xRatio) < a.halfW + b.halfW + 0.02;

  // Pass 1: Top-down push
  for (let i = 0; i < working.length; i += 1) {
    const current = working[i];
    if (!current) {
      continue;
    }
    let nextY = current.yRatio;
    for (let j = 0; j < i; j += 1) {
      const prev = working[j];
      if (prev && horizontallyOverlaps(current, prev) && nextY < prev.yRatio + minVerticalGapRatio) {
        nextY = Math.min(maxY, prev.yRatio + minVerticalGapRatio);
      }
    }
    current.yRatio = nextY;
  }

  // Pass 2: Bottom-up pushback when items hit maxY so pills never stack at the bottom edge
  for (let i = working.length - 1; i >= 0; i -= 1) {
    const lower = working[i];
    if (!lower) {
      continue;
    }
    lower.yRatio = Math.min(maxY, Math.max(minY, lower.yRatio));
    for (let j = i - 1; j >= 0; j -= 1) {
      const upper = working[j];
      if (upper && horizontallyOverlaps(lower, upper) && upper.yRatio > lower.yRatio - minVerticalGapRatio) {
        upper.yRatio = Math.max(minY, lower.yRatio - minVerticalGapRatio);
      }
    }
  }

  return working.map((entry) => ({
    ...entry.item,
    xRatio: entry.xRatio,
    yRatio: entry.yRatio,
  }));
}

/**
 * Checks whether a selected Space Mod accessory resolves a center overhead garage door opener.
 */
export function doesAccessorySolveOverheadOpener(accessory: CatalogProduct | null): boolean {
  if (accessory === null) {
    return false;
  }
  const kind = (getStringParam(accessory, STANDARD_PARAM_KEYS.accessory.accessoryKind) ?? "").toLowerCase();
  const solves = (getStringParam(accessory, STANDARD_PARAM_KEYS.accessory.solvesObstacle) ?? "").toLowerCase();
  const name = `${accessory.brandName} ${accessory.modelName}`.toLowerCase();
  return (
    kind.includes("jackshaft") ||
    solves.includes("opener") ||
    solves.includes("garage_opener") ||
    name.includes("jackshaft")
  );
}

/**
 * Produces a display RoomEvaluationResult for Sim Builder & PNG Share Card export
 * that clears the overhead garage opener conflict when a wall-mounted jackshaft opener
 * has been selected in Slot 6, keeping the 2D blueprint aligned with the 5-point audit.
 */
export function resolveBuildDisplayRoomEvaluation(
  report: BuildCompatibilityReport,
  unitSystem: UnitSystem = "imperial",
): RoomEvaluationResult {
  const { effectiveRoom, resolvedProducts, roomEvaluation } = report;
  if (effectiveRoom.obstacles.hasOverheadGarageOpener && doesAccessorySolveOverheadOpener(resolvedProducts.accessory)) {
    return evaluateRoom(
      {
        ...effectiveRoom,
        obstacles: {
          ...effectiveRoom.obstacles,
          hasOverheadGarageOpener: false,
        },
      },
      {
        enclosure: resolvedProducts.enclosure,
        projector: resolvedProducts.projector,
        launchMonitor: resolvedProducts.launchMonitor,
        mat: resolvedProducts.mat,
        unitSystem,
      },
    );
  }
  return roomEvaluation;
}

/**
 * Copies text to clipboard and honestly reports whether the browser succeeded.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }

  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "0";
    textarea.style.left = "0";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    return ok === true;
  } catch {
    return false;
  } finally {
    if (textarea !== null && textarea.parentNode !== null) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}
