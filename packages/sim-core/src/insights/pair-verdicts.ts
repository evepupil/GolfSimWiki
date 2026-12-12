import { STANDARD_PARAM_KEYS, type CatalogProduct, type SoftwareCompatibilityRule } from "@golfsim/catalog";
import { formatUsd, getBooleanParam, getNumberParam, getParamRecord, getStringParam } from "../param-helpers";
import { calculateThreeYearTco } from "../tco";
import { formatDualLength, formatDualSmallLength, formatShortModelName, withIndefiniteArticle } from "./format";
import { buildLaunchMonitorSpaceProfile, type SpaceRequirement } from "./space-profile";
import { REFERENCE_SCREENS, calculateThrowDistanceRange } from "./throw-table";

/** One "who should pick which" line on a head-to-head page. */

export type SpinMethod = "measured" | "calculated" | "none";

/** How a launch monitor gets spin: read directly, derived from other data, or not at all (null when unknown). */
export function resolveSpinMethod(product: CatalogProduct): SpinMethod | null {
  const record = getParamRecord(product, STANDARD_PARAM_KEYS.launchMonitor.spinRate);
  if (record?.status !== "present") {
    return null;
  }
  if (record.value === false || record.method === "unsupported") {
    return "none";
  }
  return record.method === "measured" ? "measured" : "calculated";
}

export interface PairVerdict {
  readonly id: string;
  readonly scenario: string;
  /** Slug of the better pick for this scenario, or null when both are equivalent. */
  readonly winnerSlug: string | null;
  readonly summary: string;
}

export interface PairVerdictContext {
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
  /** Third-party software used for launch monitor cost comparisons (GSPro on the live site). */
  readonly referenceSoftware: CatalogProduct | null;
}

const DEPTH_TIE_MM = 152;
const PRICE_TIE_USD = 50;
const THROW_TIE_MM = 76;

function shortName(product: CatalogProduct): string {
  return formatShortModelName(product);
}

function basisSuffix(requirement: SpaceRequirement, planningMm: number): string {
  if (requirement.basis === "official" && requirement.mm === planningMm) {
    return "published minimum";
  }
  return "GolfSimWiki estimate";
}

/** Picks the better of two optional numbers; returns null on tie, missing data or equal values. */
function pickLower(
  a: CatalogProduct,
  b: CatalogProduct,
  valueA: number | null,
  valueB: number | null,
  tie: number,
): CatalogProduct | null | undefined {
  if (valueA === null || valueB === null) {
    return undefined;
  }
  if (Math.abs(valueA - valueB) < tie) {
    return null;
  }
  return valueA < valueB ? a : b;
}

function booleanSplit(
  a: CatalogProduct,
  b: CatalogProduct,
  valueA: boolean | null,
  valueB: boolean | null,
): { readonly winner: CatalogProduct; readonly loser: CatalogProduct } | "both" | "neither" | undefined {
  if (valueA === null || valueB === null) {
    return undefined;
  }
  if (valueA && valueB) {
    return "both";
  }
  if (!valueA && !valueB) {
    return "neither";
  }
  return valueA ? { winner: a, loser: b } : { winner: b, loser: a };
}

function priceVerdict(a: CatalogProduct, b: CatalogProduct): PairVerdict | null {
  const winner = pickLower(a, b, a.msrpUsd, b.msrpUsd, PRICE_TIE_USD);
  if (winner === undefined || a.msrpUsd === null || b.msrpUsd === null) {
    return null;
  }
  if (winner === null) {
    return {
      id: "price",
      scenario: "Lowest purchase price",
      winnerSlug: null,
      summary: `Both list at about ${formatUsd(a.msrpUsd)}.`,
    };
  }
  const loser = winner === a ? b : a;
  return {
    id: "price",
    scenario: "Lowest purchase price",
    winnerSlug: winner.slug,
    summary: `${shortName(winner)} lists at ${formatUsd(winner.msrpUsd ?? 0)} vs ${formatUsd(loser.msrpUsd ?? 0)} for ${shortName(loser)}.`,
  };
}

function launchMonitorVerdicts(a: CatalogProduct, b: CatalogProduct, ctx: PairVerdictContext): PairVerdict[] {
  const verdicts: PairVerdict[] = [];
  const keys = STANDARD_PARAM_KEYS.launchMonitor;
  const profileA = buildLaunchMonitorSpaceProfile(a);
  const profileB = buildLaunchMonitorSpaceProfile(b);

  // 1. Room depth (the constraint most garages and basements hit first)
  const depthWinner = pickLower(a, b, profileA.planningDepthMm, profileB.planningDepthMm, DEPTH_TIE_MM);
  if (depthWinner === null) {
    verdicts.push({
      id: "room-depth",
      scenario: "Shorter rooms",
      winnerSlug: null,
      summary: `Both need about ${formatDualLength(profileA.planningDepthMm)} of room depth.`,
    });
  } else if (depthWinner !== undefined) {
    const winProfile = depthWinner === a ? profileA : profileB;
    const loseProfile = depthWinner === a ? profileB : profileA;
    const loser = depthWinner === a ? b : a;
    verdicts.push({
      id: "room-depth",
      scenario: "Shorter rooms",
      winnerSlug: depthWinner.slug,
      summary: `${shortName(depthWinner)} needs about ${formatDualLength(winProfile.planningDepthMm)} of room depth (${basisSuffix(winProfile.roomDepth, winProfile.planningDepthMm)}) vs ${formatDualLength(loseProfile.planningDepthMm)} for ${shortName(loser)}.`,
    });
  }

  // 2. Three-year cost with the reference third-party software
  if (ctx.referenceSoftware !== null) {
    const software = ctx.referenceSoftware;
    const ruleFor = (lm: CatalogProduct) =>
      ctx.softwareCompatibility.find(
        (rule) => rule.launchMonitorSlug === lm.slug && rule.softwareSlug === software.slug,
      );
    const ruleA = ruleFor(a);
    const ruleB = ruleFor(b);
    const supportedA = ruleA !== undefined && ruleA.supportLevel !== "unsupported";
    const supportedB = ruleB !== undefined && ruleB.supportLevel !== "unsupported";
    const tco = (lm: CatalogProduct) =>
      calculateThreeYearTco({
        hardwareProducts: [lm],
        softwareProduct: software,
        softwareCompatibility: ctx.softwareCompatibility,
      });
    if (supportedA && supportedB) {
      const tcoA = tco(a);
      const tcoB = tco(b);
      if (!tcoA.hasMissingMsrp && !tcoB.hasMissingMsrp) {
        const winner = pickLower(a, b, tcoA.threeYearTotalUsd, tcoB.threeYearTotalUsd, PRICE_TIE_USD);
        if (winner === null) {
          verdicts.push({
            id: "three-year-cost",
            scenario: `Lowest 3-year cost with ${shortName(software)}`,
            winnerSlug: null,
            summary: `Both land near ${formatUsd(tcoA.threeYearTotalUsd)} over three years including ${shortName(software)} and any required memberships.`,
          });
        } else if (winner !== undefined) {
          const winTco = winner === a ? tcoA : tcoB;
          const loseTco = winner === a ? tcoB : tcoA;
          const loser = winner === a ? b : a;
          verdicts.push({
            id: "three-year-cost",
            scenario: `Lowest 3-year cost with ${shortName(software)}`,
            winnerSlug: winner.slug,
            summary: `${shortName(winner)} totals ${formatUsd(winTco.threeYearTotalUsd)} over three years vs ${formatUsd(loseTco.threeYearTotalUsd)} for ${shortName(loser)}, counting hardware, required memberships and ${shortName(software)}.`,
          });
        }
      }
    } else if (ruleA !== undefined && ruleB !== undefined && supportedA !== supportedB) {
      const winner = supportedA ? a : b;
      const loser = supportedA ? b : a;
      verdicts.push({
        id: "three-year-cost",
        scenario: `Playing ${shortName(software)}`,
        winnerSlug: winner.slug,
        summary: `${shortName(winner)} connects to ${shortName(software)}; ${shortName(loser)} has no supported connection.`,
      });
    }
  }

  // 3. Mixed-handedness households
  const lefty = booleanSplit(
    a,
    b,
    getBooleanParam(a, keys.bothHandsSeamless),
    getBooleanParam(b, keys.bothHandsSeamless),
  );
  if (lefty === "both") {
    verdicts.push({
      id: "handedness",
      scenario: "Left- and right-handed golfers",
      winnerSlug: null,
      summary: "Both serve left- and right-handed golfers without moving the unit.",
    });
  } else if (lefty !== undefined && lefty !== "neither") {
    verdicts.push({
      id: "handedness",
      scenario: "Left- and right-handed golfers",
      winnerSlug: lefty.winner.slug,
      summary: `${shortName(lefty.winner)} works for both hands from one position; ${shortName(lefty.loser)} has to be moved to the other side of the ball.`,
    });
  }

  // 4. Narrow single-car garages
  const offset = booleanSplit(
    a,
    b,
    getBooleanParam(a, keys.supportsOffsetCalibration),
    getBooleanParam(b, keys.supportsOffsetCalibration),
  );
  if (offset !== undefined && offset !== "both" && offset !== "neither") {
    verdicts.push({
      id: "narrow-garage",
      scenario: "Narrow single-car garages",
      winnerSlug: offset.winner.slug,
      summary: `${shortName(offset.winner)} supports an off-center hitting position, which 10 ft wide bays usually need; ${shortName(offset.loser)} must stay on the target line.`,
    });
  }

  // 5. Spin measurement method
  const spinA = resolveSpinMethod(a);
  const spinB = resolveSpinMethod(b);
  if (spinA !== null && spinB !== null && spinA !== spinB) {
    const rank = { measured: 2, calculated: 1, none: 0 } as const;
    const winner = rank[spinA] > rank[spinB] ? a : b;
    const loser = winner === a ? b : a;
    const loserMethod = winner === a ? spinB : spinA;
    verdicts.push({
      id: "spin",
      scenario: "Measured ball spin",
      winnerSlug: winner.slug,
      summary: `${shortName(winner)} reads spin directly; ${shortName(loser)} ${loserMethod === "none" ? "does not report spin" : "calculates it from other launch data"}.`,
    });
  }

  // 6. Putting
  const putting = booleanSplit(
    a,
    b,
    getBooleanParam(a, keys.measuresPutting),
    getBooleanParam(b, keys.measuresPutting),
  );
  if (putting !== undefined && putting !== "both" && putting !== "neither") {
    verdicts.push({
      id: "putting",
      scenario: "Indoor putting",
      winnerSlug: putting.winner.slug,
      summary: `${shortName(putting.winner)} tracks putts; ${shortName(putting.loser)} does not.`,
    });
  }

  return verdicts;
}

/** Higher is sharper; unknown labels are left out of the verdict. */
const RESOLUTION_RANK: Readonly<Record<string, number>> = {
  WXGA: 1,
  "1080p": 2,
  WUXGA: 3,
  "4K UHD": 4,
};

function projectorVerdicts(a: CatalogProduct, b: CatalogProduct): PairVerdict[] {
  const verdicts: PairVerdict[] = [];
  const keys = STANDARD_PARAM_KEYS.projector;
  const screen = REFERENCE_SCREENS[1];
  const throwMin = (product: CatalogProduct): number | null => {
    const ratio = getNumberParam(product, keys.throwRatioMin);
    if (ratio === null || screen === undefined) {
      return null;
    }
    const aspectRaw = getParamRecord(product, keys.nativeAspectRatio);
    const aspect =
      aspectRaw?.status === "present" &&
      (aspectRaw.value === "16:9" || aspectRaw.value === "16:10" || aspectRaw.value === "4:3")
        ? aspectRaw.value
        : null;
    return calculateThrowDistanceRange(ratio, ratio, aspect, screen).minMm;
  };
  const distA = throwMin(a);
  const distB = throwMin(b);
  const closer = pickLower(a, b, distA, distB, THROW_TIE_MM);
  if (closer !== undefined && closer !== null && screen !== undefined && distA !== null && distB !== null) {
    const loser = closer === a ? b : a;
    verdicts.push({
      id: "mount-distance",
      scenario: "Mounting closer to the screen",
      winnerSlug: closer.slug,
      summary: `On ${withIndefiniteArticle(screen.label)} screen, ${shortName(closer)} can sit ${formatDualLength(closer === a ? distA : distB)} from the screen vs ${formatDualLength(closer === a ? distB : distA)} for ${shortName(loser)}.`,
    });
  }

  const lumensA = getNumberParam(a, keys.brightnessLumens);
  const lumensB = getNumberParam(b, keys.brightnessLumens);
  if (lumensA !== null && lumensB !== null && Math.abs(lumensA - lumensB) >= Math.max(lumensA, lumensB) * 0.1) {
    const winner = lumensA > lumensB ? a : b;
    const loser = winner === a ? b : a;
    verdicts.push({
      id: "brightness",
      scenario: "Rooms with ambient light",
      winnerSlug: winner.slug,
      summary: `${shortName(winner)} is rated ${Math.round(Math.max(lumensA, lumensB)).toLocaleString("en-US")} lumens vs ${Math.round(Math.min(lumensA, lumensB)).toLocaleString("en-US")} for ${shortName(loser)}.`,
    });
  }

  const resolutionA = getStringParam(a, keys.nativeResolution);
  const resolutionB = getStringParam(b, keys.nativeResolution);
  const rankA = resolutionA !== null ? (RESOLUTION_RANK[resolutionA] ?? null) : null;
  const rankB = resolutionB !== null ? (RESOLUTION_RANK[resolutionB] ?? null) : null;
  if (rankA !== null && rankB !== null && rankA !== rankB && resolutionA !== null && resolutionB !== null) {
    const winner = rankA > rankB ? a : b;
    const loser = winner === a ? b : a;
    verdicts.push({
      id: "resolution",
      scenario: "Sharpest image on a large screen",
      winnerSlug: winner.slug,
      summary: `${shortName(winner)} projects native ${winner === a ? resolutionA : resolutionB} vs ${loser === a ? resolutionA : resolutionB} for ${shortName(loser)}, which shows as finer detail on wide impact screens.`,
    });
  }

  const lightA = getStringParam(a, keys.lightSource);
  const lightB = getStringParam(b, keys.lightSource);
  const laserA = lightA !== null ? lightA.toLowerCase().includes("laser") : null;
  const laserB = lightB !== null ? lightB.toLowerCase().includes("laser") : null;
  if (laserA !== null && laserB !== null && laserA !== laserB) {
    const winner = laserA ? a : b;
    const loser = winner === a ? b : a;
    verdicts.push({
      id: "light-source",
      scenario: "Long sessions without lamp swaps",
      winnerSlug: winner.slug,
      summary: `${shortName(winner)} uses a laser light source; ${shortName(loser)} uses a lamp, which dims over time and needs replacing.`,
    });
  }

  const shift = booleanSplit(
    a,
    b,
    getBooleanParam(a, keys.supportsHorizontalLensShift),
    getBooleanParam(b, keys.supportsHorizontalLensShift),
  );
  if (shift !== undefined && shift !== "both" && shift !== "neither") {
    verdicts.push({
      id: "lens-shift",
      scenario: "Off-center ceiling mounts",
      winnerSlug: shift.winner.slug,
      summary: `${shortName(shift.winner)} has horizontal lens shift, so it can hang to the side of the swing path without a skewed image; ${shortName(shift.loser)} does not.`,
    });
  }

  const price = priceVerdict(a, b);
  if (price !== null) {
    verdicts.push(price);
  }
  return verdicts;
}

function softwareVerdicts(a: CatalogProduct, b: CatalogProduct, ctx: PairVerdictContext): PairVerdict[] {
  const verdicts: PairVerdict[] = [];
  const tcoA = calculateThreeYearTco({ hardwareProducts: [], softwareProduct: a });
  const tcoB = calculateThreeYearTco({ hardwareProducts: [], softwareProduct: b });
  const winner = pickLower(a, b, tcoA.threeYearTotalUsd, tcoB.threeYearTotalUsd, PRICE_TIE_USD);
  if (winner !== undefined && winner !== null) {
    const loser = winner === a ? b : a;
    verdicts.push({
      id: "three-year-cost",
      scenario: "Lowest 3-year software cost",
      winnerSlug: winner.slug,
      summary: `${shortName(winner)} costs ${formatUsd((winner === a ? tcoA : tcoB).threeYearTotalUsd)} over three years vs ${formatUsd((winner === a ? tcoB : tcoA).threeYearTotalUsd)} for ${shortName(loser)}.`,
    });
  }

  const supportedCount = (software: CatalogProduct): number =>
    new Set(
      ctx.softwareCompatibility
        .filter((rule) => rule.softwareSlug === software.slug && rule.supportLevel !== "unsupported")
        .map((rule) => rule.launchMonitorSlug),
    ).size;
  const countA = supportedCount(a);
  const countB = supportedCount(b);
  if (countA !== countB && (countA > 0 || countB > 0)) {
    const more = countA > countB ? a : b;
    const fewer = more === a ? b : a;
    verdicts.push({
      id: "hardware-support",
      scenario: "Widest launch monitor support",
      winnerSlug: more.slug,
      summary: `${shortName(more)} connects to ${String(Math.max(countA, countB))} launch monitors in this catalog vs ${String(Math.min(countA, countB))} for ${shortName(fewer)}.`,
    });
  }

  const offsetAim = booleanSplit(
    a,
    b,
    getBooleanParam(a, STANDARD_PARAM_KEYS.software.supportsOffsetAim),
    getBooleanParam(b, STANDARD_PARAM_KEYS.software.supportsOffsetAim),
  );
  if (offsetAim !== undefined && offsetAim !== "both" && offsetAim !== "neither") {
    verdicts.push({
      id: "offset-aim",
      scenario: "Off-center hitting in narrow bays",
      winnerSlug: offsetAim.winner.slug,
      summary: `${shortName(offsetAim.winner)} lets you shift the aim line to match an off-center ball; ${shortName(offsetAim.loser)} does not.`,
    });
  }
  return verdicts;
}

function matVerdicts(a: CatalogProduct, b: CatalogProduct): PairVerdict[] {
  const verdicts: PairVerdict[] = [];
  const thickA = getNumberParam(a, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const thickB = getNumberParam(b, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const thinner = pickLower(a, b, thickA, thickB, 3);
  if (thinner !== undefined && thinner !== null && thickA !== null && thickB !== null) {
    const loser = thinner === a ? b : a;
    verdicts.push({
      id: "thickness",
      scenario: "Low ceilings",
      winnerSlug: thinner.slug,
      summary: `${shortName(thinner)} is ${formatDualSmallLength(Math.min(thickA, thickB))} thick vs ${formatDualSmallLength(Math.max(thickA, thickB))} for ${shortName(loser)}, leaving more headroom for the swing.`,
    });
  }
  const price = priceVerdict(a, b);
  if (price !== null) {
    verdicts.push(price);
  }
  return verdicts;
}

function enclosureVerdicts(a: CatalogProduct, b: CatalogProduct): PairVerdict[] {
  const verdicts: PairVerdict[] = [];
  const keys = STANDARD_PARAM_KEYS.enclosure;
  const depthA = getNumberParam(a, keys.outerDepthMm);
  const depthB = getNumberParam(b, keys.outerDepthMm);
  const shallower = pickLower(a, b, depthA, depthB, 76);
  if (shallower !== undefined && shallower !== null && depthA !== null && depthB !== null) {
    const loser = shallower === a ? b : a;
    verdicts.push({
      id: "frame-depth",
      scenario: "Shallow rooms",
      winnerSlug: shallower.slug,
      summary: `${shortName(shallower)} takes ${formatDualLength(Math.min(depthA, depthB))} of frame depth vs ${formatDualLength(Math.max(depthA, depthB))} for ${shortName(loser)}.`,
    });
  }
  const widthA = getNumberParam(a, keys.viewableWidthMm);
  const widthB = getNumberParam(b, keys.viewableWidthMm);
  if (widthA !== null && widthB !== null && Math.abs(widthA - widthB) >= 152) {
    const wider = widthA > widthB ? a : b;
    const loser = wider === a ? b : a;
    verdicts.push({
      id: "screen-width",
      scenario: "Biggest picture",
      winnerSlug: wider.slug,
      summary: `${shortName(wider)} has ${withIndefiniteArticle(formatDualLength(Math.max(widthA, widthB)))} wide screen vs ${formatDualLength(Math.min(widthA, widthB))} for ${shortName(loser)}.`,
    });
  }
  const price = priceVerdict(a, b);
  if (price !== null) {
    verdicts.push(price);
  }
  return verdicts;
}

/**
 * Scenario-by-scenario verdicts for a curated head-to-head page, computed from catalog data only.
 * Every line names a winner (or a tie) with the numbers behind it, so comparison pages say
 * something more useful than a spec grid without any hand-written claims.
 */
export function buildPairVerdicts(a: CatalogProduct, b: CatalogProduct, ctx: PairVerdictContext): PairVerdict[] {
  if (a.category !== b.category) {
    return [];
  }
  switch (a.category) {
    case "launch-monitor":
      return launchMonitorVerdicts(a, b, ctx);
    case "projector":
      return projectorVerdicts(a, b);
    case "software":
      return softwareVerdicts(a, b, ctx);
    case "mat":
      return matVerdicts(a, b);
    case "enclosure":
      return enclosureVerdicts(a, b);
    default: {
      const price = priceVerdict(a, b);
      return price !== null ? [price] : [];
    }
  }
}
