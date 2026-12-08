import {
  STANDARD_PARAM_KEYS,
  formatUsd,
  type CatalogProduct,
  type CategoryId,
  type UnitSystem,
} from "@golfsim/catalog";
import { getBooleanParam, getNumberParam, getStringListParam, getStringParam } from "@golfsim/sim-core";
import { formatBlueprintDimension, formatBlueprintSmallLength } from "@/components/blueprint/blueprint-helpers";

export type BuilderSlotKey =
  "launchMonitorSlug" | "enclosureSlug" | "projectorSlug" | "matSlug" | "softwareSlug" | "accessorySlug";

export interface BuilderSlotDefinition {
  readonly slotKey: BuilderSlotKey;
  readonly categoryId: CategoryId;
  readonly label: string;
  readonly chooseLabel: string;
  readonly optional?: boolean | undefined;
}

export const BUILDER_SLOTS: readonly BuilderSlotDefinition[] = [
  {
    slotKey: "launchMonitorSlug",
    categoryId: "launch-monitor",
    label: "Launch Monitor",
    chooseLabel: "Choose Launch Monitor",
  },
  {
    slotKey: "enclosureSlug",
    categoryId: "enclosure",
    label: "Enclosure & Screen",
    chooseLabel: "Choose Enclosure & Screen",
  },
  {
    slotKey: "projectorSlug",
    categoryId: "projector",
    label: "Projector",
    chooseLabel: "Choose Projector",
  },
  {
    slotKey: "matSlug",
    categoryId: "mat",
    label: "Hitting Mat",
    chooseLabel: "Choose Hitting Mat",
  },
  {
    slotKey: "softwareSlug",
    categoryId: "software",
    label: "Sim Software",
    chooseLabel: "Choose Sim Software",
  },
  {
    slotKey: "accessorySlug",
    categoryId: "accessory",
    label: "Space Mods",
    chooseLabel: "Choose Space Mod",
    optional: true,
  },
] as const;

export function formatProductPriceSummary(product: CatalogProduct): {
  readonly primaryPrice: string;
  readonly subNote: string | null;
} {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return { primaryPrice: "$0", subNote: "Free software" };
    }
    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      const lifetimeText =
        product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null
          ? `or ${formatUsd(product.softwareLifetimeUsd)} buyout`
          : "annual subscription";
      return {
        primaryPrice: `${formatUsd(product.softwareAnnualUsd)}/yr`,
        subNote: lifetimeText,
      };
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      return {
        primaryPrice: formatUsd(product.softwareLifetimeUsd),
        subNote: "One-time buyout",
      };
    }
  }

  const msrp = product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "MSRP TBD";
  if (product.category === "launch-monitor") {
    const feeNote =
      product.baseVendorAnnualUsd > 0
        ? `+${formatUsd(product.baseVendorAnnualUsd)}/yr base sub`
        : "$0 mandatory base sub";
    return { primaryPrice: msrp, subNote: feeNote };
  }
  return { primaryPrice: msrp, subNote: null };
}

/**
 * Extracts 2~3 concise physical clearance & compatibility highlights per product in the active unit system.
 */
export function extractProductSpaceSpecs(product: CatalogProduct, unitSystem: UnitSystem): readonly string[] {
  const pills: string[] = [];

  if (product.category === "launch-monitor") {
    const placement = getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement);
    if (placement !== null) {
      const label = placement === "side_floor" ? "Side Floor" : placement === "overhead" ? "Overhead" : "Rear Radar";
      pills.push(label);
    }
    const minDepth = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
    if (minDepth !== null) {
      pills.push(`Min Depth ${formatBlueprintDimension(minDepth, unitSystem)}`);
    }
    const minCeiling = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
    if (minCeiling !== null) {
      pills.push(`Min Ceiling ${formatBlueprintDimension(minCeiling, unitSystem)}`);
    }
    const offsetOk = getBooleanParam(product, STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration);
    if (offsetOk === true && pills.length < 3) {
      pills.push("Offset Ready");
    }
  } else if (product.category === "enclosure") {
    const ar = getStringParam(product, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
    if (ar !== null) {
      pills.push(`${ar} Screen`);
    }
    const outerW = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerWidthMm);
    const outerH = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerHeightMm);
    if (outerW !== null && outerH !== null) {
      pills.push(
        `Frame ${formatBlueprintDimension(outerW, unitSystem)} × ${formatBlueprintDimension(outerH, unitSystem)}`,
      );
    }
    const outerD = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerDepthMm);
    if (outerD !== null) {
      pills.push(`Depth ${formatBlueprintDimension(outerD, unitSystem)}`);
    }
  } else if (product.category === "projector") {
    const res = getStringParam(product, STANDARD_PARAM_KEYS.projector.nativeResolution);
    if (res !== null) {
      pills.push(res);
    }
    const trMin = getNumberParam(product, STANDARD_PARAM_KEYS.projector.throwRatioMin);
    const trMax = getNumberParam(product, STANDARD_PARAM_KEYS.projector.throwRatioMax);
    if (trMin !== null) {
      const trText =
        trMax !== null && trMax !== trMin
          ? `Throw ${trMin.toFixed(2)}–${trMax.toFixed(2)}:1`
          : `Throw ${trMin.toFixed(2)}:1`;
      pills.push(trText);
    }
    const lumens = getNumberParam(product, STANDARD_PARAM_KEYS.projector.brightnessLumens);
    if (lumens !== null) {
      pills.push(`${Math.round(lumens).toLocaleString("en-US")} lm`);
    }
  } else if (product.category === "mat") {
    const thickness = getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    if (thickness !== null) {
      pills.push(`Height ${formatBlueprintSmallLength(thickness, unitSystem, 1)}`);
    }
    const matW = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matWidthMm);
    const matL = getNumberParam(product, STANDARD_PARAM_KEYS.mat.matLengthMm);
    if (matW !== null && matL !== null) {
      pills.push(`${formatBlueprintDimension(matW, unitSystem)} × ${formatBlueprintDimension(matL, unitSystem)}`);
    }
    const joint = getStringParam(product, STANDARD_PARAM_KEYS.mat.jointProtection);
    if (joint !== null) {
      pills.push(`${joint.charAt(0).toUpperCase()}${joint.slice(1)} Elbow Cushion`);
    }
  } else if (product.category === "software") {
    const platforms = getStringListParam(product, STANDARD_PARAM_KEYS.software.supportedPlatforms);
    if (platforms.length > 0) {
      pills.push(platforms.slice(0, 2).join(" / "));
    }
    const minGpu = getStringParam(product, STANDARD_PARAM_KEYS.software.minGpuTier);
    if (minGpu !== null) {
      pills.push(`Min GPU: ${minGpu}`);
    }
    const offsetAim = getBooleanParam(product, STANDARD_PARAM_KEYS.software.supportsOffsetAim);
    if (offsetAim === true) {
      pills.push("Offset Aim Shift");
    }
  } else if (product.category === "accessory") {
    const solves = getStringParam(product, STANDARD_PARAM_KEYS.accessory.solvesObstacle);
    if (solves !== null) {
      pills.push(`Clears ${solves.replace(/_/g, " ")}`);
    }
    const reqSide = getNumberParam(product, STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm);
    if (reqSide !== null) {
      pills.push(`Needs ${formatBlueprintSmallLength(reqSide, unitSystem, 0)} side space`);
    }
  }

  return pills;
}
