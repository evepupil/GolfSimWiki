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
  formatDimensionByUnit,
  formatNonZeroOffsetByUnit,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  formatUsd,
  getBooleanParam,
  getNumberParam,
  getStringListParam,
  getStringParam,
  normalizeRoomSpec,
  worstSafetyStatus,
} from "./param-helpers";
import { accessorySolvesOverheadOpener, assessProductRoomFit } from "./product-fit";
import { BOTH_HANDS_CENTER_MIN_WIDTH_MM, MIN_OFFSET_VIABLE_WIDTH_MM, SINGLE_HAND_CENTER_MIN_WIDTH_MM } from "./swing";
import { calculateThreeYearTco } from "./tco";
import type {
  BuildCompatibilityReport,
  CompatibilityCheckItem,
  ObstacleConflict,
  OpticsLayoutResult,
  ResolvedBuildProducts,
  RoomSpec,
  SafetyStatus,
  SimBuildSelection,
  SwingClearanceResult,
  ThreeYearTcoResult,
} from "./types";

const OPENER_LONG_THROW_THRESHOLD_MM = 1800;
const FALLBACK_4K_BASE_GPU = "RTX 3060 Ti";
const RECOMMENDED_4K_GPU_NOTE = "4K dGPU PC needed (RTX 4070 Ti+ recommended)";

export function findCatalogProduct(
  bundle: CatalogBundle,
  category: CategoryId,
  slug: string | null | undefined,
): CatalogProduct | null {
  if (slug === null || slug === undefined || slug === "") {
    return null;
  }
  return bundle.products.find((item) => item.category === category && item.slug === slug) ?? null;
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
  const activeObstacleWarnings: string[] = [];
  for (const conflict of obstacles) {
    if (conflict.kind === "overhead_garage_opener" && openerSolved) {
      details.push(
        `Overhead garage opener conflict resolved by ${resolved.accessory?.brandName ?? ""} ${resolved.accessory?.modelName ?? "jackshaft opener"}.`.trim(),
      );
    } else {
      statuses.push(conflict.severity);
      details.push(conflict.detail);
      if (conflict.severity === "warn") {
        activeObstacleWarnings.push(conflict.title);
      }
    }
  }

  if (resolved.enclosure !== null) {
    const encAssessment = assessProductRoomFit(resolved.enclosure, effectiveRoom, null, unitSystem);
    statuses.push(encAssessment.spatialStatus);
    if (encAssessment.spatialReasons.length > 0) {
      details.push(...encAssessment.spatialReasons);
    } else {
      details.push(
        `${resolved.enclosure.modelName} outer frame (${fmtDim(optics.enclosureOuterWidthMm)} W x ${fmtDim(optics.enclosureOuterHeightMm)} H) fits with ${fmtSmall(optics.rearWallBufferMm, 0)} rear wall buffer.`,
      );
    }
  }

  let lmSpatialStatus: SafetyStatus = "safe";
  const lmSpatialWarnings: string[] = [];
  if (resolved.launchMonitor !== null) {
    const lmAssessment = assessProductRoomFit(resolved.launchMonitor, effectiveRoom, resolved.enclosure, unitSystem);
    lmSpatialStatus = lmAssessment.spatialStatus;
    statuses.push(lmSpatialStatus);
    if (lmSpatialStatus !== "safe") {
      details.push(...lmAssessment.spatialReasons);
      if (lmSpatialStatus === "warn") {
        lmSpatialWarnings.push(...lmAssessment.spatialReasons);
      }
    } else {
      details.push(`${resolved.launchMonitor.modelName} depth, width, and ceiling clearances pass.`);
      if (lmAssessment.result.depthEstimateNote !== null) {
        details.push(lmAssessment.result.depthEstimateNote);
      }
    }
  }

  let matSpatialStatus: SafetyStatus = "safe";
  const matSpatialWarnings: string[] = [];
  if (resolved.mat !== null) {
    const matAssessment = assessProductRoomFit(resolved.mat, effectiveRoom, resolved.enclosure, unitSystem);
    matSpatialStatus = matAssessment.spatialStatus;
    if (matSpatialStatus !== "safe") {
      statuses.push(matSpatialStatus);
      details.push(...matAssessment.spatialReasons);
      if (matSpatialStatus === "warn") {
        matSpatialWarnings.push(...matAssessment.spatialReasons);
      }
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
    const warnParts: string[] = [];
    if (swing.ceilingStatus === "warn") {
      warnParts.push(`tight driver ceiling (${fmtSigned(swing.driverMarginMm, 1)})`);
    }
    if (optics.depthStatus === "warn") {
      warnParts.push(`compact room depth (${fmtDim(effectiveRoom.depthMm)})`);
    }
    if (swing.lateralStatus === "warn") {
      warnParts.push(
        effectiveRoom.handedness === "both"
          ? `split RH/LH offset (${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} each side)`
          : `${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} lateral offset required`,
      );
    }
    if (activeObstacleWarnings.length > 0) {
      warnParts.push(activeObstacleWarnings[0] ?? "obstacle clearance note");
    }
    if (lmSpatialWarnings.length > 0) {
      warnParts.push(lmSpatialWarnings[0] ?? "monitor depth spec note");
    }
    if (matSpatialWarnings.length > 0) {
      warnParts.push(matSpatialWarnings[0] ?? "mat thickness note");
    }

    const onlyLateralOffsetWarn =
      swing.lateralStatus === "warn" &&
      swing.ceilingStatus === "safe" &&
      optics.depthStatus === "safe" &&
      activeObstacleWarnings.length === 0 &&
      lmSpatialStatus === "safe" &&
      matSpatialStatus === "safe";

    if (onlyLateralOffsetWarn) {
      summary = `Fits room height & depth; narrow ${fmtDim(swing.usableWidthMm)} width requires ${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} offset.`;
    } else if (warnParts.length > 0) {
      const joined = warnParts.join("; ");
      summary = `${joined.charAt(0).toUpperCase()}${joined.slice(1)}.`;
    } else {
      summary = details[0] ?? "Tight clearance margin — verify measurements carefully.";
    }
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

  let hasRepositionWarn = false;
  let hasNarrowDualZoneWarn = false;
  let hasSplitTeesWarn = false;
  let hasSoftwareOffsetVerifyWarn = false;
  let hasGearOffsetLackWarn = false;

  if (effectiveRoom.handedness === "both") {
    const bothMinStr = fmtDim(BOTH_HANDS_CENTER_MIN_WIDTH_MM);
    if (swing.bothHandsCenterViable) {
      details.push(`Usable width (${fmtDim(swing.usableWidthMm)}) supports centered RH & LH play (>= ${bothMinStr}).`);
    } else {
      statuses.push("warn");
      hasSplitTeesWarn = true;
      details.push(
        `Room width under ${bothMinStr} requires split RH/LH hitting positions (${fmtOffset(swing.recommendedOffsetMm)} each side of center).`,
      );
    }

    if (lm !== null) {
      if (lmBothSeamless === false) {
        statuses.push("warn");
        hasRepositionWarn = true;
        details.push(
          `${lm.modelName} sits beside the ball and must be moved across the mat every time right- and left-handed golfers switch.`,
        );
      } else if (lmBothSeamless === true) {
        if (!swing.bothHandsCenterViable && lmZoneWidthMm !== null && lmZoneWidthMm < swing.recommendedOffsetMm * 2) {
          statuses.push("warn");
          hasNarrowDualZoneWarn = true;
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
        hasGearOffsetLackWarn = true;
        details.push(`${lm.modelName} lacks built-in lateral offset calibration; use software camera offset.`);
      }
      if (sw !== null && swSupportsOffset === false) {
        statuses.push("warn");
        hasGearOffsetLackWarn = true;
        details.push(`${sw.modelName} lacks in-game offset camera shift; rely on launch monitor alignment offset.`);
      }
      if (sw === null) {
        statuses.push("warn");
        hasSoftwareOffsetVerifyWarn = true;
        details.push("Select simulation software with offset camera/aim support (e.g., GSPro) for narrow-bay play.");
      } else if (swSupportsOffset === null && lmSupportsOffset !== true) {
        statuses.push("warn");
        hasSoftwareOffsetVerifyWarn = true;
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
    if (hasRepositionWarn) {
      summary = `${lm?.modelName ?? "Side monitor"} requires manual repositioning between RH and LH golfers.`;
    } else if (hasNarrowDualZoneWarn) {
      summary = `${lm?.modelName ?? "Monitor"} hitting zone is narrower than split RH/LH tee spacing (${fmtOffset(swing.recommendedOffsetMm)} each side).`;
    } else if (hasSplitTeesWarn && !hasSoftwareOffsetVerifyWarn && !hasGearOffsetLackWarn) {
      summary = `Split RH/LH hitting positions required (${fmtOffset(swing.recommendedOffsetMm)} each side of center).`;
    } else if (hasGearOffsetLackWarn && !hasSoftwareOffsetVerifyWarn) {
      summary =
        lmSupportsOffset === false
          ? `${lm?.modelName ?? "Launch monitor"} lacks built-in offset calibration — use software offset aim.`
          : `${sw?.modelName ?? "Software"} lacks offset camera shift — rely on launch monitor alignment.`;
    } else {
      summary = `${fmtOffset(swing.recommendedOffsetMm)} hitting offset required — verify software offset aim setting.`;
    }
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
  const throwMinStr = fmtDim(optics.throwMinMm);
  const throwMaxStr = fmtDim(optics.throwMaxMm);
  const throwRangeStr = throwMinStr === throwMaxStr ? throwMinStr : `${throwMinStr} to ${throwMaxStr}`;
  const details: string[] = [
    `Viewable ${optics.aspectRatio} screen: ${fmtDim(optics.screenViewableWidthMm)} W x ${fmtDim(optics.screenViewableHeightMm)} H (outer frame ${fmtDim(optics.enclosureOuterWidthMm)} x ${fmtDim(optics.enclosureOuterHeightMm)}).`,
    `Throw range: ${throwRangeStr} from screen (recommended ceiling mount at ${fmtDim(optics.recommendedMountThrowMm)}).`,
  ];
  const statuses: SafetyStatus[] = [];

  if (optics.isCustomThrowRatio) {
    details.push(
      `Custom throw ratio (${optics.throwRatioMin.toFixed(2)}:1) applied with no catalog projector selected.`,
    );
  }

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

  if (optics.overheadMonitorCollision !== null) {
    if (optics.overheadMonitorCollision.status !== "safe") {
      statuses.push(optics.overheadMonitorCollision.status);
    }
    details.push(optics.overheadMonitorCollision.detail);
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
    if (openerUnresolved && !hasHorizShift && optics.recommendedMountThrowMm >= OPENER_LONG_THROW_THRESHOLD_MM) {
      statuses.push("warn");
      details.push(
        "Overhead garage opener rail occupies centerline ceiling and projector lacks horizontal lens shift.",
      );
    }
  }

  const finalStatus = worstSafetyStatus(statuses);
  const overheadCollision = optics.overheadMonitorCollision;
  const throwLabel = throwMinStr === throwMaxStr ? throwMinStr : `${throwMinStr}–${throwMaxStr}`;
  let summary: string;
  if (!optics.enclosureFitsRoom) {
    summary = "Enclosure outer frame exceeds room dimensions.";
  } else if (!optics.throwFitsRoomDepth) {
    summary = `Projector requires ${fmtDim(optics.throwMinMm)} throw — too long for room depth.`;
  } else if (optics.shadowStatus === "danger") {
    summary = "Player shadow hazard — switch to a short-throw projector or model with horizontal lens shift.";
  } else if (overheadCollision?.status === "danger") {
    summary = "Overhead launch monitor collides with ceiling projector mount depth.";
  } else if (optics.wedgeHitsProjector && optics.shadowStatus === "safe") {
    summary = `${String(optics.wedgeLaunchAngleDeg)}° lob wedge trajectory reaches ceiling projector — add protective ceiling baffle.`;
  } else if (overheadCollision?.status === "warn" && optics.shadowStatus === "safe") {
    summary =
      overheadCollision.gapMm < 0
        ? "Projector throw depth overlaps overhead launch monitor — aim for clear zoom end."
        : `Tight ceiling spacing (${fmtSmall(overheadCollision.gapMm, 0)}) between overhead launch monitor and projector.`;
  } else if (finalStatus === "warn") {
    summary = "Off-center mount with horizontal lens shift required to clear golfer/ceiling rail.";
  } else {
    summary = `Shadow-free ${optics.aspectRatio} throw (${throwLabel} mount zone).`;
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
    const baseGpu = minGpuTier ?? FALLBACK_4K_BASE_GPU;
    gpuSummaryNote = ` · ${RECOMMENDED_4K_GPU_NOTE}`;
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
  rawRoom: RoomSpec,
  selection: SimBuildSelection,
  bundle: CatalogBundle,
  unitSystem: UnitSystem = "imperial",
): BuildCompatibilityReport {
  const normalizedRoom = normalizeRoomSpec(rawRoom);
  const resolvedProducts: ResolvedBuildProducts = {
    launchMonitor: findCatalogProduct(bundle, "launch-monitor", selection.launchMonitorSlug),
    enclosure: findCatalogProduct(bundle, "enclosure", selection.enclosureSlug),
    projector: findCatalogProduct(bundle, "projector", selection.projectorSlug),
    mat: findCatalogProduct(bundle, "mat", selection.matSlug),
    software: findCatalogProduct(bundle, "software", selection.softwareSlug),
    accessory: findCatalogProduct(bundle, "accessory", selection.accessorySlug),
  };

  const matThicknessFromProduct = getNumberParam(resolvedProducts.mat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
  const effectiveRoom: RoomSpec =
    matThicknessFromProduct !== null
      ? normalizeRoomSpec({ ...normalizedRoom, matThicknessMm: Math.round(matThicknessFromProduct) })
      : normalizedRoom;

  const roomEvaluation = evaluateRoom(effectiveRoom, {
    enclosure: resolvedProducts.enclosure,
    projector: resolvedProducts.projector,
    launchMonitor: resolvedProducts.launchMonitor,
    mat: resolvedProducts.mat,
    customThrowRatio: selection.customThrowRatio ?? null,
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
