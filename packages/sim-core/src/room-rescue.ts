import {
  STANDARD_PARAM_KEYS,
  type AspectRatioId,
  type CatalogBundle,
  type CatalogProduct,
  type UnitSystem,
} from "@golfsim/catalog";
import { DEFAULT_OVERHEAD_OPENER_DROP_MM, detectObstacleConflicts } from "./obstacles";
import { DEFAULT_REAR_WALL_BUFFER_MM } from "./optics";
import {
  MIN_OPENER_DROP_MM,
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatProductDisplayName,
  formatSmallLengthByUnit,
  getNumberParam,
  getStringParam,
  normalizeRoomSpec,
} from "./param-helpers";
import { accessorySolvesOverheadOpener, checkProductRoomFit } from "./product-fit";
import { MIN_OFFSET_VIABLE_WIDTH_MM, calculateSwingClearance } from "./swing";
import type { Handedness, RoomObstaclesSpec, RoomSpec, SafetyStatus, SimBuildSelection } from "./types";

const MAT_MIN_SCREEN_TO_WALL_GAP_MM = 600;

/** Maximum driver ceiling shortfall (<= 2.0 in / 51 mm) where a slow-motion foam noodle test hint is relevant. */
export const MAX_FOAM_NOODLE_SHORTFALL_MM = 51;

export type RoomRescueTarget = "ceiling" | "obstacle" | "lateral";

export interface RoomRescuePatch {
  readonly widthMm?: number | undefined;
  readonly depthMm?: number | undefined;
  readonly ceilingMm?: number | undefined;
  readonly matThicknessMm?: number | undefined;
  readonly handedness?: Handedness | undefined;
  readonly targetAspectRatio?: AspectRatioId | undefined;
  readonly obstacles?: Partial<RoomObstaclesSpec> | undefined;
}

export interface RoomRescueSelectionPatch {
  readonly matSlug?: string | undefined;
  readonly accessorySlug?: string | undefined;
}

export interface RoomRescueSuggestion {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  /** Physical millimeters of ceiling clearance or lateral backswing margin reclaimed/shifted (0 when advisory-only). */
  readonly recoveredMm: number;
  /** True when applying/following this rescue cleanly resolves its targeted room or obstacle constraint. */
  readonly resolvesIssue: boolean;
  readonly targetConstraint: RoomRescueTarget;
  readonly roomPatch?: RoomRescuePatch | undefined;
  readonly selectionPatch?: RoomRescueSelectionPatch | undefined;
  readonly recommendedProductSlug?: string | undefined;
  readonly recommendedProductName?: string | undefined;
  readonly actionLabel?: string | undefined;
}

export interface RecommendRoomRescuesOptions {
  readonly selection?: SimBuildSelection | undefined;
  readonly unitSystem?: UnitSystem | undefined;
}

type RescueProblemSeverity =
  "fatal_width" | "fatal_ceiling" | "driver_or_obstacle_danger" | "warn_constraint" | "advisory";

interface RankedRescue {
  readonly suggestion: RoomRescueSuggestion;
  readonly resolvedSeverity: SafetyStatus | null;
  readonly problemSeverity: RescueProblemSeverity;
}

function compareProductsByPriceAsc(a: CatalogProduct, b: CatalogProduct): number {
  const aHasPrice = a.msrpUsd !== null;
  const bHasPrice = b.msrpUsd !== null;
  if (aHasPrice !== bHasPrice) {
    return aHasPrice ? -1 : 1;
  }
  const priceDiff = (a.msrpUsd ?? 0) - (b.msrpUsd ?? 0);
  if (priceDiff !== 0) {
    return priceDiff;
  }
  return a.slug.localeCompare(b.slug);
}

function isCeilingBaffleAccessory(product: CatalogProduct): boolean {
  if (product.category !== "accessory") {
    return false;
  }
  const kind = (getStringParam(product, STANDARD_PARAM_KEYS.accessory.accessoryKind) ?? "").toLowerCase();
  const solves = (getStringParam(product, STANDARD_PARAM_KEYS.accessory.solvesObstacle) ?? "").toLowerCase();
  const name = `${product.brandName} ${product.modelName}`.toLowerCase();
  return kind.includes("baffle") || solves.includes("beam") || name.includes("baffle");
}

function getMatThicknessMm(mat: CatalogProduct): number | null {
  const value = getNumberParam(mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  if (value !== null && value > 0) {
    return Math.round(value);
  }
  return null;
}

function findThinnestFittingMat(
  activeProducts: readonly CatalogProduct[],
  room: RoomSpec,
  usableWidthMm: number,
): { readonly product: CatalogProduct; readonly thicknessMm: number } | null {
  const candidates: { readonly product: CatalogProduct; readonly thicknessMm: number }[] = [];

  for (const product of activeProducts) {
    if (product.category !== "mat") {
      continue;
    }
    const thicknessMm = getMatThicknessMm(product);
    if (thicknessMm === null) {
      continue;
    }
    const matWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matWidthMm);
    const matLengthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matLengthMm);
    if (matWidthMm !== null && matWidthMm > usableWidthMm) {
      continue;
    }
    if (
      matLengthMm !== null &&
      matLengthMm > room.depthMm - DEFAULT_REAR_WALL_BUFFER_MM - MAT_MIN_SCREEN_TO_WALL_GAP_MM
    ) {
      continue;
    }
    candidates.push({ product, thicknessMm });
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (a.thicknessMm !== b.thicknessMm) {
      return a.thicknessMm - b.thicknessMm;
    }
    return compareProductsByPriceAsc(a.product, b.product);
  });

  return candidates[0] ?? null;
}

function findBestJackshaftAccessory(
  activeProducts: readonly CatalogProduct[],
  room: RoomSpec,
  unitSystem: UnitSystem,
): { readonly fitting: CatalogProduct | null; readonly hasCatalogOptions: boolean } {
  const allJackshafts = activeProducts.filter(
    (product) => product.category === "accessory" && accessorySolvesOverheadOpener(product),
  );
  if (allJackshafts.length === 0) {
    return { fitting: null, hasCatalogOptions: false };
  }

  const fitting = [...allJackshafts]
    .filter((product) => checkProductRoomFit(product, room, null, unitSystem).fits)
    .sort(compareProductsByPriceAsc);

  return {
    fitting: fitting[0] ?? null,
    hasCatalogOptions: true,
  };
}

function findBestCeilingBaffle(
  activeProducts: readonly CatalogProduct[],
  room: RoomSpec,
  unitSystem: UnitSystem,
): CatalogProduct | null {
  const fitting = activeProducts
    .filter((product) => isCeilingBaffleAccessory(product) && checkProductRoomFit(product, room, null, unitSystem).fits)
    .sort(compareProductsByPriceAsc);
  return fitting[0] ?? null;
}

function getFatalBlockRank(entry: RankedRescue): number {
  if (entry.problemSeverity === "fatal_width") {
    return 0;
  }
  if (entry.problemSeverity === "fatal_ceiling") {
    return 1;
  }
  return 2;
}

function getRescuePriorityTier(entry: RankedRescue): number {
  const { suggestion, resolvedSeverity, problemSeverity } = entry;
  if (suggestion.resolvesIssue && resolvedSeverity === "danger") {
    return 0;
  }
  if (suggestion.resolvesIssue && suggestion.recoveredMm > 0) {
    return 1;
  }
  if (suggestion.recoveredMm > 0) {
    return 2;
  }
  if (problemSeverity === "driver_or_obstacle_danger") {
    return 3;
  }
  return 4;
}

function hasOneClickAction(suggestion: RoomRescueSuggestion): boolean {
  return suggestion.roomPatch !== undefined || suggestion.selectionPatch !== undefined;
}

/**
 * Generates benefit-ranked room rescue suggestions (thinner catalog mat, wall-mount jackshaft
 * opener, narrow-bay hitting offset guidance, and foam-noodle test swing when shortfall <= 2 in).
 */
export function recommendRoomRescues(
  rawRoom: RoomSpec,
  bundle?: CatalogBundle | null,
  options?: RecommendRoomRescuesOptions,
): readonly RoomRescueSuggestion[] {
  const room = normalizeRoomSpec(rawRoom);
  const unitSystem: UnitSystem = options?.unitSystem ?? "imperial";
  const selection = options?.selection;
  const activeProducts = (bundle?.products ?? []).filter((product) => product.availability !== "discontinued");

  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);
  const fmtOffset = (mm: number) => formatNonZeroOffsetByUnit(mm, unitSystem);

  const swing = calculateSwingClearance(room);
  const obstacles = detectObstacleConflicts(room, swing, unitSystem);
  const ranked: RankedRescue[] = [];

  const selectedAccessory =
    selection?.accessorySlug !== undefined && selection.accessorySlug !== null
      ? (activeProducts.find((p) => p.category === "accessory" && p.slug === selection.accessorySlug) ?? null)
      : null;
  const openerAlreadySolved = accessorySolvesOverheadOpener(selectedAccessory);

  // 1. Overhead garage door opener -> wall-mount jackshaft opener
  const openerConflict = obstacles.find((item) => item.kind === "overhead_garage_opener");
  if (openerConflict !== undefined && !openerAlreadySolved) {
    const dropMm = Math.max(MIN_OPENER_DROP_MM, room.obstacles.openerDropMm ?? DEFAULT_OVERHEAD_OPENER_DROP_MM);
    const { fitting: jackshaft, hasCatalogOptions } = findBestJackshaftAccessory(activeProducts, room, unitSystem);
    const openerSeverity: RescueProblemSeverity = !swing.canSwingIrons
      ? "fatal_ceiling"
      : openerConflict.severity === "danger"
        ? "driver_or_obstacle_danger"
        : "warn_constraint";

    if (jackshaft !== null) {
      const productName = formatProductDisplayName(jackshaft);
      const bareNote = !swing.canSwingDriver ? " (bare ceiling still below driver minimum)" : "";
      ranked.push({
        resolvedSeverity: openerConflict.severity,
        problemSeverity: openerSeverity,
        suggestion: {
          id: "jackshaft_opener",
          title: "Switch to Wall-Mount Jackshaft Opener",
          description: `Replaces center rail (${fmtSmall(dropMm, 0)} drop) with ${productName}${bareNote}.`,
          recoveredMm: dropMm,
          resolvesIssue: true,
          targetConstraint: "obstacle",
          selectionPatch: { accessorySlug: jackshaft.slug },
          recommendedProductSlug: jackshaft.slug,
          recommendedProductName: productName,
          actionLabel: "Apply",
        },
      });
    } else if (!hasCatalogOptions) {
      ranked.push({
        resolvedSeverity: openerConflict.severity,
        problemSeverity: openerSeverity,
        suggestion: {
          id: "jackshaft_opener",
          title: "Convert to Wall-Mount Jackshaft Opener",
          description: `Removes the center trolley motor to reclaim ${fmtSmall(dropMm, 0)} center headroom.`,
          recoveredMm: dropMm,
          resolvesIssue: true,
          targetConstraint: "obstacle",
          roomPatch: { obstacles: { hasOverheadGarageOpener: false } },
          actionLabel: "Apply",
        },
      });
    } else {
      ranked.push({
        resolvedSeverity: null,
        problemSeverity: openerSeverity,
        suggestion: {
          id: "jackshaft_opener",
          title: "Relocate Overhead Opener Rail",
          description: `Side clearance is too tight for standard wall-mount jackshaft units; relocate center rail to reclaim ${fmtSmall(dropMm, 0)}.`,
          recoveredMm: dropMm,
          resolvesIssue: false,
          targetConstraint: "obstacle",
        },
      });
    }
  }

  // 2. Thinner hitting mat (using the thinnest real fitting mat in catalog)
  if (swing.ceilingStatus !== "safe") {
    const thinnest = findThinnestFittingMat(activeProducts, room, swing.usableWidthMm);
    if (thinnest !== null && thinnest.thicknessMm < room.matThicknessMm) {
      const recoveredMm = room.matThicknessMm - thinnest.thicknessMm;
      const afterSwing = calculateSwingClearance({ ...room, matThicknessMm: thinnest.thicknessMm });
      const resolvesIssue = !swing.canSwingDriver ? afterSwing.canSwingDriver : afterSwing.ceilingStatus === "safe";
      const matName = formatProductDisplayName(thinnest.product);
      const matSeverity: RescueProblemSeverity = !swing.canSwingIrons
        ? "fatal_ceiling"
        : swing.ceilingStatus === "danger"
          ? "driver_or_obstacle_danger"
          : "warn_constraint";

      let description: string;
      if (!swing.canSwingDriver) {
        if (afterSwing.canSwingDriver) {
          description = `Switch to ${matName} (${fmtSmall(thinnest.thicknessMm, 1)}) to gain ${fmtSmall(recoveredMm, 1)} and clear driver minimum.`;
        } else {
          const remainingShortfallMm = Math.max(0, afterSwing.driverMinCeilingMm - afterSwing.effectiveCeilingMm);
          description = `Switch to ${matName} (${fmtSmall(thinnest.thicknessMm, 1)}) to gain ${fmtSmall(recoveredMm, 1)} (still ${fmtSmall(remainingShortfallMm, 1)} short of driver).`;
        }
      } else {
        description = resolvesIssue
          ? `Switch to ${matName} (${fmtSmall(thinnest.thicknessMm, 1)}) to gain ${fmtSmall(recoveredMm, 1)} and reach driver comfort margin.`
          : `Switch to ${matName} (${fmtSmall(thinnest.thicknessMm, 1)}) to gain ${fmtSmall(recoveredMm, 1)} driver headroom.`;
      }

      ranked.push({
        resolvedSeverity: resolvesIssue ? swing.ceilingStatus : null,
        problemSeverity: matSeverity,
        suggestion: {
          id: "thinner_mat",
          title: "Use a Thinner Hitting Mat",
          description,
          recoveredMm,
          resolvesIssue,
          targetConstraint: "ceiling",
          roomPatch: { matThicknessMm: thinnest.thicknessMm },
          selectionPatch: { matSlug: thinnest.product.slug },
          recommendedProductSlug: thinnest.product.slug,
          recommendedProductName: matName,
          actionLabel: "Apply",
        },
      });
    }
  }

  // 3. Narrow-bay lateral offset guidance (or reclaiming removable side-door clearance when < 9 ft)
  if (swing.lateralStatus === "warn" && swing.recommendedOffsetMm > 0) {
    const offsetStr = fmtOffset(swing.recommendedOffsetMm);
    const title =
      room.handedness === "both"
        ? `Use Split RH/LH Tees (±${offsetStr})`
        : `Hit ${offsetStr} ${swing.offsetDirection === "left" ? "Left" : "Right"} of Center`;
    const description =
      room.handedness === "both"
        ? `Offset RH and LH balls ${offsetStr} from center to preserve backswing clearance in this ${fmtDim(swing.usableWidthMm)} bay.`
        : `Shift ball ${offsetStr} ${swing.offsetDirection} of screen center to protect your trail-side backswing in this ${fmtDim(swing.usableWidthMm)} bay.`;

    ranked.push({
      resolvedSeverity: "warn",
      problemSeverity: "warn_constraint",
      suggestion: {
        id: "narrow_offset",
        title,
        description,
        recoveredMm: swing.recommendedOffsetMm,
        resolvesIssue: true,
        targetConstraint: "lateral",
      },
    });
  } else if (swing.lateralStatus === "danger") {
    const sideClearedRoom: RoomSpec = {
      ...room,
      obstacles: {
        ...room.obstacles,
        sideClearanceLeftMm: 0,
        sideClearanceRightMm: 0,
      },
    };
    const sideClearedSwing = calculateSwingClearance(sideClearedRoom);
    const totalSideMm = room.obstacles.sideClearanceLeftMm + room.obstacles.sideClearanceRightMm;

    if (totalSideMm > 0 && sideClearedSwing.lateralStatus !== "danger") {
      ranked.push({
        resolvedSeverity: "danger",
        problemSeverity: "fatal_width",
        suggestion: {
          id: "reclaim_side_clearance",
          title: "Reclaim Side Door Clearance",
          description: `Clearing ${fmtSmall(totalSideMm, 0)} reserved side clearance opens usable width to ${fmtDim(sideClearedSwing.usableWidthMm)}.`,
          recoveredMm: totalSideMm,
          resolvesIssue: true,
          targetConstraint: "lateral",
          roomPatch: {
            obstacles: {
              sideClearanceLeftMm: 0,
              sideClearanceRightMm: 0,
            },
          },
          actionLabel: "Apply",
        },
      });
    } else {
      if (totalSideMm > 0) {
        const remainingWidthShortfallMm = Math.max(0, MIN_OFFSET_VIABLE_WIDTH_MM - sideClearedSwing.usableWidthMm);
        ranked.push({
          resolvedSeverity: null,
          problemSeverity: "fatal_width",
          suggestion: {
            id: "reclaim_side_clearance",
            title: "Reclaim Side Door Clearance",
            description: `Clearing ${fmtSmall(totalSideMm, 0)} reserved side clearance opens usable width to ${fmtDim(sideClearedSwing.usableWidthMm)} (still ${fmtSmall(remainingWidthShortfallMm, 0)} below the ${fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM)} minimum).`,
            recoveredMm: totalSideMm,
            resolvesIssue: false,
            targetConstraint: "lateral",
            roomPatch: {
              obstacles: {
                sideClearanceLeftMm: 0,
                sideClearanceRightMm: 0,
              },
            },
            actionLabel: "Apply",
          },
        });
      }

      const widthShortfallMm = Math.max(0, MIN_OFFSET_VIABLE_WIDTH_MM - swing.usableWidthMm);
      ranked.push({
        resolvedSeverity: null,
        problemSeverity: "fatal_width",
        suggestion: {
          id: "narrow_offset",
          title: `Bay Width Below ${fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM)} Minimum`,
          description: `Usable width is ${fmtSmall(widthShortfallMm, 0)} below the ${fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM)} minimum, even with a full hitting offset.`,
          recoveredMm: 0,
          resolvesIssue: false,
          targetConstraint: "lateral",
        },
      });
    }
  }

  // 4. Low beam / HVAC duct baffle recommendation
  const beamConflict = obstacles.find((item) => item.kind === "low_beam_or_duct");
  if (beamConflict !== undefined) {
    const baffle = findBestCeilingBaffle(activeProducts, room, unitSystem);
    const baffleName = baffle !== null ? formatProductDisplayName(baffle) : null;
    const beamClearanceStr =
      beamConflict.clearanceHeightMm !== undefined ? fmtDim(beamConflict.clearanceHeightMm) : "low";
    const beamSeverity: RescueProblemSeverity =
      beamConflict.clearanceHeightMm !== undefined && beamConflict.clearanceHeightMm < swing.ironMinCeilingMm
        ? "fatal_ceiling"
        : beamConflict.severity === "danger"
          ? "driver_or_obstacle_danger"
          : "advisory";

    ranked.push({
      resolvedSeverity: null,
      problemSeverity: beamSeverity,
      suggestion: {
        id: "low_beam_baffle",
        title: "Pad Low Beam / Duct Zone",
        description: `Beam leaves ${beamClearanceStr} above mat. Add foam ceiling baffles${baffleName ? ` (${baffleName})` : ""} for sky-shot protection; does not add height.`,
        recoveredMm: 0,
        resolvesIssue: false,
        targetConstraint: "obstacle",
        ...(baffle !== null
          ? {
              selectionPatch: { accessorySlug: baffle.slug },
              recommendedProductSlug: baffle.slug,
              recommendedProductName: baffleName ?? undefined,
              actionLabel: "Apply",
            }
          : {}),
      },
    });
  }

  // 5. Tiny ceiling shortfall (<= 2 in / 51 mm): advise foam noodle test swing only when bay width and irons are playable
  if (
    swing.lateralStatus !== "danger" &&
    !swing.canSwingDriver &&
    swing.canSwingIrons &&
    swing.driverMarginMm < 0 &&
    Math.abs(swing.driverMarginMm) <= MAX_FOAM_NOODLE_SHORTFALL_MM
  ) {
    const gapMm = Math.abs(swing.driverMarginMm);
    ranked.push({
      resolvedSeverity: null,
      problemSeverity: "advisory",
      suggestion: {
        id: "foam_noodle_test",
        title: "Test Swing With a Foam Noodle",
        description: `Ceiling is only ${fmtSmall(gapMm, 1)} below the ${fmtDim(swing.driverMinCeilingMm)} driver estimate. Try a slow-motion swing with a foam noodle first — does not guarantee driver safety.`,
        recoveredMm: 0,
        resolvesIssue: false,
        targetConstraint: "ceiling",
      },
    });
  }

  ranked.sort((a, b) => {
    const fatalDiff = getFatalBlockRank(a) - getFatalBlockRank(b);
    if (fatalDiff !== 0) {
      return fatalDiff;
    }
    const tierDiff = getRescuePriorityTier(a) - getRescuePriorityTier(b);
    if (tierDiff !== 0) {
      return tierDiff;
    }
    if (b.suggestion.recoveredMm !== a.suggestion.recoveredMm) {
      return b.suggestion.recoveredMm - a.suggestion.recoveredMm;
    }
    const actionDiff = Number(hasOneClickAction(b.suggestion)) - Number(hasOneClickAction(a.suggestion));
    if (actionDiff !== 0) {
      return actionDiff;
    }
    return a.suggestion.id.localeCompare(b.suggestion.id);
  });

  return ranked.map((entry) => entry.suggestion);
}
