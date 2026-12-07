import { STANDARD_PARAM_KEYS } from "./types";
import type {
  AvailabilityStatus,
  CanonicalUnit,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  MetricMethod,
  ParameterDefinition,
  ParameterPrimitiveValue,
  SoftwareCompatibilityRule,
  UnitSystem,
} from "./types";
import { formatParameterValue, formatUsd } from "./units";

export interface ParameterPercentileResult {
  readonly percentile: number;
  readonly rank: number;
  readonly totalCount: number;
  readonly summaryText: string;
}

export interface GenerationParameterChange {
  readonly key: string;
  readonly label: string;
  readonly group: string;
  readonly unit: CanonicalUnit;
  readonly previousValue: ParameterPrimitiveValue | null;
  readonly currentValue: ParameterPrimitiveValue | null;
  readonly previousFormatted: string;
  readonly currentFormatted: string;
  readonly numericDelta: number | null;
  readonly direction: "improved" | "regressed" | "changed";
}

export interface GenerationDiffResult {
  readonly currentSlug: string;
  readonly predecessorSlug: string;
  readonly previousMsrpUsd: number | null;
  readonly currentMsrpUsd: number | null;
  readonly msrpDeltaUsd: number | null;
  readonly baseVendorAnnualDeltaUsd: number;
  readonly parameterChanges: readonly GenerationParameterChange[];
}

const MIN_PERCENTILE_SAMPLE_SIZE = 5;

const HERO_PARAM_KEYS_BY_CATEGORY: Readonly<Record<CategoryId, readonly string[]>> = {
  "launch-monitor": [
    STANDARD_PARAM_KEYS.launchMonitor.trackingTech,
    STANDARD_PARAM_KEYS.launchMonitor.placement,
    STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
  ],
  projector: [
    STANDARD_PARAM_KEYS.projector.nativeResolution,
    STANDARD_PARAM_KEYS.projector.brightnessLumens,
    STANDARD_PARAM_KEYS.projector.throwRatioMin,
  ],
  enclosure: [
    STANDARD_PARAM_KEYS.enclosure.enclosureType,
    STANDARD_PARAM_KEYS.enclosure.outerWidthMm,
    STANDARD_PARAM_KEYS.enclosure.outerHeightMm,
    STANDARD_PARAM_KEYS.enclosure.aspectRatio,
  ],
  mat: [
    STANDARD_PARAM_KEYS.mat.totalThicknessMm,
    STANDARD_PARAM_KEYS.mat.jointProtection,
    STANDARD_PARAM_KEYS.mat.replaceableHittingStrip,
  ],
  software: [
    STANDARD_PARAM_KEYS.software.supportedPlatforms,
    STANDARD_PARAM_KEYS.software.courseCount,
    STANDARD_PARAM_KEYS.software.minGpuTier,
  ],
  accessory: [
    STANDARD_PARAM_KEYS.accessory.accessoryKind,
    STANDARD_PARAM_KEYS.accessory.solvesObstacle,
    STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm,
  ],
};

const GENERIC_LEADING_BRAND_WORDS = new Set(["the", "a", "an", "real", "shop", "full"]);

/**
 * Formats a product's canonical display name without duplicating the brand prefix
 * (e.g. "Carl's Place" + "Carl's Safety Baffles" -> "Carl's Safety Baffles",
 * "Foresight Sports" + "Foresight Falcon" -> "Foresight Falcon").
 */
export function formatFullProductName(brandName: string, modelName: string): string {
  const trimmedBrand = brandName.trim();
  const trimmedModel = modelName.trim();
  if (trimmedBrand.length === 0) {
    return trimmedModel;
  }

  const lowerBrand = trimmedBrand.toLowerCase();
  const lowerModel = trimmedModel.toLowerCase();
  if (lowerModel.startsWith(lowerBrand)) {
    return trimmedModel;
  }

  const brandTokens = trimmedBrand.split(/\s+/).filter(Boolean);
  const firstToken = brandTokens[0];
  if (
    brandTokens.length >= 2 &&
    firstToken !== undefined &&
    firstToken.length >= 4 &&
    !GENERIC_LEADING_BRAND_WORDS.has(firstToken.toLowerCase()) &&
    lowerModel.startsWith(`${firstToken.toLowerCase()} `)
  ) {
    return trimmedModel;
  }

  return `${trimmedBrand} ${trimmedModel}`;
}

function formatAvailabilityLabel(availability: AvailabilityStatus): string {
  switch (availability) {
    case "current":
      return "current-production";
    case "discontinued":
      return "discontinued";
    case "upcoming":
      return "upcoming";
  }
}

function formatPricingClause(
  product: CatalogProduct,
  softwareCompatibility?: readonly SoftwareCompatibilityRule[],
): string {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return "available free of charge";
    }
    const lifetimeUsd = product.softwareLifetimeUsd;
    const hasPositiveLifetime = lifetimeUsd !== undefined && lifetimeUsd !== null && lifetimeUsd > 0;

    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      if (hasPositiveLifetime) {
        return `priced at ${formatUsd(product.softwareAnnualUsd)}/yr (or ${formatUsd(lifetimeUsd)} one-time)`;
      }
      return `priced at ${formatUsd(product.softwareAnnualUsd)}/yr`;
    }
    if (hasPositiveLifetime) {
      return `priced at ${formatUsd(lifetimeUsd)} one-time`;
    }
  }

  const msrpPart =
    product.msrpUsd !== null
      ? `listed at an official MSRP of ${formatUsd(product.msrpUsd)}`
      : "with official MSRP not disclosed by the manufacturer";

  if (product.baseVendorAnnualUsd > 0) {
    return `${msrpPart} plus a ${formatUsd(product.baseVendorAnnualUsd)}/yr base vendor subscription`;
  }
  if (product.category === "launch-monitor") {
    const paidSimRules = (softwareCompatibility ?? []).filter(
      (rule) =>
        rule.launchMonitorSlug === product.slug &&
        rule.supportLevel !== "unsupported" &&
        (rule.requiredVendorAnnualUsd > 0 || rule.oneTimeUnlockUsd > 0),
    );
    if (paidSimRules.length > 0) {
      const positiveAnnualFees = paidSimRules.map((rule) => rule.requiredVendorAnnualUsd).filter((fee) => fee > 0);
      const positiveOneTimeFees = paidSimRules.map((rule) => rule.oneTimeUnlockUsd).filter((fee) => fee > 0);
      if (positiveAnnualFees.length > 0) {
        const minAnnual = Math.min(...positiveAnnualFees);
        return `${msrpPart} with $0 base device fee (third-party sim software unlocks start at ${formatUsd(minAnnual)}/yr)`;
      }
      if (positiveOneTimeFees.length > 0) {
        const minOneTime = Math.min(...positiveOneTimeFees);
        return `${msrpPart} with $0 base annual fee (third-party sim unlock starts at ${formatUsd(minOneTime)} one-time)`;
      }
    }
    return `${msrpPart} with $0 mandatory annual hardware fees`;
  }
  return msrpPart;
}

function extractNormalizedDomain(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname
      .trim()
      .toLowerCase()
      .replace(/^www\./, "");
    return host.length > 0 ? host : null;
  } catch {
    return null;
  }
}

export function countUniqueProductSourceDomains(product: CatalogProduct): number {
  const domains = new Set<string>();

  const registerUrl = (url: string): void => {
    const domain = extractNormalizedDomain(url);
    if (domain !== null) {
      domains.add(domain);
    }
  };

  if (product.msrpSource !== null) {
    registerUrl(product.msrpSource.url);
  }

  for (const record of Object.values(product.parameters)) {
    if (record.status === "present") {
      registerUrl(record.source.url);
    } else if (record.sources !== undefined) {
      for (const citation of record.sources) {
        registerUrl(citation.url);
      }
    }
  }

  for (const listing of product.retailerListings) {
    registerUrl(listing.url);
  }

  return domains.size;
}

function collectKeySpecHighlights(product: CatalogProduct, categoryDef: CategoryDefinition): string[] {
  const paramByKey = new Map<string, ParameterDefinition>();
  for (const param of categoryDef.parameters) {
    paramByKey.set(param.key, param);
  }

  const orderedCandidateKeys: string[] = [];
  for (const heroKey of HERO_PARAM_KEYS_BY_CATEGORY[product.category]) {
    orderedCandidateKeys.push(heroKey);
  }
  for (const param of categoryDef.parameters) {
    if (!orderedCandidateKeys.includes(param.key)) {
      orderedCandidateKeys.push(param.key);
    }
  }

  const highlights: string[] = [];
  for (const key of orderedCandidateKeys) {
    if (highlights.length >= 3) {
      break;
    }
    const paramDef = paramByKey.get(key);
    const record = product.parameters[key];
    if (paramDef === undefined || record?.status !== "present") {
      continue;
    }
    const formattedValue = formatParameterValue(paramDef, record, "imperial");
    highlights.push(`${paramDef.label.toLowerCase()}: ${formattedValue}`);
  }

  return highlights;
}

/**
 * Generates the opening English summary fact sentence for a product detail page,
 * including brand/model, availability, MSRP/subscription facts, key positioning specs,
 * verification date, and deduplicated official/retailer domain count.
 */
export function buildProductSummaryFact(
  product: CatalogProduct,
  categoryDef: CategoryDefinition,
  softwareCompatibility?: readonly SoftwareCompatibilityRule[],
): string {
  const fullName = formatFullProductName(product.brandName, product.modelName);
  const availabilityLabel = formatAvailabilityLabel(product.availability);
  const categoryLabel = categoryDef.singularName.toLowerCase();
  const pricingClause = formatPricingClause(product, softwareCompatibility);
  const highlights = collectKeySpecHighlights(product, categoryDef);
  const verifiedDate = product.lastVerifiedAt.slice(0, 10);
  const domainCount = countUniqueProductSourceDomains(product);
  const sourceNoun = domainCount === 1 ? "source" : "sources";

  const highlightClause = highlights.length > 0 ? `, featuring ${highlights.join(", ")}` : "";

  return `${fullName} is a ${availabilityLabel} ${categoryLabel} ${pricingClause}${highlightClause}. Verified on ${verifiedDate} across ${String(domainCount)} official/retailer ${sourceNoun}.`;
}

/**
 * Prefers a curated per-product summary fact when available, falling back to the
 * compatibility-aware auto-generated summary fact sentence.
 */
export function resolveProductSummaryFact(
  product: CatalogProduct,
  categoryDef: CategoryDefinition,
  softwareCompatibility?: readonly SoftwareCompatibilityRule[],
): string {
  const curated = product.summaryFact?.trim();
  if (curated !== undefined && curated.length > 0) {
    return curated;
  }
  return buildProductSummaryFact(product, categoryDef, softwareCompatibility);
}

function formatOrdinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${String(n)}th`;
  }
  switch (n % 10) {
    case 1:
      return `${String(n)}st`;
    case 2:
      return `${String(n)}nd`;
    case 3:
      return `${String(n)}rd`;
    default:
      return `${String(n)}th`;
  }
}

function getPresentNumericValue(product: CatalogProduct, paramKey: string): number | null {
  const record = product.parameters[paramKey];
  if (record?.status !== "present") {
    return null;
  }
  if (typeof record.value !== "number" || !Number.isFinite(record.value)) {
    return null;
  }
  return record.value;
}

/**
 * Computes the percentile and rank of `targetSlug` for a numeric parameter among
 * same-category `availability === "current"` products.
 * Returns `null` when fewer than 5 active models have a valid present numeric value,
 * when all active models share the exact same value (zero differentiation),
 * or when the target product itself is missing/inactive.
 */
export function computeParameterPercentile(
  products: readonly CatalogProduct[],
  targetSlug: string,
  paramKey: string,
  preferredDirection: "higher" | "lower" = "higher",
): ParameterPercentileResult | null {
  const targetProduct = products.find((item) => item.slug === targetSlug);
  if (targetProduct?.availability !== "current") {
    return null;
  }

  const targetValue = getPresentNumericValue(targetProduct, paramKey);
  if (targetValue === null) {
    return null;
  }

  const cohortValues: number[] = [];
  for (const candidate of products) {
    if (candidate.category !== targetProduct.category || candidate.availability !== "current") {
      continue;
    }
    const candidateValue = getPresentNumericValue(candidate, paramKey);
    if (candidateValue !== null) {
      cohortValues.push(candidateValue);
    }
  }

  const totalCount = cohortValues.length;
  if (totalCount < MIN_PERCENTILE_SAMPLE_SIZE) {
    return null;
  }

  let strictlyBetterCount = 0;
  let strictlyWorseCount = 0;
  let equalCount = 0;

  for (const value of cohortValues) {
    if (value === targetValue) {
      equalCount += 1;
    } else if (preferredDirection === "higher") {
      if (value > targetValue) {
        strictlyBetterCount += 1;
      } else {
        strictlyWorseCount += 1;
      }
    } else if (value < targetValue) {
      strictlyBetterCount += 1;
    } else {
      strictlyWorseCount += 1;
    }
  }

  // Zero differentiation across the active cohort
  if (equalCount === totalCount) {
    return null;
  }

  const rank = strictlyBetterCount + 1;
  const percentile = Math.round(((strictlyWorseCount + (equalCount - 1) / 2) / (totalCount - 1)) * 100);
  const rankPrefix = equalCount > 1 ? "Tied" : "Ranks";
  const summaryText = `${rankPrefix} #${String(rank)} of ${String(totalCount)} current models (${formatOrdinal(percentile)} percentile)`;

  return {
    percentile,
    rank,
    totalCount,
    summaryText,
  };
}

function isReadonlyStringArray(value: ParameterPrimitiveValue): value is readonly string[] {
  return Array.isArray(value);
}

function arePrimitiveValuesEqual(left: ParameterPrimitiveValue, right: ParameterPrimitiveValue): boolean {
  if (isReadonlyStringArray(left) && isReadonlyStringArray(right)) {
    const leftUniqueSorted = [...new Set(left)].sort();
    const rightUniqueSorted = [...new Set(right)].sort();
    if (leftUniqueSorted.length !== rightUniqueSorted.length) {
      return false;
    }
    return leftUniqueSorted.every((item, idx) => item === rightUniqueSorted[idx]);
  }
  return left === right;
}

function classifyParameterDirection(
  paramDef: ParameterDefinition,
  previousValue: ParameterPrimitiveValue | null,
  currentValue: ParameterPrimitiveValue | null,
  previousMethod: MetricMethod | undefined,
  currentMethod: MetricMethod | undefined,
  numericDelta: number | null,
): "improved" | "regressed" | "changed" {
  if (numericDelta !== null && numericDelta !== 0 && paramDef.preferredDirection !== undefined) {
    if (paramDef.preferredDirection === "higher") {
      return numericDelta > 0 ? "improved" : "regressed";
    }
    return numericDelta < 0 ? "improved" : "regressed";
  }

  const methodRank: Readonly<Record<string, number>> = {
    unsupported: 0,
    calculated: 1,
    measured: 2,
  };

  if (previousMethod !== undefined && currentMethod !== undefined && previousMethod !== currentMethod) {
    const prevMethodRank = methodRank[previousMethod];
    const currMethodRank = methodRank[currentMethod];
    if (prevMethodRank !== undefined && currMethodRank !== undefined) {
      return currMethodRank > prevMethodRank ? "improved" : "regressed";
    }
  }

  if (typeof previousValue === "string" && typeof currentValue === "string") {
    const prevRank = methodRank[previousValue];
    const currRank = methodRank[currentValue];
    if (prevRank !== undefined && currRank !== undefined && prevRank !== currRank) {
      return currRank > prevRank ? "improved" : "regressed";
    }
  }

  if (typeof previousValue === "boolean" && typeof currentValue === "boolean" && previousValue !== currentValue) {
    if (
      paramDef.supportsMeasurementMethod === true ||
      paramDef.key.startsWith("supports_") ||
      paramDef.key.startsWith("measures_")
    ) {
      return currentValue ? "improved" : "regressed";
    }
    if (paramDef.key.startsWith("requires_")) {
      return currentValue ? "regressed" : "improved";
    }
  }

  return "changed";
}

/**
 * Compares a current-generation product against its direct predecessor within the same category,
 * extracting MSRP difference, annual fee difference, and modified specifications.
 */
export function computeGenerationDiff(
  current: CatalogProduct,
  predecessor: CatalogProduct,
  categoryDef: CategoryDefinition,
  unitSystem: UnitSystem = "imperial",
): GenerationDiffResult {
  if (current.category !== categoryDef.id) {
    throw new Error(
      `Current product "${current.slug}" has category "${current.category}", expected "${categoryDef.id}"`,
    );
  }
  if (predecessor.category !== categoryDef.id) {
    throw new Error(
      `Predecessor product "${predecessor.slug}" has category "${predecessor.category}", expected "${categoryDef.id}"`,
    );
  }

  const msrpDeltaUsd =
    current.msrpUsd !== null && predecessor.msrpUsd !== null
      ? Math.round((current.msrpUsd - predecessor.msrpUsd) * 100) / 100
      : null;

  const baseVendorAnnualDeltaUsd =
    Math.round((current.baseVendorAnnualUsd - predecessor.baseVendorAnnualUsd) * 100) / 100;

  const parameterChanges: GenerationParameterChange[] = [];

  for (const paramDef of categoryDef.parameters) {
    const prevRecord = predecessor.parameters[paramDef.key];
    const currRecord = current.parameters[paramDef.key];

    if (prevRecord === undefined || currRecord === undefined) {
      continue;
    }

    if (prevRecord.status === "present" && currRecord.status === "present") {
      const sameValue = arePrimitiveValuesEqual(prevRecord.value, currRecord.value);
      const sameMethod = prevRecord.method === currRecord.method;
      if (sameValue && sameMethod) {
        continue;
      }

      const numericDelta =
        typeof prevRecord.value === "number" && typeof currRecord.value === "number"
          ? Math.round((currRecord.value - prevRecord.value) * 10000) / 10000
          : null;

      parameterChanges.push({
        key: paramDef.key,
        label: paramDef.label,
        group: paramDef.group,
        unit: paramDef.unit,
        previousValue: prevRecord.value,
        currentValue: currRecord.value,
        previousFormatted: formatParameterValue(paramDef, prevRecord, unitSystem),
        currentFormatted: formatParameterValue(paramDef, currRecord, unitSystem),
        numericDelta,
        direction: classifyParameterDirection(
          paramDef,
          prevRecord.value,
          currRecord.value,
          prevRecord.method,
          currRecord.method,
          numericDelta,
        ),
      });
      continue;
    }

    // Also surface transitions between "not_applicable" and "present" (e.g. adding built-in battery)
    const prevApplicableTransition =
      prevRecord.status === "missing" && prevRecord.reason === "not_applicable" && currRecord.status === "present";
    const currApplicableTransition =
      currRecord.status === "missing" && currRecord.reason === "not_applicable" && prevRecord.status === "present";

    if (prevApplicableTransition || currApplicableTransition) {
      parameterChanges.push({
        key: paramDef.key,
        label: paramDef.label,
        group: paramDef.group,
        unit: paramDef.unit,
        previousValue: prevRecord.status === "present" ? prevRecord.value : null,
        currentValue: currRecord.status === "present" ? currRecord.value : null,
        previousFormatted: formatParameterValue(paramDef, prevRecord, unitSystem),
        currentFormatted: formatParameterValue(paramDef, currRecord, unitSystem),
        numericDelta: null,
        direction: "changed",
      });
    }
  }

  return {
    currentSlug: current.slug,
    predecessorSlug: predecessor.slug,
    previousMsrpUsd: predecessor.msrpUsd,
    currentMsrpUsd: current.msrpUsd,
    msrpDeltaUsd,
    baseVendorAnnualDeltaUsd,
    parameterChanges,
  };
}
