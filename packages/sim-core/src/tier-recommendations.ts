import {
  STANDARD_PARAM_KEYS,
  type CatalogBundle,
  type CatalogProduct,
  type SoftwareCompatibilityRule,
  type UnitSystem,
} from "@golfsim/catalog";
import { evaluateSimBuild } from "./build-compatibility";
import { detectObstacleConflicts } from "./obstacles";
import { IDEAL_MIN_BALL_TO_SCREEN_MM, calculateOpticsLayout, isOverheadPlacedMonitor } from "./optics";
import {
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  getBooleanParam,
  getNumberParam,
  getStringParam,
  normalizeRoomSpec,
} from "./param-helpers";
import { accessorySolvesOverheadOpener, checkProductRoomFit } from "./product-fit";
import { MIN_OFFSET_VIABLE_WIDTH_MM, calculateSwingClearance } from "./swing";
import { calculateThreeYearTco } from "./tco";
import type { BuildCompatibilityReport, BuildTierId, RecommendedTierBuild, RoomSpec, SimBuildSelection } from "./types";

const BUDGET_MONITOR_MAX_MSRP_USD = 1800;
const BUDGET_MONITOR_FALLBACK_MAX_MSRP_USD = 3000;
const MID_MONITOR_MIN_MSRP_USD = 1500;
const MID_MONITOR_MAX_MSRP_USD = 6000;
const TOUR_MONITOR_MIN_MSRP_USD = 5500;
const TOUR_ENCLOSURE_MIN_LAYERS = 3;
const THREE_YEAR_SUB_MULTIPLIER = 3;

const TIER_DEFINITIONS: readonly { readonly id: BuildTierId; readonly label: string }[] = [
  { id: "budget", label: "Budget Value" },
  { id: "mid", label: "Mid-Range Sweet Spot" },
  { id: "tour", label: "Tour-Grade Flagship" },
];

function estimateMonitorBaseThreeYearUsd(monitor: CatalogProduct): number {
  return Math.max(0, monitor.msrpUsd ?? 0) + Math.max(0, monitor.baseVendorAnnualUsd) * THREE_YEAR_SUB_MULTIPLIER;
}

function compareMonitorsByThreeYearBaseAsc(a: CatalogProduct, b: CatalogProduct): number {
  const aHasPrice = a.msrpUsd !== null;
  const bHasPrice = b.msrpUsd !== null;
  if (aHasPrice !== bHasPrice) {
    return aHasPrice ? -1 : 1;
  }
  return estimateMonitorBaseThreeYearUsd(a) - estimateMonitorBaseThreeYearUsd(b);
}

function isGenericUnboundSoftware(
  software: CatalogProduct,
  allCatalogMonitors: readonly CatalogProduct[],
  rules: readonly SoftwareCompatibilityRule[],
): boolean {
  // Any software published under a hardware monitor brand is brand-bound
  if (allCatalogMonitors.some((lm) => lm.brandSlug === software.brandSlug)) {
    return false;
  }

  const swRules = rules.filter((rule) => rule.softwareSlug === software.slug);
  if (swRules.length > 0) {
    const monitorBySlug = new Map(allCatalogMonitors.map((lm) => [lm.slug, lm]));
    const supportedBrands = new Set<string>();
    let hasUnsupportedRule = false;
    for (const rule of swRules) {
      if (rule.supportLevel === "unsupported") {
        hasUnsupportedRule = true;
      } else {
        const lm = monitorBySlug.get(rule.launchMonitorSlug);
        if (lm !== undefined) {
          supportedBrands.add(lm.brandSlug);
        }
      }
    }
    if (hasUnsupportedRule && supportedBrands.size <= 1) {
      return false;
    }
  }

  return true;
}

function pickCompatibleSoftwareForTier(
  tier: BuildTierId,
  monitor: CatalogProduct,
  requiresOffset: boolean,
  softwareCandidates: readonly CatalogProduct[],
  allCatalogMonitors: readonly CatalogProduct[],
  rules: readonly SoftwareCompatibilityRule[],
): CatalogProduct | null {
  if (softwareCandidates.length === 0) {
    return null;
  }

  const monitorRules = rules.filter((rule) => rule.launchMonitorSlug === monitor.slug);
  const viable = softwareCandidates.filter((sw) => {
    if (requiresOffset) {
      const offsetAim = getBooleanParam(sw, STANDARD_PARAM_KEYS.software.supportsOffsetAim);
      if (offsetAim === false) {
        return false;
      }
    }
    if (monitorRules.length === 0) {
      return isGenericUnboundSoftware(sw, allCatalogMonitors, rules);
    }
    const matchingRule = monitorRules.find((rule) => rule.softwareSlug === sw.slug);
    return matchingRule !== undefined && matchingRule.supportLevel !== "unsupported";
  });

  if (viable.length === 0) {
    return null;
  }

  const sortedByThreeYearCost = [...viable].sort((a, b) => {
    const tcoA = calculateThreeYearTco({
      hardwareProducts: [monitor],
      softwareProduct: a,
      softwareCompatibility: rules,
    });
    const tcoB = calculateThreeYearTco({
      hardwareProducts: [monitor],
      softwareProduct: b,
      softwareCompatibility: rules,
    });
    if (tcoA.hasMissingMsrp !== tcoB.hasMissingMsrp) {
      return tcoA.hasMissingMsrp ? 1 : -1;
    }
    return tcoA.threeYearTotalUsd - tcoB.threeYearTotalUsd;
  });

  if (tier === "budget") {
    return sortedByThreeYearCost[0] ?? null;
  }

  // For mid and tour, prefer rich course count / GSPro-tier simulator software
  const sortedByRichness = [...viable].sort((a, b) => {
    const coursesA = getNumberParam(a, STANDARD_PARAM_KEYS.software.courseCount) ?? 0;
    const coursesB = getNumberParam(b, STANDARD_PARAM_KEYS.software.courseCount) ?? 0;
    if (coursesB !== coursesA) {
      return coursesB - coursesA;
    }
    const priceA = a.softwareAnnualUsd ?? a.msrpUsd ?? -1;
    const priceB = b.softwareAnnualUsd ?? b.msrpUsd ?? -1;
    return priceB - priceA;
  });

  return sortedByRichness[0] ?? null;
}

function sortItemsWithPricedFirst<T extends CatalogProduct>(items: readonly T[]): readonly T[] {
  return [...items].sort((a, b) => {
    const aHasPrice = a.msrpUsd !== null;
    const bHasPrice = b.msrpUsd !== null;
    if (aHasPrice !== bHasPrice) {
      return aHasPrice ? -1 : 1;
    }
    return (a.msrpUsd ?? 0) - (b.msrpUsd ?? 0);
  });
}

function pickTierItemByPrice<T extends CatalogProduct>(
  items: readonly T[],
  tier: BuildTierId,
  tourPredicate?: (item: T) => boolean,
): T | null {
  if (items.length === 0) {
    return null;
  }
  const sorted = sortItemsWithPricedFirst(items);
  const priced = sorted.filter((item) => item.msrpUsd !== null);
  const pool = priced.length > 0 ? priced : sorted;

  if (tier === "budget") {
    return pool[0] ?? null;
  }
  if (tier === "tour") {
    if (tourPredicate !== undefined) {
      const tourMatches = pool.filter(tourPredicate);
      if (tourMatches.length > 0) {
        return tourMatches[tourMatches.length - 1] ?? null;
      }
    }
    return pool[pool.length - 1] ?? null;
  }
  const midIndex = Math.floor((pool.length - 1) / 2);
  return pool[midIndex] ?? null;
}

function selectTierMonitors(
  sortedFittingMonitors: readonly CatalogProduct[],
  allCatalogMonitors: readonly CatalogProduct[],
  tier: BuildTierId,
): readonly CatalogProduct[] {
  const allTourCatalog = allCatalogMonitors.filter(
    (lm) => isOverheadPlacedMonitor(lm) || (lm.msrpUsd !== null && lm.msrpUsd >= TOUR_MONITOR_MIN_MSRP_USD),
  );
  const fittingTour = sortedFittingMonitors.filter(
    (lm) => isOverheadPlacedMonitor(lm) || (lm.msrpUsd !== null && lm.msrpUsd >= TOUR_MONITOR_MIN_MSRP_USD),
  );

  const budgetPrimary =
    sortedFittingMonitors.find((lm) => lm.msrpUsd !== null && lm.msrpUsd <= BUDGET_MONITOR_MAX_MSRP_USD) ??
    sortedFittingMonitors.find(
      (lm) => lm.msrpUsd !== null && lm.msrpUsd <= BUDGET_MONITOR_FALLBACK_MAX_MSRP_USD && !isOverheadPlacedMonitor(lm),
    ) ??
    sortedFittingMonitors.find((lm) => lm.msrpUsd === null && !isOverheadPlacedMonitor(lm)) ??
    null;

  const midCandidates = sortedFittingMonitors.filter(
    (lm) =>
      lm.slug !== budgetPrimary?.slug &&
      lm.msrpUsd !== null &&
      lm.msrpUsd > MID_MONITOR_MIN_MSRP_USD &&
      lm.msrpUsd < MID_MONITOR_MAX_MSRP_USD &&
      !isOverheadPlacedMonitor(lm),
  );
  const midPrimary =
    (midCandidates.length > 0 ? midCandidates[Math.floor((midCandidates.length - 1) / 2)] : null) ??
    sortedFittingMonitors.find((lm) => lm.slug !== budgetPrimary?.slug && !isOverheadPlacedMonitor(lm)) ??
    null;

  let tourPrimary: CatalogProduct | null = null;
  if (fittingTour.length > 0) {
    const fittingOverhead = fittingTour.filter((lm) => isOverheadPlacedMonitor(lm));
    const pool = fittingOverhead.length > 0 ? fittingOverhead : fittingTour;
    tourPrimary = pool[pool.length - 1] ?? null;
  } else if (allTourCatalog.length === 0 && sortedFittingMonitors.length >= 3) {
    const candidate = sortedFittingMonitors[sortedFittingMonitors.length - 1] ?? null;
    if (candidate !== null && candidate.slug !== budgetPrimary?.slug && candidate.slug !== midPrimary?.slug) {
      tourPrimary = candidate;
    }
  }

  if (tier === "budget") {
    const fallbacks = sortedFittingMonitors.filter(
      (lm) =>
        lm.slug !== budgetPrimary?.slug &&
        (lm.msrpUsd === null || lm.msrpUsd <= BUDGET_MONITOR_FALLBACK_MAX_MSRP_USD) &&
        !isOverheadPlacedMonitor(lm),
    );
    return budgetPrimary !== null ? [budgetPrimary, ...fallbacks] : fallbacks;
  }

  if (tier === "mid") {
    const fallbacks = sortedFittingMonitors.filter(
      (lm) => lm.slug !== midPrimary?.slug && lm.slug !== budgetPrimary?.slug && !isOverheadPlacedMonitor(lm),
    );
    return midPrimary !== null ? [midPrimary, ...fallbacks] : fallbacks;
  }

  const tourFallbacks =
    fittingTour.length > 0 ? [...fittingTour].reverse().filter((lm) => lm.slug !== tourPrimary?.slug) : [];
  return tourPrimary !== null ? [tourPrimary, ...tourFallbacks] : tourFallbacks;
}

function buildOrderedMatCandidates(
  preferredMatPool: readonly CatalogProduct[],
  allFittingMats: readonly CatalogProduct[],
  tier: BuildTierId,
): readonly (CatalogProduct | null)[] {
  const primary = pickTierItemByPrice(
    preferredMatPool,
    tier,
    (m) => getBooleanParam(m, STANDARD_PARAM_KEYS.mat.replaceableHittingStrip) === true,
  );
  const ordered: CatalogProduct[] = [];
  const seen = new Set<string>();
  const add = (item: CatalogProduct | null) => {
    if (item !== null && !seen.has(item.slug)) {
      seen.add(item.slug);
      ordered.push(item);
    }
  };
  add(primary);
  for (const item of sortItemsWithPricedFirst(preferredMatPool)) {
    add(item);
  }
  for (const item of sortItemsWithPricedFirst(allFittingMats)) {
    add(item);
  }
  return ordered.length > 0 ? ordered : [null];
}

function buildOrderedEnclosureCandidates(
  preferredEnclosurePool: readonly CatalogProduct[],
  allFittingEnclosures: readonly CatalogProduct[],
  tier: BuildTierId,
): readonly (CatalogProduct | null)[] {
  const primary = pickTierItemByPrice(
    preferredEnclosurePool,
    tier,
    (enc) => (getNumberParam(enc, STANDARD_PARAM_KEYS.enclosure.screenLayers) ?? 1) >= TOUR_ENCLOSURE_MIN_LAYERS,
  );
  const ordered: (CatalogProduct | null)[] = [];
  const seen = new Set<string>();
  const add = (item: CatalogProduct | null) => {
    if (item !== null && !seen.has(item.slug)) {
      seen.add(item.slug);
      ordered.push(item);
    }
  };
  add(primary);
  for (const item of sortItemsWithPricedFirst(preferredEnclosurePool)) {
    add(item);
  }
  for (const item of sortItemsWithPricedFirst(allFittingEnclosures)) {
    add(item);
  }
  ordered.push(null);
  return ordered;
}

function classifyBuildConflicts(
  normalizedRoom: RoomSpec,
  report: BuildCompatibilityReport,
  hasDriverSafeMatOption: boolean,
  hasAnyCatalogProjectors: boolean,
  jackshaftAccessory: CatalogProduct | null,
  unitSystem: UnitSystem,
): {
  readonly roomLimitedReasons: readonly string[];
  readonly productConflicts: readonly string[];
} {
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSigned = (mm: number, decimals = 1) => formatSignedMarginByUnit(mm, decimals, unitSystem);
  const fmtOffset = (mm: number) => formatNonZeroOffsetByUnit(mm, unitSystem);

  const roomLimitedReasons: string[] = [];
  const productConflicts: string[] = [];

  const { swing, obstacles, optics } = report.roomEvaluation;
  const { mat, enclosure, launchMonitor, projector } = report.resolvedProducts;
  const openerSolved = accessorySolvesOverheadOpener(report.resolvedProducts.accessory);

  if (!swing.canSwingDriver) {
    if (hasDriverSafeMatOption) {
      productConflicts.push("Selected hitting mat thickness blocks driver swing that thinner catalog mats allow.");
    } else {
      roomLimitedReasons.push(
        `Irons only: room effective ceiling (${fmtDim(swing.effectiveCeilingMm)}) is below driver minimum (${fmtDim(swing.driverMinCeilingMm)}); irons fit cleanly.`,
      );
    }
  } else if (swing.ceilingStatus === "warn") {
    roomLimitedReasons.push(
      `Tight driver ceiling (${fmtSigned(swing.driverMarginMm, 1)} above driver minimum, below comfort buffer).`,
    );
  }

  if (swing.lateralStatus === "warn") {
    roomLimitedReasons.push(
      normalizedRoom.handedness === "both"
        ? `Split RH/LH hitting positions required (${fmtOffset(swing.recommendedOffsetMm)} each side of center).`
        : `Narrow usable width (${fmtDim(swing.usableWidthMm)}) requires ${fmtOffset(swing.recommendedOffsetMm)} ${swing.offsetDirection} hitting offset.`,
    );
  }

  if (optics.depthStatus === "warn") {
    roomLimitedReasons.push(
      `Compact room depth (${fmtDim(report.effectiveRoom.depthMm)}) limits ball-to-screen flight below ${fmtDim(IDEAL_MIN_BALL_TO_SCREEN_MM)} ideal.`,
    );
  }

  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener" && openerSolved) {
      continue;
    }
    if (conflict.kind === "overhead_garage_opener" && jackshaftAccessory !== null && !openerSolved) {
      productConflicts.push("Overhead garage opener conflict could be solved by a jackshaft opener.");
    } else {
      roomLimitedReasons.push(conflict.detail);
    }
  }

  if (mat !== null) {
    const matFit = checkProductRoomFit(mat, normalizedRoom, enclosure, unitSystem);
    if (!matFit.fits) {
      productConflicts.push(...matFit.reasons);
    }
  }

  if (enclosure !== null) {
    const encFit = checkProductRoomFit(enclosure, report.effectiveRoom, null, unitSystem);
    if (!encFit.fits) {
      productConflicts.push(...encFit.reasons);
    } else if (!optics.enclosureFitsRoom) {
      productConflicts.push("Selected enclosure outer frame exceeds room limits.");
    }
  }

  if (launchMonitor !== null) {
    const lmFit = checkProductRoomFit(launchMonitor, report.effectiveRoom, enclosure, unitSystem);
    if (!lmFit.fits) {
      productConflicts.push(...lmFit.reasons);
    } else if (optics.depthStatus === "danger") {
      productConflicts.push(
        `${launchMonitor.modelName} leaves insufficient depth behind the ball or screen in this ${fmtDim(report.effectiveRoom.depthMm)} room.`,
      );
    }
  }

  if (projector !== null) {
    if (!optics.throwFitsRoomDepth) {
      productConflicts.push(`${projector.modelName} minimum throw (${fmtDim(optics.throwMinMm)}) exceeds room depth.`);
    }
    if (optics.shadowStatus === "danger") {
      productConflicts.push(`${projector.modelName} casts an unmitigated player shadow without horizontal lens shift.`);
    }
    if (optics.overheadMonitorCollision?.status === "danger") {
      productConflicts.push(optics.overheadMonitorCollision.detail);
    }
  } else if (hasAnyCatalogProjectors) {
    productConflicts.push("No projector in the catalog satisfies throw and shadow clearance with this setup.");
  }

  const swCheck = report.checks.find((c) => c.id === "software_link");
  if (swCheck?.status === "danger") {
    productConflicts.push(swCheck.summary);
  }
  const offsetCheck = report.checks.find((c) => c.id === "offset_and_handedness");
  if (offsetCheck?.status === "danger") {
    productConflicts.push(offsetCheck.summary);
  }

  return { roomLimitedReasons, productConflicts };
}

/**
 * Filters the catalog against the user's exact room dimensions, ceiling height, and handedness,
 * then assembles Budget, Mid-Range, and Tour-Grade full-room builds.
 * Distinguishes inherent room limitations (`roomLimitedReasons`) from avoidable product conflicts (`productConflicts`).
 */
export function recommendThreeTierBuilds(
  rawRoom: RoomSpec,
  bundle: CatalogBundle,
  unitSystem: UnitSystem = "imperial",
): readonly RecommendedTierBuild[] {
  const normalizedRoom = normalizeRoomSpec(rawRoom);
  const baseSwing = calculateSwingClearance(normalizedRoom);
  const baseObstacles = detectObstacleConflicts(normalizedRoom, baseSwing, unitSystem);
  const baseOptics = calculateOpticsLayout(normalizedRoom, baseSwing);
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const activeProducts = bundle.products.filter((product) => product.availability !== "discontinued");

  const allCatalogMonitors = bundle.products.filter((product) => product.category === "launch-monitor");
  const allMonitors = activeProducts.filter((product) => product.category === "launch-monitor");
  const allEnclosures = activeProducts.filter((product) => product.category === "enclosure");
  const allProjectors = activeProducts.filter((product) => product.category === "projector");
  const allMats = activeProducts.filter((product) => product.category === "mat");
  const allSoftware = activeProducts.filter((product) => product.category === "software");
  const allAccessories = activeProducts.filter((product) => product.category === "accessory");

  const jackshaftAccessory = normalizedRoom.obstacles.hasOverheadGarageOpener
    ? (allAccessories.find(
        (acc) => accessorySolvesOverheadOpener(acc) && checkProductRoomFit(acc, normalizedRoom, null, unitSystem).fits,
      ) ?? null)
    : null;

  const emptyReport = evaluateSimBuild(normalizedRoom, {}, bundle, unitSystem);

  // Room itself cannot support basic indoor play (< 9' width, < iron ceiling, or < basic 14' depth)
  if (baseSwing.lateralStatus === "danger" || !baseSwing.canSwingIrons || baseOptics.depthStatus === "danger") {
    let roomBlockReason: string;
    if (baseSwing.lateralStatus === "danger") {
      roomBlockReason = `Usable room width (${fmtDim(baseSwing.usableWidthMm)}) is below the ${fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM)} minimum required for safe indoor swings.`;
    } else if (!baseSwing.canSwingIrons) {
      roomBlockReason = `Effective ceiling (${fmtDim(baseSwing.effectiveCeilingMm)}) is below iron swing minimum.`;
    } else {
      roomBlockReason = `Room depth (${fmtDim(normalizedRoom.depthMm)}) is below the minimum needed for screen buffer, ball flight, and rear backswing.`;
    }

    return TIER_DEFINITIONS.map((tierInfo) => ({
      tier: tierInfo.id,
      label: tierInfo.label,
      available: false,
      unavailableReason: roomBlockReason,
      note: roomBlockReason,
      selection: {},
      report: emptyReport,
      roomLimitedReasons: [roomBlockReason],
      productConflicts: [],
    }));
  }

  // 1. Pre-filter mats & enclosures at room level
  const fittingMats = allMats.filter((mat) => checkProductRoomFit(mat, normalizedRoom, null, unitSystem).fits);
  const driverSafeMats = fittingMats.filter((mat) => {
    const thickness = getNumberParam(mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    if (thickness === null) {
      return true;
    }
    return calculateSwingClearance(normalizeRoomSpec({ ...normalizedRoom, matThicknessMm: Math.round(thickness) }))
      .canSwingDriver;
  });
  const preferredMatPool = driverSafeMats.length > 0 ? driverSafeMats : fittingMats;

  const fittingEnclosures = allEnclosures.filter(
    (enc) => checkProductRoomFit(enc, normalizedRoom, null, unitSystem).fits,
  );
  const aspectMatchedEnclosures = fittingEnclosures.filter(
    (enc) => getStringParam(enc, STANDARD_PARAM_KEYS.enclosure.aspectRatio) === normalizedRoom.targetAspectRatio,
  );
  const preferredEnclosurePool = aspectMatchedEnclosures.length > 0 ? aspectMatchedEnclosures : fittingEnclosures;

  const is4kProjector = (proj: CatalogProduct): boolean => {
    const res = (getStringParam(proj, STANDARD_PARAM_KEYS.projector.nativeResolution) ?? "").toLowerCase();
    return res.includes("4k") || res.includes("2160") || res.includes("uhd");
  };

  return TIER_DEFINITIONS.map((tierInfo) => {
    const matCandidates = buildOrderedMatCandidates(preferredMatPool, fittingMats, tierInfo.id);
    const enclosureCandidates = buildOrderedEnclosureCandidates(preferredEnclosurePool, fittingEnclosures, tierInfo.id);

    let bestCandidate: {
      readonly selection: SimBuildSelection;
      readonly report: BuildCompatibilityReport;
      readonly roomLimitedReasons: readonly string[];
      readonly productConflicts: readonly string[];
    } | null = null;

    outer: for (const mat of matCandidates) {
      const matThicknessMm = getNumberParam(mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
      const tierRoom =
        matThicknessMm !== null
          ? normalizeRoomSpec({ ...normalizedRoom, matThicknessMm: Math.round(matThicknessMm) })
          : normalizedRoom;
      const tierSwing = calculateSwingClearance(tierRoom);

      if (!tierSwing.canSwingIrons) {
        continue;
      }
      if (driverSafeMats.length > 0 && !tierSwing.canSwingDriver) {
        continue;
      }

      for (const enclosure of enclosureCandidates) {
        const fittingMonitorsRaw = allMonitors.filter((lm) => {
          if (!checkProductRoomFit(lm, tierRoom, enclosure, unitSystem).fits) {
            return false;
          }
          const opticsWithLm = calculateOpticsLayout(tierRoom, tierSwing, {
            enclosure,
            launchMonitor: lm,
          });
          if (opticsWithLm.depthStatus === "danger") {
            return false;
          }
          if (tierSwing.recommendedOffsetMm > 0) {
            const supportsOffset = getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration);
            if (supportsOffset === false) {
              return false;
            }
          }
          return true;
        });

        const seamlessMonitors =
          tierRoom.handedness === "both"
            ? fittingMonitorsRaw.filter(
                (lm) => getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless) !== false,
              )
            : fittingMonitorsRaw;
        const candidateMonitors = seamlessMonitors.length > 0 ? seamlessMonitors : fittingMonitorsRaw;
        const sortedFittingMonitors = [...candidateMonitors].sort(compareMonitorsByThreeYearBaseAsc);

        const tierMonitors = selectTierMonitors(sortedFittingMonitors, allMonitors, tierInfo.id);
        for (const monitor of tierMonitors) {
          const fittingProjectors = allProjectors.filter((proj) => {
            const opticsWithGear = calculateOpticsLayout(tierRoom, tierSwing, {
              enclosure,
              projector: proj,
              launchMonitor: monitor,
              unitSystem,
            });
            return (
              opticsWithGear.throwFitsRoomDepth &&
              opticsWithGear.shadowStatus !== "danger" &&
              opticsWithGear.overheadMonitorCollision?.status !== "danger"
            );
          });
          const projector = pickTierItemByPrice(fittingProjectors, tierInfo.id, is4kProjector);

          if (allProjectors.length > 0 && projector === null) {
            continue;
          }

          const software = pickCompatibleSoftwareForTier(
            tierInfo.id,
            monitor,
            tierSwing.recommendedOffsetMm > 0,
            allSoftware,
            allCatalogMonitors,
            bundle.softwareCompatibility,
          );

          const selection: SimBuildSelection = {
            launchMonitorSlug: monitor.slug,
            ...(enclosure !== null ? { enclosureSlug: enclosure.slug } : {}),
            ...(projector !== null ? { projectorSlug: projector.slug } : {}),
            ...(mat !== null ? { matSlug: mat.slug } : {}),
            ...(software !== null ? { softwareSlug: software.slug } : {}),
            ...(jackshaftAccessory !== null ? { accessorySlug: jackshaftAccessory.slug } : {}),
          };

          const report = evaluateSimBuild(normalizedRoom, selection, bundle, unitSystem);
          const classified = classifyBuildConflicts(
            normalizedRoom,
            report,
            driverSafeMats.length > 0,
            allProjectors.length > 0,
            jackshaftAccessory,
            unitSystem,
          );

          if (classified.productConflicts.length === 0) {
            bestCandidate = {
              selection,
              report,
              roomLimitedReasons: classified.roomLimitedReasons,
              productConflicts: classified.productConflicts,
            };
            break outer;
          }

          bestCandidate ??= {
            selection,
            report,
            roomLimitedReasons: classified.roomLimitedReasons,
            productConflicts: classified.productConflicts,
          };
        }
      }
    }

    if (bestCandidate === null || bestCandidate.productConflicts.length > 0) {
      const failurePool =
        tierInfo.id === "budget"
          ? allMonitors.filter((lm) => lm.msrpUsd !== null && lm.msrpUsd <= BUDGET_MONITOR_FALLBACK_MAX_MSRP_USD)
          : tierInfo.id === "mid"
            ? allMonitors.filter(
                (lm) =>
                  lm.msrpUsd !== null && lm.msrpUsd > MID_MONITOR_MIN_MSRP_USD && lm.msrpUsd < MID_MONITOR_MAX_MSRP_USD,
              )
            : allMonitors.filter(
                (lm) => isOverheadPlacedMonitor(lm) || (lm.msrpUsd !== null && lm.msrpUsd >= TOUR_MONITOR_MIN_MSRP_USD),
              );

      const fallbackPool = failurePool.length > 0 ? failurePool : allMonitors;
      const sampleRejection = fallbackPool
        .map((candidate) =>
          checkProductRoomFit(candidate, normalizedRoom, preferredEnclosurePool[0] ?? null, unitSystem),
        )
        .find((res) => !res.fits && res.reasons.length > 0);

      const reason =
        bestCandidate?.productConflicts[0] ??
        sampleRejection?.reasons[0] ??
        `No ${tierInfo.label.toLowerCase()} build in the catalog fits ${fmtDim(normalizedRoom.widthMm)} W x ${fmtDim(normalizedRoom.depthMm)} D x ${fmtDim(normalizedRoom.ceilingMm)} H cleanly.`;

      const roomLimitedFallback: string[] = [];
      if (!baseSwing.canSwingDriver) {
        roomLimitedFallback.push(
          `Irons only: room effective ceiling (${fmtDim(baseSwing.effectiveCeilingMm)}) is below driver minimum (${fmtDim(baseSwing.driverMinCeilingMm)}).`,
        );
      }
      for (const conflict of baseObstacles) {
        if (conflict.kind !== "overhead_garage_opener" || jackshaftAccessory === null) {
          roomLimitedFallback.push(conflict.detail);
        }
      }

      return {
        tier: tierInfo.id,
        label: tierInfo.label,
        available: false,
        unavailableReason: reason,
        note: reason,
        selection: {},
        report: emptyReport,
        roomLimitedReasons: bestCandidate?.roomLimitedReasons ?? roomLimitedFallback,
        productConflicts: bestCandidate?.productConflicts ?? [reason],
      };
    }

    const note =
      tierInfo.id === "budget"
        ? "Lowest 3-year ownership cost that physically fits your space without hidden wall/depth collisions."
        : tierInfo.id === "mid"
          ? "Balanced accuracy, low-latency camera tracking, and short-throw optics tailored to your room."
          : "Overhead/flagship tracking paired with high-resolution optics for seamless tour-level simulation.";

    return {
      tier: tierInfo.id,
      label: tierInfo.label,
      available: true,
      unavailableReason: null,
      note,
      selection: bestCandidate.selection,
      report: bestCandidate.report,
      roomLimitedReasons: bestCandidate.roomLimitedReasons,
      productConflicts: [],
    };
  });
}
