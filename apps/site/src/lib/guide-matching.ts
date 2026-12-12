import type { CatalogProduct, CategoryDefinition, GuideTopic, SoftwareCompatibilityRule } from "@golfsim/catalog";
import { launchMonitorAllowsCeiling } from "@golfsim/sim-core";
import { analyzeVendorAnnualFee } from "@/components/catalog/vendor-fee-summary";

const ENUM_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["overhead_opener", "overhead_garage_opener", "center_garage_opener"],
  ["beside_ball", "side_floor"],
  ["behind_ball", "rear_floor"],
  ["low_beam_or_duct", "low_beam_duct"],
  ["laser", "laser_led"],
];

function areEnumValuesEquivalent(expectedRaw: string, actualRaw: string): boolean {
  const exp = expectedRaw.trim().toLowerCase();
  const act = actualRaw.trim().toLowerCase();
  if (exp === act) {
    return true;
  }
  return ENUM_SYNONYM_GROUPS.some((group) => group.includes(exp) && group.includes(act));
}

/** filterPreset key for "works under a room ceiling of N mm" scenario guides. */
export const GUIDE_ROOM_CEILING_KEY = "roomCeilingMm";

/** Ceiling height a guide is about, from its scenario rule or its published-minimum filter. */
export function getGuideCeilingMm(guide: GuideTopic): number | null {
  const scenario = guide.filterPreset[GUIDE_ROOM_CEILING_KEY];
  if (typeof scenario === "number") {
    return scenario;
  }
  const published = guide.filterPreset.min_ceiling_height_mm;
  return typeof published === "number" ? published : null;
}

export function matchesGuidePreset(
  product: CatalogProduct,
  category: CategoryDefinition,
  guide: GuideTopic,
  compatibilityRules: readonly SoftwareCompatibilityRule[],
  allProducts?: readonly CatalogProduct[] | undefined,
): boolean {
  if (product.category !== guide.category) {
    return false;
  }

  const preset = guide.filterPreset;
  const paramByKey = new Map(category.parameters.map((p) => [p.key, p]));

  const compatSoftware = preset.compatibleSoftware;
  if (typeof compatSoftware === "string") {
    const requiredLevel = typeof preset.supportLevel === "string" ? preset.supportLevel : null;
    const matchedRule = compatibilityRules.find(
      (rule) =>
        rule.launchMonitorSlug === product.slug &&
        rule.softwareSlug.toLowerCase() === compatSoftware.toLowerCase() &&
        (requiredLevel !== null ? rule.supportLevel === requiredLevel : rule.supportLevel !== "unsupported"),
    );
    if (matchedRule === undefined) {
      return false;
    }
  }

  for (const [key, expected] of Object.entries(preset)) {
    if (key === "compatibleSoftware" || key === "supportLevel") {
      continue;
    }
    // Scenario rule: the unit itself must install under a room ceiling of this height.
    if (key === GUIDE_ROOM_CEILING_KEY && typeof expected === "number") {
      if (!launchMonitorAllowsCeiling(product, expected)) {
        return false;
      }
      continue;
    }
    if (key === "baseVendorAnnualUsd" && typeof expected === "number") {
      const feeSummary = analyzeVendorAnnualFee(product, compatibilityRules, allProducts);
      if (expected === 0) {
        if (!feeSummary.isTrulyZeroVendorFee) {
          return false;
        }
      } else if (feeSummary.effectiveAnnualUsd > expected) {
        return false;
      }
      continue;
    }

    const paramDef = paramByKey.get(key);
    const rec = product.parameters[key];
    if (rec?.status !== "present") {
      return false;
    }

    if (typeof expected === "number") {
      if (typeof rec.value !== "number") {
        return false;
      }
      if (paramDef?.preferredDirection === "higher") {
        if (rec.value < expected) return false;
      } else {
        if (rec.value > expected) return false;
      }
    } else if (typeof expected === "boolean") {
      if (rec.value !== expected) {
        return false;
      }
    } else if (typeof expected === "string") {
      if (Array.isArray(rec.value)) {
        const hit = rec.value.some((v) => areEnumValuesEquivalent(expected, String(v)));
        if (!hit) return false;
      } else if (!areEnumValuesEquivalent(expected, String(rec.value))) {
        return false;
      }
    }
  }

  return true;
}
