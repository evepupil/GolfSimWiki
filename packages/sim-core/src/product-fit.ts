import { STANDARD_PARAM_KEYS, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import {
  DEFAULT_ENCLOSURE_OUTER_DEPTH_MM,
  DEFAULT_REAR_UNIT_TO_BALL_MM,
  DEFAULT_REAR_WALL_BUFFER_MM,
  MIN_BALL_TO_SCREEN_MM,
  MIN_REAR_BACKSWING_DEPTH_MM,
  REAR_MONITOR_HALF_DEPTH_MM,
  calculateOpticsLayout,
  isRearPlacedMonitor,
} from "./optics";
import {
  formatDimensionByUnit,
  formatSmallLengthByUnit,
  getBooleanParam,
  getMissingParamReason,
  getNumberParam,
  getStringParam,
  normalizeRoomSpec,
  worstSafetyStatus,
} from "./param-helpers";
import { calculateSwingClearance } from "./swing";
import type { ProductRoomFitResult, RoomSpec, SafetyStatus } from "./types";

const MAT_MIN_SCREEN_TO_WALL_GAP_MM = 600;
const DEFAULT_ACCESSORY_SIDE_CLEARANCE_MM = 305;

export const DEPTH_ESTIMATED_NOTE =
  "Estimated from general space guidelines (manufacturer minimum depth not published).";

export interface InternalProductFitAssessment {
  readonly result: ProductRoomFitResult;
  readonly spatialStatus: SafetyStatus;
  readonly spatialReasons: readonly string[];
  readonly handednessStatus: SafetyStatus;
  readonly handednessReasons: readonly string[];
}

export function accessorySolvesOverheadOpener(accessory: CatalogProduct | null): boolean {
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
 * Evaluates a product's room fit while keeping spatial warnings, handedness warnings,
 * and informational estimation notices distinct for downstream build audits.
 */
export function assessProductRoomFit(
  product: CatalogProduct,
  rawRoom: RoomSpec,
  referenceEnclosure?: CatalogProduct | null,
  unitSystem: UnitSystem = "imperial",
): InternalProductFitAssessment {
  const room = normalizeRoomSpec(rawRoom);
  const swing = calculateSwingClearance(room);
  const spatialReasons: string[] = [];
  const handednessReasons: string[] = [];
  let spatialStatus: SafetyStatus = "safe";
  let handednessStatus: SafetyStatus = "safe";
  let isDepthEstimated = false;
  let depthEstimateNote: string | null = null;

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
    const depthMissingReason = getMissingParamReason(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
    const unitMissingReason = getMissingParamReason(product, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

    const isRear = isRearPlacedMonitor(product);
    const flightNeededMm = Math.max(
      MIN_BALL_TO_SCREEN_MM,
      ballToScreenMinMm !== null ? Math.round(ballToScreenMinMm) : MIN_BALL_TO_SCREEN_MM,
    );

    if (minDepthMm !== null && room.depthMm < minDepthMm) {
      spatialStatus = "danger";
      spatialReasons.push(`Needs ${fmtDim(minDepthMm)} room depth (room is ${fmtDim(room.depthMm)}).`);
    }

    if (isRear) {
      const rearUnitNeededMm = Math.round(unitToBallMinMm ?? DEFAULT_REAR_UNIT_TO_BALL_MM);
      const rearSpaceNeededMm = Math.max(MIN_REAR_BACKSWING_DEPTH_MM, rearUnitNeededMm + REAR_MONITOR_HALF_DEPTH_MM);
      const totalRequiredDepthMm = rearBufferMm + flightNeededMm + rearSpaceNeededMm;
      if (room.depthMm < totalRequiredDepthMm) {
        spatialStatus = "danger";
        spatialReasons.push(
          `Rear radar requires ${fmtDim(totalRequiredDepthMm)} total depth (${fmtSmall(rearBufferMm, 0)} screen buffer + ${fmtDim(flightNeededMm)} ball flight + ${fmtDim(rearSpaceNeededMm)} behind ball incl. unit clearance).`,
        );
      }
    } else {
      const totalFrontDepthNeededMm = rearBufferMm + flightNeededMm + MIN_REAR_BACKSWING_DEPTH_MM;
      if (room.depthMm < totalFrontDepthNeededMm) {
        spatialStatus = "danger";
        if (ballToScreenMinMm !== null) {
          spatialReasons.push(
            `Minimum ball-to-screen distance (${fmtDim(flightNeededMm)}) requires ${fmtDim(totalFrontDepthNeededMm)} total depth in ${fmtDim(room.depthMm)} room.`,
          );
        } else {
          spatialReasons.push(
            `Requires at least ${fmtDim(totalFrontDepthNeededMm)} room depth from general space guidelines (${fmtSmall(rearBufferMm, 0)} screen buffer + ${fmtDim(flightNeededMm)} ball flight + ${fmtDim(MIN_REAR_BACKSWING_DEPTH_MM)} backswing depth; room is ${fmtDim(room.depthMm)}).`,
          );
        }
      }
    }

    if (minCeilingMm !== null && room.ceilingMm < minCeilingMm) {
      spatialStatus = "danger";
      spatialReasons.push(`Requires ${fmtDim(minCeilingMm)} ceiling height (room is ${fmtDim(room.ceilingMm)}).`);
    }

    if (minWidthMm !== null && swing.usableWidthMm < minWidthMm) {
      spatialStatus = "danger";
      spatialReasons.push(`Requires ${fmtDim(minWidthMm)} usable width (room has ${fmtDim(swing.usableWidthMm)}).`);
    }

    if (spatialStatus !== "danger") {
      if (depthMissingReason === "conflicting" || (isRear && unitMissingReason === "conflicting")) {
        spatialStatus = worstSafetyStatus([spatialStatus, "warn"]);
        isDepthEstimated = minDepthMm === null;
        depthEstimateNote = isDepthEstimated ? DEPTH_ESTIMATED_NOTE : null;
        spatialReasons.push(
          "Manufacturer publishes conflicting minimum depth or placement figures; verify clearances against general space guidelines.",
        );
      } else if (minDepthMm === null) {
        isDepthEstimated = true;
        depthEstimateNote = DEPTH_ESTIMATED_NOTE;
      }
    }

    if (room.handedness === "both") {
      const seamless = getBooleanParam(product, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless);
      if (seamless === false) {
        handednessStatus = "warn";
        handednessReasons.push(
          "Side-mounted floor unit must be physically moved between right- and left-handed golfers.",
        );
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
      spatialStatus = "danger";
      spatialReasons.push(
        `Enclosure outer width (${fmtDim(outerWidthMm)}) exceeds usable bay width (${fmtDim(swing.usableWidthMm)}).`,
      );
    }
    if (outerHeightMm !== null && outerHeightMm > room.ceilingMm) {
      spatialStatus = "danger";
      spatialReasons.push(
        `Enclosure outer height (${fmtDim(outerHeightMm)}) exceeds room ceiling (${fmtDim(room.ceilingMm)}).`,
      );
    }
    if (encRearBufferMm + outerDepthMm > room.depthMm - MIN_REAR_BACKSWING_DEPTH_MM) {
      spatialStatus = "danger";
      spatialReasons.push("Enclosure canopy depth leaves insufficient room depth for hitting station.");
    }
  } else if (product.category === "projector") {
    const optics = calculateOpticsLayout(room, swing, {
      enclosure: referenceEnclosure ?? null,
      projector: product,
      unitSystem,
    });
    if (!optics.throwFitsRoomDepth) {
      spatialStatus = "danger";
      spatialReasons.push(`Minimum throw distance (${fmtDim(optics.throwMinMm)}) exceeds available room depth.`);
    } else if (optics.shadowStatus === "danger") {
      spatialStatus = "danger";
      spatialReasons.push(
        "Rear throw angle cuts through golfer shoulder height without horizontal lens shift, casting a screen shadow.",
      );
    } else if (optics.shadowStatus === "warn") {
      spatialStatus = "warn";
      spatialReasons.push("Requires off-center mount with horizontal lens shift to avoid player shadow.");
    }
  } else if (product.category === "mat") {
    const matWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matWidthMm);
    const matLengthMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matLengthMm);
    const thicknessMm = getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm);

    if (matWidthMm !== null && matWidthMm > swing.usableWidthMm) {
      spatialStatus = "danger";
      spatialReasons.push(`Mat width (${fmtDim(matWidthMm)}) exceeds usable width (${fmtDim(swing.usableWidthMm)}).`);
    }
    if (matLengthMm !== null && matLengthMm > room.depthMm - rearBufferMm - MAT_MIN_SCREEN_TO_WALL_GAP_MM) {
      spatialStatus = "danger";
      spatialReasons.push("Mat length exceeds available floor depth behind screen.");
    }
    if (thicknessMm !== null) {
      // Compare against bare ceiling (0 mm mat) so a mat's verdict never depends on the room's previous mat
      const bareRoomSwing = calculateSwingClearance({ ...room, matThicknessMm: 0 });
      const swingWithMat = calculateSwingClearance({ ...room, matThicknessMm: Math.round(thicknessMm) });
      if (!swingWithMat.canSwingIrons) {
        spatialStatus = "danger";
        spatialReasons.push(
          `${fmtSmall(thicknessMm, 1)} mat thickness leaves insufficient ceiling height even for irons.`,
        );
      } else if (!swingWithMat.canSwingDriver && bareRoomSwing.canSwingDriver) {
        spatialStatus = worstSafetyStatus([spatialStatus, "warn"]);
        spatialReasons.push(`${fmtSmall(thicknessMm, 1)} thick mat reduces effective ceiling below driver threshold.`);
      }
    }
  } else if (product.category === "accessory") {
    const reqSideMm = getNumberParam(product, STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm);
    const availableSideSpaceMm = Math.min(
      room.widthMm,
      Math.max(
        room.obstacles.sideClearanceLeftMm,
        room.obstacles.sideClearanceRightMm,
        DEFAULT_ACCESSORY_SIDE_CLEARANCE_MM,
      ),
    );
    if (reqSideMm !== null && reqSideMm > availableSideSpaceMm) {
      spatialStatus = "danger";
      spatialReasons.push(`Requires ${fmtSmall(reqSideMm, 0)} side mounting clearance.`);
    }
  }

  const combinedReasons: string[] = [...spatialReasons, ...handednessReasons];
  if (depthEstimateNote !== null && !combinedReasons.includes(depthEstimateNote)) {
    combinedReasons.push(depthEstimateNote);
  }
  const status = worstSafetyStatus([spatialStatus, handednessStatus]);

  return {
    result: {
      fits: status !== "danger",
      status,
      reasons: combinedReasons,
      isDepthEstimated,
      depthEstimateNote,
    },
    spatialStatus,
    spatialReasons,
    handednessStatus,
    handednessReasons,
  };
}

/**
 * Evaluates whether an individual hardware product physically fits a given room specification.
 * Used both by category list room-filtering and the 3-tier build recommender.
 */
export function checkProductRoomFit(
  product: CatalogProduct,
  rawRoom: RoomSpec,
  referenceEnclosure?: CatalogProduct | null,
  unitSystem: UnitSystem = "imperial",
): ProductRoomFitResult {
  return assessProductRoomFit(product, rawRoom, referenceEnclosure, unitSystem).result;
}
