import {
  STANDARD_PARAM_KEYS,
  type CatalogBundle,
  type CatalogProduct,
  type CategoryId,
  type SoftwareCompatibilityRule,
  type UnitSystem,
} from "@golfsim/catalog";
import { evaluateRoom } from "./blueprint";
import {
  DEFAULT_ENCLOSURE_OUTER_DEPTH_MM,
  DEFAULT_REAR_WALL_BUFFER_MM,
  MIN_BALL_TO_SCREEN_MM,
  MIN_REAR_BACKSWING_DEPTH_MM,
  calculateOpticsLayout,
} from "./optics";
import {
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  formatUsd,
  getBooleanParam,
  getMissingParamReason,
  getNumberParam,
  getStringListParam,
  getStringParam,
  worstSafetyStatus,
} from "./param-helpers";
import {
  BOTH_HANDS_CENTER_MIN_WIDTH_MM,
  calculateSwingClearance,
  MIN_OFFSET_VIABLE_WIDTH_MM,
  SINGLE_HAND_CENTER_MIN_WIDTH_MM,
} from "./swing";
import { calculateThreeYearTco } from "./tco";
import type {
  BuildCompatibilityReport,
  BuildTierId,
  CompatibilityCheckItem,
  ObstacleConflict,
  OpticsLayoutResult,
  RecommendedTierBuild,
  ResolvedBuildProducts,
  RoomSpec,
  SafetyStatus,
  SimBuildSelection,
  SwingClearanceResult,
  ThreeYearTcoResult,
} from "./types";

export interface ProductRoomFitResult {
  readonly fits: boolean;
  readonly status: SafetyStatus;
  readonly reasons: readonly string[];
}

function findProduct(
  bundle: CatalogBundle,
  category: CategoryId,
  slug: string | null | undefined,
): CatalogProduct | null {
  if (slug === null || slug === undefined || slug === "") {
    return null;
  }
  return bundle.products.find((item) => item.category === category && item.slug === slug) ?? null;
}

function isRearPlacedMonitor(product: CatalogProduct): boolean {
  const placement = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement) ?? "").toLowerCase();
  const tech = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.trackingTech) ?? "").toLowerCase();
  const unitToBallMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

  if (placement.includes("rear") || placement.includes("behind")) {
    return true;
  }
  if (placement.includes("side") || placement.includes("overhead") || placement.includes("ceiling")) {
    return false;
  }
  if (tech.includes("radar") || tech.includes("doppler")) {
    return true;
  }
  return unitToBallMinMm !== null && unitToBallMinMm >= 1300;
}

function isOverheadPlacedMonitor(product: CatalogProduct): boolean {
  const placement = (getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement) ?? "").toLowerCase();
  return placement.includes("overhead") || placement.includes("ceiling");
}

function accessorySolvesOverheadOpener(accessory: CatalogProduct | null): boolean {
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
 * Evaluates whether an individual hardware product physically fits a given room specification.
 * Used both by category list room-filtering and the 3-tier build recommender.
 */
export function checkProductRoomFit(
  product: CatalogProduct,
  room: RoomSpec,
  referenceEnclosure?: CatalogProduct | null,
  unitSystem: UnitSystem = "imperial",
): ProductRoomFitResult {
  const swing = calculateSwingClearance(room);
  const reasons: string[] = [];
  let status: SafetyStatus = "safe";
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);

  const rearBufferMm =
    getNumberParam(referenceEnclosure, STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm) ?? DEFAULT_REAR_WALL_BUFFER_MM;

  if (product.category === "launch-monitor") {
    const minDepthMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
    const minWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm);
    const minCeilingMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
    const ballToScreenMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm);
    const unitToBallMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

    if (minDepthMm !== null && room.depthMm < minDepthMm) {
      status = "danger";
      reasons.push(`Needs ${fmtDim(minDepthMm)} room depth (room is ${fmtDim(room.depthMm)}).`);
    }

    if (isRearPlacedMonitor(product)) {
      const flightNeededMm = Math.max(MIN_BALL_TO_SCREEN_MM, ballToScreenMinMm ?? MIN_BALL_TO_SCREEN_MM);
      const rearUnitNeededMm = unitToBallMinMm ?? 2134;
      const totalRequiredDepthMm = rearBufferMm + flightNeededMm + rearUnitNeededMm;
      if (room.depthMm < totalRequiredDepthMm) {
        status = "danger";
        reasons.push(
          `Rear radar requires ${fmtDim(totalRequiredDepthMm)} total depth (${fmtSmall(rearBufferMm, 0)} screen buffer + ${fmtDim(flightNeededMm)} ball flight + ${fmtDim(rearUnitNeededMm)} behind ball).`,
        );
      }
    } else if (ballToScreenMinMm !== null) {
      const totalFrontDepthNeededMm = rearBufferMm + ballToScreenMinMm + MIN_REAR_BACKSWING_DEPTH_MM;
      if (room.depthMm < totalFrontDepthNeededMm) {
        status = "danger";
        reasons.push(
          `Minimum ball-to-screen distance (${fmtDim(ballToScreenMinMm)}) leaves insufficient backswing depth in ${fmtDim(room.depthMm)} room.`,
        );
      }
    }

    if (minCeilingMm !== null && room.ceilingMm < minCeilingMm) {
      status = "danger";
      reasons.push(`Requires ${fmtDim(minCeilingMm)} ceiling height (room is ${fmtDim(room.ceilingMm)}).`);
    }

    if (minWidthMm !== null && swing.usableWidthMm < minWidthMm) {
      status = "danger";
      reasons.push(`Requires ${fmtDim(minWidthMm)} usable width (room has ${fmtDim(swing.usableWidthMm)}).`);
    }

    const depthMissingReason = getMissingParamReason(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
    if (
      status !== "danger" &&
      minDepthMm === null &&
      unitToBallMinMm === null &&
      (depthMissingReason === "conflicting" || depthMissingReason === "not_disclosed")
    ) {
      status = worstSafetyStatus([status, "warn"]);
      reasons.push("Minimum room depth is not officially disclosed or has conflicting manufacturer figures.");
    }

    if (room.handedness === "both") {
      const seamless = getBooleanParam(product, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless);
      if (seamless === false) {
        status = worstSafetyStatus([status, "warn"]);
        reasons.push("Side-mounted floor unit must be physically moved between right- and left-handed golfers.");
      }
    }
  } else if (product.category === "enclosure") {
    const outerWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerWidthMm);
    const outerHeightMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerHeightMm);
    const outerDepthMm =
      getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerDepthMm) ?? DEFAULT_ENCLOSURE_OUTER_DEPTH_MM;
    const encRearBufferMm =
      getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm) ?? DEFAULT_REAR_WALL_BUFFER_MM;

    if (outerWidthMm !== null && outerWidthMm > swing.usableWidthMm) {
      status = "danger";
      reasons.push(
        `Enclosure outer width (${fmtDim(outerWidthMm)}) exceeds usable bay width (${fmtDim(swing.usableWidthMm)}).`,
      );
    }
    if (outerHeightMm !== null && outerHeightMm > room.ceilingMm) {
      status = "danger";
      reasons.push(
        `Enclosure outer height (${fmtDim(outerHeightMm)}) exceeds room ceiling (${fmtDim(room.ceilingMm)}).`,
      );
    }
    if (encRearBufferMm + outerDepthMm > room.depthMm - MIN_REAR_BACKSWING_DEPTH_MM) {
      status = "danger";
      reasons.push("Enclosure canopy depth leaves insufficient room depth for hitting station.");
    }
  } else if (product.category === "projector") {
    const optics = calculateOpticsLayout(room, swing, {
      enclosure: referenceEnclosure ?? null,
      projector: product,
    });
    if (!optics.throwFitsRoomDepth) {
      status = "danger";
      reasons.push(`Minimum throw distance (${fmtDim(optics.throwMinMm)}) exceeds available room depth.`);
    } else if (optics.shadowStatus === "danger") {
      status = "danger";
      reasons.push(
        "Rear throw angle cuts through golfer shoulder height without horizontal lens shift, casting a screen shadow.",
      );
    } else if (optics.shadowStatus === "warn") {
      status = "warn";
      reasons.push("Requires off-center mount with horizontal lens shift to avoid player shadow.");
    }
  } else if (product.category === "mat") {
    const matWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matWidthMm);
    const matLengthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matLengthMm);
    const thicknessMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm);

    if (matWidthMm !== null && matWidthMm > swing.usableWidthMm) {
      status = "danger";
      reasons.push(`Mat width (${fmtDim(matWidthMm)}) exceeds usable width (${fmtDim(swing.usableWidthMm)}).`);
    }
    if (matLengthMm !== null && matLengthMm > room.depthMm - rearBufferMm - 600) {
      status = "danger";
      reasons.push("Mat length exceeds available floor depth behind screen.");
    }
    if (thicknessMm !== null) {
      const swingWithMat = calculateSwingClearance({ ...room, matThicknessMm: Math.round(thicknessMm) });
      if (!swingWithMat.canSwingIrons) {
        status = "danger";
        reasons.push(`${fmtSmall(thicknessMm, 1)} mat thickness leaves insufficient ceiling height even for irons.`);
      } else if (!swingWithMat.canSwingDriver && swing.canSwingDriver) {
        status = worstSafetyStatus([status, "warn"]);
        reasons.push(`${fmtSmall(thicknessMm, 1)} thick mat reduces effective ceiling below driver threshold.`);
      }
    }
  } else if (product.category === "accessory") {
    const reqSideMm = getNumberParam(product, STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm);
    const maxWallSideMm = Math.max(room.obstacles.sideClearanceLeftMm, room.obstacles.sideClearanceRightMm, 305);
    if (reqSideMm !== null && reqSideMm > room.widthMm && reqSideMm > maxWallSideMm) {
      status = "danger";
      reasons.push(`Requires ${fmtSmall(reqSideMm, 0)} side mounting clearance.`);
    }
  }

  return {
    fits: status !== "danger",
    status,
    reasons,
  };
}

function buildSpaceFitCheck(
  effectiveRoom: RoomSpec,
  swing: SwingClearanceResult,
  obstacles: readonly ObstacleConflict[],
  optics: OpticsLayoutResult,
  resolved: ResolvedBuildProducts,
  unitSystem: UnitSystem = "imperial",
): CompatibilityCheckItem {
  const details: string[] = [];
  const statuses: SafetyStatus[] = [swing.ceilingStatus, swing.lateralStatus, optics.depthStatus];
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);
  const fmtSigned = (mm: number, decimals = 1) => formatSignedMarginByUnit(mm, decimals, unitSystem);

  if (swing.canSwingDriver) {
    details.push(
      `Effective ceiling after ${fmtSmall(effectiveRoom.matThicknessMm, 1)} mat is ${fmtDim(swing.effectiveCeilingMm)} (${fmtSigned(swing.driverMarginMm, 1)} driver margin).`,
    );
  } else if (swing.canSwingIrons) {
    details.push(
      `Effective ceiling after ${fmtSmall(effectiveRoom.matThicknessMm, 1)} mat is ${fmtDim(swing.effectiveCeilingMm)} (${fmtSigned(swing.driverMarginMm, 1)} short for driver; irons fit).`,
    );
  } else {
    details.push(
      `Effective ceiling (${fmtDim(swing.effectiveCeilingMm)}) is too low for both driver and full iron swings.`,
    );
  }

  const openerSolved = accessorySolvesOverheadOpener(resolved.accessory);
  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener" && openerSolved) {
      details.push(
        `Overhead garage opener conflict resolved by ${resolved.accessory?.brandName ?? ""} ${resolved.accessory?.modelName ?? "jackshaft opener"}.`.trim(),
      );
    } else {
      statuses.push(conflict.severity);
      details.push(conflict.detail);
    }
  }

  if (resolved.enclosure !== null) {
    const encFit = checkProductRoomFit(resolved.enclosure, effectiveRoom, null, unitSystem);
    statuses.push(encFit.status);
    if (encFit.reasons.length > 0) {
      details.push(...encFit.reasons);
    } else {
      details.push(
        `${resolved.enclosure.modelName} outer frame (${fmtDim(optics.enclosureOuterWidthMm)} W x ${fmtDim(optics.enclosureOuterHeightMm)} H) fits with ${fmtSmall(optics.rearWallBufferMm, 0)} rear wall buffer.`,
      );
    }
  }

  if (resolved.launchMonitor !== null) {
    const lmFit = checkProductRoomFit(resolved.launchMonitor, effectiveRoom, resolved.enclosure, unitSystem);
    // Separate handedness warning from pure physical space check
    const spatialReasons = lmFit.reasons.filter((reason) => !reason.includes("physically moved between"));
    if (!lmFit.fits) {
      statuses.push("danger");
      details.push(...spatialReasons);
    } else if (spatialReasons.length > 0) {
      statuses.push("warn");
      details.push(...spatialReasons);
    } else {
      details.push(`${resolved.launchMonitor.modelName} depth, width, and ceiling clearances pass.`);
    }
  }

  if (resolved.mat !== null) {
    const matFit = checkProductRoomFit(resolved.mat, effectiveRoom, resolved.enclosure, unitSystem);
    if (!matFit.fits) {
      statuses.push("danger");
      details.push(...matFit.reasons);
    }
  }

  const finalStatus = worstSafetyStatus(statuses);
  let summary: string;
  if (finalStatus === "danger") {
    summary =
      details.find(
        (line) =>
          line.includes("short for driver") ||
          line.includes("exceeds") ||
          line.includes("Requires") ||
          line.includes("requires") ||
          line.includes("colliding") ||
          line.includes("too low") ||
          line.includes("below"),
      ) ??
      details[0] ??
      "Hardware or swing dimensions conflict with room boundaries.";
  } else if (finalStatus === "warn") {
    summary =
      swing.recommendedOffsetMm > 0
        ? `Fits room height & depth; narrow ${fmtDim(swing.usableWidthMm)} width requires ${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} offset.`
        : (details[0] ?? "Tight clearance margin — verify measurements carefully.");
  } else {
    summary = `Full driver clearance (${fmtSigned(swing.driverMarginMm, 1)}) and hardware footprint fit cleanly.`;
  }

  return {
    id: "space_fit",
    title: "Space, Mat Thickness & Depth Fit",
    status: finalStatus,
    summary,
    details,
  };
}

function buildOffsetAndHandednessCheck(
  effectiveRoom: RoomSpec,
  swing: SwingClearanceResult,
  resolved: ResolvedBuildProducts,
  unitSystem: UnitSystem = "imperial",
): CompatibilityCheckItem {
  const details: string[] = [];
  const statuses: SafetyStatus[] = [];
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtOffset = (mm: number) => formatNonZeroOffsetByUnit(mm, unitSystem);

  if (swing.lateralStatus === "danger") {
    const minViableStr = fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM);
    return {
      id: "offset_and_handedness",
      title: "Hitting Offset & Handedness",
      status: "danger",
      summary: `Usable width (${fmtDim(swing.usableWidthMm)}) is under the ${minViableStr} minimum even with maximum hitting offset.`,
      details: [`At least ${minViableStr} usable width is needed for safe driver backswing + front-wall buffer.`],
    };
  }

  const lm = resolved.launchMonitor;
  const sw = resolved.software;
  const lmSupportsOffset = getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration);
  const lmBothSeamless = getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless);
  const lmZoneWidthMm = getNumberParam(lm, STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm);
  const swSupportsOffset = getBooleanParam(sw, STANDARD_PARAM_KEYS.software.supportsOffsetAim);

  if (effectiveRoom.handedness === "both") {
    const bothMinStr = fmtDim(BOTH_HANDS_CENTER_MIN_WIDTH_MM);
    if (swing.bothHandsCenterViable) {
      details.push(`Usable width (${fmtDim(swing.usableWidthMm)}) supports centered RH & LH play (>= ${bothMinStr}).`);
    } else {
      statuses.push("warn");
      details.push(
        `Room width under ${bothMinStr} requires split RH/LH hitting positions (${fmtOffset(swing.recommendedOffsetMm)} each side of center).`,
      );
    }

    if (lm !== null) {
      if (lmBothSeamless === false) {
        statuses.push("warn");
        details.push(
          `${lm.modelName} sits beside the ball and must be moved across the mat every time right- and left-handed golfers switch.`,
        );
      } else if (lmBothSeamless === true) {
        if (!swing.bothHandsCenterViable && lmZoneWidthMm !== null && lmZoneWidthMm < swing.recommendedOffsetMm * 2) {
          statuses.push("warn");
          details.push(
            `${lm.modelName} hitting zone width (${formatSmallLengthByUnit(lmZoneWidthMm, 1, unitSystem)}) is narrower than the split RH/LH tee spacing.`,
          );
        } else {
          details.push(`${lm.modelName} supports seamless right- and left-handed play without moving the unit.`);
        }
      }
    }
  }

  if (swing.recommendedOffsetMm > 0) {
    const dirText =
      swing.offsetDirection === "left" ? "left" : swing.offsetDirection === "right" ? "right" : "off-center";
    details.push(
      `Ball position shifts ${fmtOffset(swing.recommendedOffsetMm)} ${dirText} of screen center to protect driver backswing.`,
    );

    if (sw !== null && swSupportsOffset === false && lmSupportsOffset !== true) {
      statuses.push("danger");
      details.push(
        `${sw.modelName} does not support off-center camera/aim shift, forcing angled shots toward the side wall.`,
      );
    } else {
      if (lm !== null && lmSupportsOffset === false) {
        statuses.push("warn");
        details.push(`${lm.modelName} lacks built-in lateral offset calibration; use software camera offset.`);
      }
      if (sw !== null && swSupportsOffset === false) {
        statuses.push("warn");
        details.push(`${sw.modelName} lacks in-game offset camera shift; rely on launch monitor alignment offset.`);
      }
      if (sw === null) {
        statuses.push("warn");
        details.push("Select simulation software with offset camera/aim support (e.g., GSPro) for narrow-bay play.");
      } else if (swSupportsOffset === null && lmSupportsOffset !== true) {
        statuses.push("warn");
        details.push(
          `${sw.modelName} has not officially disclosed lateral offset aim/camera support — verify off-center aiming before purchase.`,
        );
      } else if (swSupportsOffset === true && lmSupportsOffset !== false) {
        details.push(`${sw.modelName} supports lateral camera/aim offset to keep shots straight into the screen.`);
      } else if (swSupportsOffset === null && lmSupportsOffset === true) {
        details.push(
          `${lm?.modelName ?? "Launch monitor"} supports lateral offset calibration; software offset camera support is not disclosed.`,
        );
      }
    }
  } else if (effectiveRoom.handedness !== "both") {
    details.push(
      `Room is wide enough (>= ${fmtDim(SINGLE_HAND_CENTER_MIN_WIDTH_MM)}) for dead-center hitting with zero offset compensation.`,
    );
  }

  const finalStatus = worstSafetyStatus(statuses);
  let summary: string;
  if (finalStatus === "danger") {
    summary = details[details.length - 1] ?? "Selected gear does not support required narrow-room hitting offset.";
  } else if (finalStatus === "warn") {
    summary =
      effectiveRoom.handedness === "both" && lmBothSeamless === false
        ? `${lm?.modelName ?? "Side monitor"} requires manual repositioning between RH and LH golfers.`
        : `${fmtOffset(swing.recommendedOffsetMm)} hitting offset required — verify software offset aim setting.`;
  } else if (swing.recommendedOffsetMm > 0) {
    summary = `${fmtOffset(swing.recommendedOffsetMm)} hitting offset is supported by selected software/monitor aim shift.`;
  } else {
    summary =
      effectiveRoom.handedness === "both"
        ? "Seamless centered right- & left-handed play supported."
        : "Centered hitting stance — no offset aim compensation needed.";
  }

  return {
    id: "offset_and_handedness",
    title: "Hitting Offset & Handedness",
    status: finalStatus,
    summary,
    details,
  };
}

function buildSoftwareLinkCheck(
  resolved: ResolvedBuildProducts,
  compatibilityRules: readonly SoftwareCompatibilityRule[],
): CompatibilityCheckItem {
  const lm = resolved.launchMonitor;
  const sw = resolved.software;

  if (lm === null && sw === null) {
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "warn",
      summary: "Select a launch monitor and simulation software to verify direct support and unlock fees.",
      details: ["No launch monitor or simulation software selected yet."],
    };
  }

  if (lm === null) {
    // sw is guaranteed non-null because (lm === null && sw === null) returned above
    const targetSwName = sw?.modelName ?? "selected software";
    const targetSwBrand = sw !== null ? `${sw.brandName} ${sw.modelName}` : targetSwName;
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "warn",
      summary: `Select a launch monitor to verify official compatibility with ${targetSwName}.`,
      details: [`Target software: ${targetSwBrand}.`],
    };
  }

  if (sw === null) {
    if (lm.baseVendorAnnualUsd > 0) {
      return {
        id: "software_link",
        title: "Launch Monitor & Software Link",
        status: "warn",
        summary: `${lm.modelName} requires ${formatUsd(lm.baseVendorAnnualUsd)}/yr base subscription; pick course software to check 3rd-party fees.`,
        details: [`Base vendor annual fee: ${formatUsd(lm.baseVendorAnnualUsd)}/yr.`],
      };
    }
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "safe",
      summary: `${lm.modelName} has $0 mandatory base annual fee; add course software to verify connector rules.`,
      details: ["No third-party simulation software selected."],
    };
  }

  const monitor = lm;
  const software = sw;
  const rule =
    compatibilityRules.find((item) => item.launchMonitorSlug === monitor.slug && item.softwareSlug === software.slug) ??
    null;

  if (rule === null) {
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "warn",
      summary: `No verified official connector record between ${monitor.modelName} and ${software.modelName}.`,
      details: ["Confirm official SDK or bridge support on manufacturer documentation before buying."],
    };
  }

  if (rule.supportLevel === "unsupported") {
    const details = [`${monitor.brandName} ${monitor.modelName} cannot officially connect to ${software.modelName}.`];
    if (rule.note !== undefined) {
      details.push(rule.note);
    }
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "danger",
      summary: `${monitor.modelName} is incompatible with ${software.modelName}.`,
      details,
    };
  }

  const connectionLabel = rule.supportLevel === "native" ? "Native direct" : "Official bridge";
  const details: string[] = [`${connectionLabel} integration between ${monitor.modelName} and ${software.modelName}.`];
  if (rule.note !== undefined) {
    details.push(rule.note);
  }

  if (rule.requiredVendorAnnualUsd > 0 || rule.oneTimeUnlockUsd > 0) {
    const feeParts: string[] = [];
    if (rule.requiredVendorAnnualUsd > 0) {
      const tier = rule.requiredVendorTierName ?? "vendor membership";
      feeParts.push(`${formatUsd(rule.requiredVendorAnnualUsd)}/yr (${tier})`);
    }
    if (rule.oneTimeUnlockUsd > 0) {
      feeParts.push(`${formatUsd(rule.oneTimeUnlockUsd)} one-time unlock`);
    }
    const feeSummary = feeParts.join(" + ");
    details.push(`Requires ${monitor.brandName} unlock fee: ${feeSummary}.`);
    return {
      id: "software_link",
      title: "Launch Monitor & Software Link",
      status: "warn",
      summary: `${connectionLabel} link requires ${feeSummary} to ${monitor.brandName}.`,
      details,
    };
  }

  return {
    id: "software_link",
    title: "Launch Monitor & Software Link",
    status: "safe",
    summary: `${connectionLabel} connection to ${software.modelName} with $0 hardware vendor unlock fee.`,
    details,
  };
}

function buildOpticsFitCheck(
  effectiveRoom: RoomSpec,
  optics: OpticsLayoutResult,
  resolved: ResolvedBuildProducts,
  unitSystem: UnitSystem = "imperial",
): CompatibilityCheckItem {
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);
  const details: string[] = [
    `Viewable ${optics.aspectRatio} screen: ${fmtDim(optics.screenViewableWidthMm)} W x ${fmtDim(optics.screenViewableHeightMm)} H (outer frame ${fmtDim(optics.enclosureOuterWidthMm)} x ${fmtDim(optics.enclosureOuterHeightMm)}).`,
    `Throw range: ${fmtDim(optics.throwMinMm)} to ${fmtDim(optics.throwMaxMm)} from screen (recommended ceiling mount at ${fmtDim(optics.recommendedMountThrowMm)}).`,
  ];
  const statuses: SafetyStatus[] = [];

  if (!optics.enclosureFitsRoom) {
    statuses.push("danger");
    details.push("Selected enclosure outer frame exceeds room width, ceiling, or depth limits.");
  }

  if (!optics.throwFitsRoomDepth) {
    statuses.push("danger");
    details.push(
      `Projector minimum throw (${fmtDim(optics.throwMinMm)}) plus ${fmtSmall(optics.rearWallBufferMm, 0)} screen buffer exceeds room depth.`,
    );
  }

  if (optics.shadowStatus === "danger") {
    statuses.push("danger");
    details.push(
      `Rear-mounted beam crosses hitting line at ${fmtDim(optics.bottomRayHeightAtGolferMm)} high (below ${fmtDim(optics.golferShoulderHeightMm)} golfer shoulder) and projector lacks horizontal lens shift.`,
    );
  } else if (optics.shadowStatus === "warn") {
    statuses.push("warn");
    details.push("Mount projector laterally off-center and engage horizontal lens shift to avoid player shadow.");
  } else {
    details.push("Projection light cone clears golfer stance with zero screen shadow.");
  }

  if (optics.wedgeHitsProjector) {
    statuses.push("warn");
    details.push(
      `${String(optics.wedgeLaunchAngleDeg)}° high-lofted lob wedge trajectory reaches ceiling projector height ahead of the enclosure canopy — add a protective ceiling projector cage or foam baffle.`,
    );
  }

  const projector = resolved.projector;
  if (projector !== null) {
    const nativeAr = getStringParam(projector, STANDARD_PARAM_KEYS.projector.nativeAspectRatio);
    if (nativeAr !== null && nativeAr !== optics.aspectRatio) {
      details.push(
        `Projector native aspect ratio (${nativeAr}) differs from ${optics.aspectRatio} screen — output a custom ${optics.aspectRatio} PC GPU resolution to fill 100% width & height.`,
      );
    }

    const openerUnresolved =
      effectiveRoom.obstacles.hasOverheadGarageOpener && !accessorySolvesOverheadOpener(resolved.accessory);
    const hasHorizShift =
      getBooleanParam(projector, STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift) ?? false;
    if (openerUnresolved && !hasHorizShift && optics.recommendedMountThrowMm >= 1800) {
      statuses.push("warn");
      details.push(
        "Overhead garage opener rail occupies centerline ceiling and projector lacks horizontal lens shift.",
      );
    }
  }

  const finalStatus = worstSafetyStatus(statuses);
  let summary: string;
  if (!optics.enclosureFitsRoom) {
    summary = "Enclosure outer frame exceeds room dimensions.";
  } else if (!optics.throwFitsRoomDepth) {
    summary = `Projector requires ${fmtDim(optics.throwMinMm)} throw — too long for room depth.`;
  } else if (optics.shadowStatus === "danger") {
    summary = "Player shadow hazard — switch to a short-throw projector or model with horizontal lens shift.";
  } else if (optics.wedgeHitsProjector && optics.shadowStatus === "safe") {
    summary = `${String(optics.wedgeLaunchAngleDeg)}° lob wedge trajectory reaches ceiling projector — add protective ceiling baffle.`;
  } else if (finalStatus === "warn") {
    summary = "Off-center mount with horizontal lens shift required to clear golfer/ceiling rail.";
  } else {
    summary = `Shadow-free ${optics.aspectRatio} throw (${fmtDim(optics.throwMinMm)}–${fmtDim(optics.throwMaxMm)} mount zone).`;
  }

  return {
    id: "optics_fit",
    title: "Screen Aspect Ratio, Throw & Shadow",
    status: finalStatus,
    summary,
    details,
  };
}

function buildPcAndBudgetCheck(resolved: ResolvedBuildProducts, tco: ThreeYearTcoResult): CompatibilityCheckItem {
  const details: string[] = [
    `Year-1 Total: ${formatUsd(tco.year1TotalUsd)} (${formatUsd(tco.upfrontHardwareUsd)} hardware/unlocks + ${formatUsd(tco.year1SubscriptionsUsd)} Year-1 software/memberships).`,
    `3-Year True Cost: ${formatUsd(tco.threeYearTotalUsd)} (includes ${formatUsd(tco.years2To3SubscriptionsUsd)} in Years 2–3 subscription renewals).`,
  ];
  const statuses: SafetyStatus[] = [];

  if (tco.hasMissingMsrp) {
    statuses.push("warn");
    details.push("One or more selected items have undisclosed official MSRP; total excludes unpriced items.");
  }

  const projRes = (
    getStringParam(resolved.projector, STANDARD_PARAM_KEYS.projector.nativeResolution) ?? ""
  ).toLowerCase();
  const is4kProjector = projRes.includes("4k") || projRes.includes("2160") || projRes.includes("uhd");

  const minGpuTier = getStringParam(resolved.software, STANDARD_PARAM_KEYS.software.minGpuTier);
  const platforms = getStringListParam(resolved.software, STANDARD_PARAM_KEYS.software.supportedPlatforms);
  const lmRequiresPc = getBooleanParam(resolved.launchMonitor, STANDARD_PARAM_KEYS.launchMonitor.requiresPc);

  let gpuSummaryNote = "";
  if (is4kProjector) {
    statuses.push("warn");
    const baseGpu = minGpuTier ?? "RTX 3060 Ti";
    gpuSummaryNote = " · 4K dGPU PC needed (RTX 4070 Ti+ recommended)";
    details.push(
      `4K projector selected: driving 4K golf simulation smoothly requires a dedicated desktop gaming PC (RTX 4070 Ti / 4080 class recommended; software minimum is ${baseGpu}). PC cost is not included above.`,
    );
  } else if (minGpuTier !== null && minGpuTier.toLowerCase() !== "none" && minGpuTier.toLowerCase() !== "ios_only") {
    gpuSummaryNote = ` · Min GPU: ${minGpuTier}`;
    details.push(
      `${resolved.software?.modelName ?? "Software"} requires a Windows PC with at least ${minGpuTier} dedicated graphics (PC cost not included).`,
    );
  } else if (lmRequiresPc === true) {
    gpuSummaryNote = " · Dedicated Windows PC required";
    details.push(`${resolved.launchMonitor?.modelName ?? "Launch monitor"} requires a Windows PC connection.`);
  } else if (platforms.length > 0) {
    details.push(`Supported software platforms: ${platforms.join(", ")}.`);
  }

  const finalStatus = worstSafetyStatus(statuses);
  return {
    id: "pc_and_budget",
    title: "PC GPU Tier & 3-Year True Cost",
    status: finalStatus,
    summary: `Year-1: ${formatUsd(tco.year1TotalUsd)} · 3-Year TCO: ${formatUsd(tco.threeYearTotalUsd)}${gpuSummaryNote}`,
    details,
  };
}

/**
 * Runs the 5-point cross-category compatibility check and 3-Year TCO calculation for a 6-slot build.
 */
export function evaluateSimBuild(
  room: RoomSpec,
  selection: SimBuildSelection,
  bundle: CatalogBundle,
  unitSystem: UnitSystem = "imperial",
): BuildCompatibilityReport {
  const resolvedProducts: ResolvedBuildProducts = {
    launchMonitor: findProduct(bundle, "launch-monitor", selection.launchMonitorSlug),
    enclosure: findProduct(bundle, "enclosure", selection.enclosureSlug),
    projector: findProduct(bundle, "projector", selection.projectorSlug),
    mat: findProduct(bundle, "mat", selection.matSlug),
    software: findProduct(bundle, "software", selection.softwareSlug),
    accessory: findProduct(bundle, "accessory", selection.accessorySlug),
  };

  const matThicknessFromProduct = getNumberParam(resolvedProducts.mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const effectiveRoom: RoomSpec =
    matThicknessFromProduct !== null ? { ...room, matThicknessMm: Math.round(matThicknessFromProduct) } : room;

  const roomEvaluation = evaluateRoom(effectiveRoom, {
    enclosure: resolvedProducts.enclosure,
    projector: resolvedProducts.projector,
    launchMonitor: resolvedProducts.launchMonitor,
    mat: resolvedProducts.mat,
    unitSystem,
  });

  const hardwareList: CatalogProduct[] = [
    resolvedProducts.launchMonitor,
    resolvedProducts.enclosure,
    resolvedProducts.projector,
    resolvedProducts.mat,
    resolvedProducts.accessory,
  ].filter((item): item is CatalogProduct => item !== null);

  const tco = calculateThreeYearTco({
    hardwareProducts: hardwareList,
    softwareProduct: resolvedProducts.software,
    softwareCompatibility: bundle.softwareCompatibility,
  });

  const checks: readonly CompatibilityCheckItem[] = [
    buildSpaceFitCheck(
      effectiveRoom,
      roomEvaluation.swing,
      roomEvaluation.obstacles,
      roomEvaluation.optics,
      resolvedProducts,
      unitSystem,
    ),
    buildOffsetAndHandednessCheck(effectiveRoom, roomEvaluation.swing, resolvedProducts, unitSystem),
    buildSoftwareLinkCheck(resolvedProducts, bundle.softwareCompatibility),
    buildOpticsFitCheck(effectiveRoom, roomEvaluation.optics, resolvedProducts, unitSystem),
    buildPcAndBudgetCheck(resolvedProducts, tco),
  ];

  const overallStatus = worstSafetyStatus(checks.map((check) => check.status));

  return {
    overallStatus,
    effectiveRoom,
    selection,
    resolvedProducts,
    roomEvaluation,
    tco,
    checks,
  };
}

function estimateMonitorBaseThreeYearUsd(monitor: CatalogProduct): number {
  return Math.max(0, monitor.msrpUsd ?? 0) + Math.max(0, monitor.baseVendorAnnualUsd) * 3;
}

function pickCompatibleSoftwareForTier(
  tier: BuildTierId,
  monitor: CatalogProduct,
  requiresOffset: boolean,
  softwareCandidates: readonly CatalogProduct[],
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
      return true;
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
    }).threeYearTotalUsd;
    const tcoB = calculateThreeYearTco({
      hardwareProducts: [monitor],
      softwareProduct: b,
      softwareCompatibility: rules,
    }).threeYearTotalUsd;
    return tcoA - tcoB;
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
    return (b.softwareAnnualUsd ?? b.msrpUsd ?? 0) - (a.softwareAnnualUsd ?? a.msrpUsd ?? 0);
  });

  return sortedByRichness[0] ?? null;
}

function pickTierItemByPrice<T extends CatalogProduct>(
  items: readonly T[],
  tier: BuildTierId,
  tourPredicate?: (item: T) => boolean,
): T | null {
  if (items.length === 0) {
    return null;
  }
  const sorted = [...items].sort((a, b) => (a.msrpUsd ?? 0) - (b.msrpUsd ?? 0));
  if (tier === "budget") {
    return sorted[0] ?? null;
  }
  if (tier === "tour") {
    if (tourPredicate !== undefined) {
      const tourMatches = sorted.filter(tourPredicate);
      if (tourMatches.length > 0) {
        return tourMatches[tourMatches.length - 1] ?? null;
      }
    }
    return sorted[sorted.length - 1] ?? null;
  }
  // mid
  const midIndex = Math.floor((sorted.length - 1) / 2);
  return sorted[midIndex] ?? null;
}

/**
 * Filters the catalog against the user's exact room dimensions, ceiling height, and handedness,
 * then assembles Budget, Mid-Range, and Tour-Grade full-room builds.
 * If a tier has no physically compatible hardware (e.g., low ceiling eliminating overhead tour units,
 * or ultra-small room), returns `available: false` with the exact physical reason instead of crashing.
 */
export function recommendThreeTierBuilds(
  room: RoomSpec,
  bundle: CatalogBundle,
  unitSystem: UnitSystem = "imperial",
): readonly RecommendedTierBuild[] {
  const baseSwing = calculateSwingClearance(room);
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const activeProducts = bundle.products.filter((product) => product.availability !== "discontinued");

  const allMonitors = activeProducts.filter((product) => product.category === "launch-monitor");
  const allEnclosures = activeProducts.filter((product) => product.category === "enclosure");
  const allProjectors = activeProducts.filter((product) => product.category === "projector");
  const allMats = activeProducts.filter((product) => product.category === "mat");
  const allSoftware = activeProducts.filter((product) => product.category === "software");
  const allAccessories = activeProducts.filter((product) => product.category === "accessory");

  // 1. Filter mats (prefer mats that keep driver swing clear if baseline room allows driver)
  const fittingMats = allMats.filter((mat) => checkProductRoomFit(mat, room).fits);
  const driverSafeMats = fittingMats.filter((mat) => {
    const thickness = getNumberParam(mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    if (thickness === null) {
      return true;
    }
    return calculateSwingClearance({ ...room, matThicknessMm: Math.round(thickness) }).canSwingDriver;
  });
  const candidateMats = driverSafeMats.length > 0 ? driverSafeMats : fittingMats;

  // 2. Filter enclosures (prefer matching targetAspectRatio when available)
  const fittingEnclosures = allEnclosures.filter((enc) => checkProductRoomFit(enc, room).fits);
  const aspectMatchedEnclosures = fittingEnclosures.filter(
    (enc) => getStringParam(enc, STANDARD_PARAM_KEYS.enclosure.aspectRatio) === room.targetAspectRatio,
  );
  const candidateEnclosures = aspectMatchedEnclosures.length > 0 ? aspectMatchedEnclosures : fittingEnclosures;

  // 3. Filter launch monitors
  const fittingMonitorsRaw = allMonitors.filter((lm) => {
    if (!checkProductRoomFit(lm, room).fits) {
      return false;
    }
    if (baseSwing.recommendedOffsetMm > 0) {
      const supportsOffset = getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration);
      if (supportsOffset === false) {
        return false;
      }
    }
    return true;
  });

  const seamlessMonitors =
    room.handedness === "both"
      ? fittingMonitorsRaw.filter(
          (lm) => getBooleanParam(lm, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless) !== false,
        )
      : fittingMonitorsRaw;
  const candidateMonitors = seamlessMonitors.length > 0 ? seamlessMonitors : fittingMonitorsRaw;
  const sortedMonitors = [...candidateMonitors].sort(
    (a, b) => estimateMonitorBaseThreeYearUsd(a) - estimateMonitorBaseThreeYearUsd(b),
  );

  // 4. Optional jackshaft opener accessory when room has an overhead garage door opener
  const jackshaftAccessory = room.obstacles.hasOverheadGarageOpener
    ? (allAccessories.find((acc) => accessorySolvesOverheadOpener(acc) && checkProductRoomFit(acc, room).fits) ?? null)
    : null;

  const emptyReport = evaluateSimBuild(room, {}, bundle, unitSystem);

  // Check if room itself is completely unplayable (< 9' wide or cannot even swing irons)
  if (baseSwing.lateralStatus === "danger" || !baseSwing.canSwingIrons) {
    const roomBlockReason =
      baseSwing.lateralStatus === "danger"
        ? `Usable room width (${fmtDim(baseSwing.usableWidthMm)}) is below the ${fmtDim(MIN_OFFSET_VIABLE_WIDTH_MM)} minimum required for safe indoor swings.`
        : `Effective ceiling (${fmtDim(baseSwing.effectiveCeilingMm)}) is below iron swing minimum.`;

    const tiers: readonly { readonly id: BuildTierId; readonly label: string }[] = [
      { id: "budget", label: "Budget Value" },
      { id: "mid", label: "Mid-Range Sweet Spot" },
      { id: "tour", label: "Tour-Grade Flagship" },
    ];
    return tiers.map((tierInfo) => ({
      tier: tierInfo.id,
      label: tierInfo.label,
      available: false,
      unavailableReason: roomBlockReason,
      note: roomBlockReason,
      selection: {},
      report: emptyReport,
    }));
  }

  // Classify monitors for budget / mid / tour
  const allTourCatalogMonitors = allMonitors.filter((lm) => isOverheadPlacedMonitor(lm) || (lm.msrpUsd ?? 0) >= 5500);
  const fittingTourMonitors = sortedMonitors.filter((lm) => isOverheadPlacedMonitor(lm) || (lm.msrpUsd ?? 0) >= 5500);

  const budgetMonitor =
    sortedMonitors.find((lm) => (lm.msrpUsd ?? 0) <= 1800) ??
    sortedMonitors.find((lm) => (lm.msrpUsd ?? 0) <= 3000 && !isOverheadPlacedMonitor(lm)) ??
    null;

  const midCandidates = sortedMonitors.filter(
    (lm) =>
      lm.slug !== budgetMonitor?.slug &&
      (lm.msrpUsd ?? 0) > 1500 &&
      (lm.msrpUsd ?? 0) < 6000 &&
      !isOverheadPlacedMonitor(lm),
  );
  const midMonitor =
    (midCandidates.length > 0 ? midCandidates[Math.floor((midCandidates.length - 1) / 2)] : null) ??
    sortedMonitors.find((lm) => lm.slug !== budgetMonitor?.slug && !isOverheadPlacedMonitor(lm)) ??
    null;

  let tourMonitor: CatalogProduct | null = null;
  if (fittingTourMonitors.length > 0) {
    // Prefer overhead monitor for tour tier
    const fittingOverhead = fittingTourMonitors.filter((lm) => isOverheadPlacedMonitor(lm));
    const pool = fittingOverhead.length > 0 ? fittingOverhead : fittingTourMonitors;
    tourMonitor = pool[pool.length - 1] ?? null;
  } else if (allTourCatalogMonitors.length === 0 && sortedMonitors.length >= 3) {
    const candidate = sortedMonitors[sortedMonitors.length - 1] ?? null;
    if (candidate !== null && candidate.slug !== budgetMonitor?.slug && candidate.slug !== midMonitor?.slug) {
      tourMonitor = candidate;
    }
  }

  const tierSpecs: readonly {
    readonly tier: BuildTierId;
    readonly label: string;
    readonly monitor: CatalogProduct | null;
    readonly catalogPoolForFailure: readonly CatalogProduct[];
  }[] = [
    {
      tier: "budget",
      label: "Budget Value",
      monitor: budgetMonitor,
      catalogPoolForFailure: allMonitors.filter((lm) => (lm.msrpUsd ?? 0) <= 3000),
    },
    {
      tier: "mid",
      label: "Mid-Range Sweet Spot",
      monitor: midMonitor,
      catalogPoolForFailure: allMonitors.filter((lm) => (lm.msrpUsd ?? 0) > 1500 && (lm.msrpUsd ?? 0) < 6000),
    },
    {
      tier: "tour",
      label: "Tour-Grade Flagship",
      monitor: tourMonitor,
      catalogPoolForFailure: allTourCatalogMonitors.length > 0 ? allTourCatalogMonitors : allMonitors,
    },
  ];

  return tierSpecs.map((spec) => {
    if (spec.monitor === null) {
      const sampleRejection = spec.catalogPoolForFailure
        .map((candidate) => checkProductRoomFit(candidate, room, null, unitSystem))
        .find((res) => !res.fits && res.reasons.length > 0);
      const reason =
        sampleRejection?.reasons[0] ??
        `No ${spec.label.toLowerCase()} launch monitor in the catalog fits ${fmtDim(room.widthMm)} W x ${fmtDim(room.depthMm)} D x ${fmtDim(room.ceilingMm)} H.`;
      return {
        tier: spec.tier,
        label: spec.label,
        available: false,
        unavailableReason: reason,
        note: reason,
        selection: {},
        report: emptyReport,
      };
    }

    const enclosure = pickTierItemByPrice(
      candidateEnclosures,
      spec.tier,
      (enc) => (getNumberParam(enc, STANDARD_PARAM_KEYS.enclosure.screenLayers) ?? 1) >= 3,
    );

    const mat = pickTierItemByPrice(
      candidateMats,
      spec.tier,
      (m) => getBooleanParam(m, STANDARD_PARAM_KEYS.mat.replaceableHittingStrip) === true,
    );
    const tierMatThicknessMm = getNumberParam(mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    const tierRoom: RoomSpec =
      tierMatThicknessMm !== null ? { ...room, matThicknessMm: Math.round(tierMatThicknessMm) } : room;

    const fittingProjectors = allProjectors.filter((proj) => checkProductRoomFit(proj, tierRoom, enclosure).fits);
    const projector = pickTierItemByPrice(fittingProjectors, spec.tier, (proj) => {
      const res = (getStringParam(proj, STANDARD_PARAM_KEYS.projector.nativeResolution) ?? "").toLowerCase();
      return res.includes("4k") || res.includes("2160") || res.includes("uhd");
    });

    const software = pickCompatibleSoftwareForTier(
      spec.tier,
      spec.monitor,
      baseSwing.recommendedOffsetMm > 0,
      allSoftware,
      bundle.softwareCompatibility,
    );

    const selection: SimBuildSelection = {
      launchMonitorSlug: spec.monitor.slug,
      ...(enclosure !== null ? { enclosureSlug: enclosure.slug } : {}),
      ...(projector !== null ? { projectorSlug: projector.slug } : {}),
      ...(mat !== null ? { matSlug: mat.slug } : {}),
      ...(software !== null ? { softwareSlug: software.slug } : {}),
      ...(jackshaftAccessory !== null ? { accessorySlug: jackshaftAccessory.slug } : {}),
    };

    const report = evaluateSimBuild(room, selection, bundle, unitSystem);
    const note =
      spec.tier === "budget"
        ? "Lowest 3-year ownership cost that physically fits your space without hidden wall/depth collisions."
        : spec.tier === "mid"
          ? "Balanced accuracy, low-latency camera tracking, and short-throw optics tailored to your room."
          : "Overhead/flagship tracking paired with high-resolution optics for seamless tour-level simulation.";

    return {
      tier: spec.tier,
      label: spec.label,
      available: true,
      unavailableReason: null,
      note,
      selection,
      report,
    };
  });
}
