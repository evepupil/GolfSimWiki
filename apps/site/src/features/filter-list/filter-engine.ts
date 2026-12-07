import {
  formatLength,
  formatUsd,
  formatWeight,
  type CatalogProduct,
  type CategoryDefinition,
  type ParameterDefinition,
  type SoftwareCompatibilityRule,
  type UnitSystem,
} from "@golfsim/catalog";
import { checkProductRoomFit, type ProductRoomFitResult, type RoomSpec } from "@golfsim/sim-core";
import { getAllProducts, getSoftwareCompatibility } from "@/lib/catalog-data";
import { analyzeVendorAnnualFee } from "@/components/catalog/vendor-fee-summary";
import type { StoredRoomFilterState } from "@/features/filter-list/room-filter-store";

export type CatalogSortKey =
  | "featured"
  | "msrp_asc"
  | "msrp_desc"
  | "three_year_asc"
  | "name_asc"
  | `param_asc:${string}`
  | `param_desc:${string}`;

export type CatalogViewMode = "grid" | "table";

export interface CategoryFilterState {
  readonly query: string;
  readonly brands: readonly string[];
  readonly availability: "current_only" | "all";
  readonly zeroMandatoryFeeOnly: boolean;
  readonly maxMsrpUsd: number | null;
  readonly enumFilters: Readonly<Record<string, readonly string[]>>;
  readonly booleanFilters: Readonly<Record<string, boolean>>;
  readonly numericRanges: Readonly<Record<string, readonly [number, number]>>;
  readonly sortKey: CatalogSortKey;
  readonly viewMode: CatalogViewMode;
}

export const INITIAL_CATEGORY_FILTER_STATE: CategoryFilterState = {
  query: "",
  brands: [],
  availability: "all",
  zeroMandatoryFeeOnly: false,
  maxMsrpUsd: null,
  enumFilters: {},
  booleanFilters: {},
  numericRanges: {},
  sortKey: "featured",
  viewMode: "grid",
};

export function formatEnumFilterLabel(token: string): string {
  if (!/^[a-z][a-z0-9_]*$/.test(token)) {
    return token;
  }
  const specials: Readonly<Record<string, string>> = {
    pc: "PC",
    ios: "iOS",
    ipados: "iPadOS",
    macos: "macOS",
    diy: "DIY",
    led: "LED",
    uhd: "UHD",
  };
  return token
    .split("_")
    .map((word) => specials[word] ?? `${(word[0] ?? "").toUpperCase()}${word.slice(1)}`)
    .join(" ");
}

export function formatNumericParamBound(val: number, paramDef: ParameterDefinition, unitSystem: UnitSystem): string {
  switch (paramDef.unit) {
    case "mm":
      return formatLength(Math.max(0, Math.round(val)), unitSystem);
    case "g":
      return formatWeight(Math.max(0, Math.round(val)), unitSystem);
    case "usd":
      return formatUsd(val);
    case "lumens":
      return `${Math.round(val).toLocaleString("en-US")} lm`;
    case "ratio":
      return `${val.toFixed(2)}:1`;
    case "hours":
      return `${(Math.round(val * 10) / 10).toString()} hrs`;
    case "year":
      return String(Math.round(val));
    case "db":
      return `${(Math.round(val * 10) / 10).toString()} dB`;
    case "count":
    case null:
      return Math.round(val).toLocaleString("en-US");
  }
}

export interface NumericHistogramSummary {
  readonly min: number;
  readonly max: number;
  readonly bins: readonly number[];
}

export function computeNumericHistogram(
  products: readonly CatalogProduct[],
  extractNumber: (p: CatalogProduct) => number | null,
  binCount = 12,
): NumericHistogramSummary | null {
  const values: number[] = [];
  for (const p of products) {
    const val = extractNumber(p);
    if (val !== null && Number.isFinite(val)) {
      values.push(val);
    }
  }
  if (values.length < 2) {
    return null;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (min >= max) {
    return null;
  }

  const counts = Array.from({ length: binCount }, () => 0);
  const span = max - min;
  for (const val of values) {
    const rawIdx = Math.floor(((val - min) / span) * binCount);
    const idx = Math.min(binCount - 1, Math.max(0, rawIdx));
    counts[idx] = (counts[idx] ?? 0) + 1;
  }
  return { min, max, bins: counts };
}

export function estimateProductStandaloneThreeYearUsd(
  product: CatalogProduct,
  softwareCompatibility?: readonly SoftwareCompatibilityRule[] | undefined,
  allProducts?: readonly CatalogProduct[] | undefined,
): number | null {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return 0;
    }
    if (product.softwareBillingMode === "one_time") {
      return product.softwareLifetimeUsd ?? product.msrpUsd;
    }
    if (product.softwareAnnualUsd !== undefined) {
      if (
        product.softwareLifetimeUsd !== undefined &&
        product.softwareLifetimeUsd !== null &&
        product.softwareLifetimeUsd <= product.softwareAnnualUsd * 3
      ) {
        return product.softwareLifetimeUsd;
      }
      return product.softwareAnnualUsd * 3;
    }
    return product.msrpUsd;
  }
  if (product.msrpUsd === null) {
    return null;
  }
  if (product.category === "launch-monitor" && softwareCompatibility !== undefined) {
    const fee = analyzeVendorAnnualFee(product, softwareCompatibility, allProducts);
    return product.msrpUsd + fee.effectiveAnnualUsd * 3 + fee.minThirdPartyOneTimeUsd;
  }
  return product.msrpUsd + product.baseVendorAnnualUsd * 3;
}

export function extractProductEffectivePriceUsd(product: CatalogProduct): number | null {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return 0;
    }
    if (product.softwareBillingMode === "annual" && product.softwareAnnualUsd !== undefined) {
      return product.softwareAnnualUsd;
    }
    if (
      product.softwareBillingMode === "one_time" &&
      product.softwareLifetimeUsd !== undefined &&
      product.softwareLifetimeUsd !== null
    ) {
      return product.softwareLifetimeUsd;
    }
    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      return product.softwareAnnualUsd;
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      return product.softwareLifetimeUsd;
    }
  }
  if (product.msrpUsd !== null) {
    return product.msrpUsd;
  }
  return null;
}

function matchesSingleProduct(
  product: CatalogProduct,
  filter: CategoryFilterState,
  roomFilter: StoredRoomFilterState,
  roomFit: ProductRoomFitResult | undefined,
  softwareCompatibility: readonly SoftwareCompatibilityRule[],
  allProducts: readonly CatalogProduct[],
): boolean {
  if (filter.availability === "current_only" && product.availability !== "current") {
    return false;
  }

  if (filter.query.trim().length > 0) {
    const q = filter.query.trim().toLowerCase();
    const text = `${product.brandName} ${product.modelName} ${product.slug}`.toLowerCase();
    if (!text.includes(q)) {
      return false;
    }
  }

  if (filter.brands.length > 0 && !filter.brands.includes(product.brandSlug)) {
    return false;
  }

  if (filter.zeroMandatoryFeeOnly) {
    const feeSummary = analyzeVendorAnnualFee(product, softwareCompatibility, allProducts);
    if (!feeSummary.isTrulyZeroVendorFee) {
      return false;
    }
  }

  if (filter.maxMsrpUsd !== null) {
    const price = extractProductEffectivePriceUsd(product);
    if (price === null || price > filter.maxMsrpUsd) {
      return false;
    }
  }

  if (roomFilter.enabled && roomFilter.hideNonFitting && roomFit !== undefined && !roomFit.fits) {
    return false;
  }

  for (const [paramKey, selectedValues] of Object.entries(filter.enumFilters)) {
    if (selectedValues.length === 0) {
      continue;
    }
    const rec = product.parameters[paramKey];
    if (rec?.status !== "present") {
      return false;
    }
    if (Array.isArray(rec.value)) {
      const lowerSet = new Set(rec.value.map((v) => String(v).toLowerCase()));
      const anyHit = selectedValues.some((sel) => lowerSet.has(sel.toLowerCase()));
      if (!anyHit) {
        return false;
      }
    } else {
      const strVal = String(rec.value).toLowerCase();
      const hit = selectedValues.some((sel) => sel.toLowerCase() === strVal);
      if (!hit) {
        return false;
      }
    }
  }

  for (const [paramKey, expectedBool] of Object.entries(filter.booleanFilters)) {
    const rec = product.parameters[paramKey];
    if (rec?.status !== "present" || typeof rec.value !== "boolean" || rec.value !== expectedBool) {
      return false;
    }
  }

  for (const [paramKey, range] of Object.entries(filter.numericRanges)) {
    const [minVal, maxVal] = range;
    const rec = product.parameters[paramKey];
    if (rec?.status !== "present" || typeof rec.value !== "number") {
      return false;
    }
    if (rec.value < minVal || rec.value > maxVal) {
      return false;
    }
  }

  return true;
}

export function sortCatalogProducts(
  products: readonly CatalogProduct[],
  sortKey: CatalogSortKey,
  roomFitBySlug: ReadonlyMap<string, ProductRoomFitResult>,
  roomFilterEnabled: boolean,
  softwareCompatibility: readonly SoftwareCompatibilityRule[],
  allProducts: readonly CatalogProduct[],
): readonly CatalogProduct[] {
  const copy = [...products];

  copy.sort((a, b) => {
    if (sortKey === "featured") {
      if (roomFilterEnabled) {
        const fitA = roomFitBySlug.get(a.slug)?.fits !== false ? 0 : 1;
        const fitB = roomFitBySlug.get(b.slug)?.fits !== false ? 0 : 1;
        if (fitA !== fitB) {
          return fitA - fitB;
        }
      }
      const availA = a.availability === "current" ? 0 : 1;
      const availB = b.availability === "current" ? 0 : 1;
      if (availA !== availB) {
        return availA - availB;
      }
      const priceA = extractProductEffectivePriceUsd(a) ?? Number.MAX_SAFE_INTEGER;
      const priceB = extractProductEffectivePriceUsd(b) ?? Number.MAX_SAFE_INTEGER;
      if (priceA !== priceB) {
        return priceA - priceB;
      }
      return `${a.brandName} ${a.modelName}`.localeCompare(`${b.brandName} ${b.modelName}`);
    }

    if (sortKey === "name_asc") {
      return `${a.brandName} ${a.modelName}`.localeCompare(`${b.brandName} ${b.modelName}`);
    }

    if (sortKey === "msrp_asc" || sortKey === "msrp_desc") {
      const priceA = extractProductEffectivePriceUsd(a);
      const priceB = extractProductEffectivePriceUsd(b);
      if (priceA === null && priceB === null) {
        return a.modelName.localeCompare(b.modelName);
      }
      if (priceA === null) {
        return 1;
      }
      if (priceB === null) {
        return -1;
      }
      return sortKey === "msrp_asc" ? priceA - priceB : priceB - priceA;
    }

    if (sortKey === "three_year_asc") {
      const tcoA = estimateProductStandaloneThreeYearUsd(a, softwareCompatibility, allProducts);
      const tcoB = estimateProductStandaloneThreeYearUsd(b, softwareCompatibility, allProducts);
      if (tcoA === null && tcoB === null) {
        return a.modelName.localeCompare(b.modelName);
      }
      if (tcoA === null) {
        return 1;
      }
      if (tcoB === null) {
        return -1;
      }
      return tcoA - tcoB;
    }

    if (sortKey.startsWith("param_asc:") || sortKey.startsWith("param_desc:")) {
      const asc = sortKey.startsWith("param_asc:");
      const paramKey = sortKey.slice(asc ? "param_asc:".length : "param_desc:".length);
      const recA = a.parameters[paramKey];
      const recB = b.parameters[paramKey];
      const numA = recA?.status === "present" && typeof recA.value === "number" ? recA.value : null;
      const numB = recB?.status === "present" && typeof recB.value === "number" ? recB.value : null;
      if (numA === null && numB === null) {
        return a.modelName.localeCompare(b.modelName);
      }
      if (numA === null) {
        return 1;
      }
      if (numB === null) {
        return -1;
      }
      return asc ? numA - numB : numB - numA;
    }

    return 0;
  });

  return copy;
}

export function countActiveFilters(filter: CategoryFilterState, roomFilter: StoredRoomFilterState): number {
  let count = 0;
  if (filter.query.trim().length > 0) count += 1;
  if (filter.brands.length > 0) count += 1;
  if (filter.availability === "current_only") count += 1;
  if (filter.zeroMandatoryFeeOnly) count += 1;
  if (filter.maxMsrpUsd !== null) count += 1;
  if (roomFilter.enabled && roomFilter.hideNonFitting) count += 1;
  for (const vals of Object.values(filter.enumFilters)) {
    if (vals.length > 0) count += 1;
  }
  count += Object.keys(filter.booleanFilters).length;
  count += Object.keys(filter.numericRanges).length;
  return count;
}

export interface FilterRelaxationOption {
  readonly id: string;
  readonly label: string;
  readonly recoveredCount: number;
  readonly apply: () => void;
}

export function buildFilterRelaxations(options: {
  readonly allProducts: readonly CatalogProduct[];
  readonly category: CategoryDefinition;
  readonly filter: CategoryFilterState;
  readonly setFilter: (next: CategoryFilterState) => void;
  readonly roomFilter: StoredRoomFilterState;
  readonly roomSpec: RoomSpec;
  readonly updateRoomFilter: (patch: Partial<StoredRoomFilterState>) => void;
  readonly roomFitBySlug: ReadonlyMap<string, ProductRoomFitResult>;
  readonly unitSystem: UnitSystem;
}): readonly FilterRelaxationOption[] {
  const {
    allProducts,
    category,
    filter,
    setFilter,
    roomFilter,
    roomSpec,
    updateRoomFilter,
    roomFitBySlug,
    unitSystem,
  } = options;

  if (allProducts.length === 0) {
    return [];
  }

  const softwareCompatibility = getSoftwareCompatibility();
  const catalogProducts = getAllProducts();
  const paramByKey = new Map<string, ParameterDefinition>(category.parameters.map((p) => [p.key, p]));
  const suggestions: FilterRelaxationOption[] = [];

  const countMatching = (
    candidateFilter: CategoryFilterState,
    candidateRoom: StoredRoomFilterState,
    customFitMap?: ReadonlyMap<string, ProductRoomFitResult>,
  ): number => {
    const fitMap = customFitMap ?? roomFitBySlug;
    let total = 0;
    for (const p of allProducts) {
      if (
        matchesSingleProduct(
          p,
          candidateFilter,
          candidateRoom,
          fitMap.get(p.slug),
          softwareCompatibility,
          catalogProducts,
        )
      ) {
        total += 1;
      }
    }
    return total;
  };

  if (roomFilter.enabled && roomFilter.hideNonFitting) {
    const deeperDepthMm = roomFilter.depthMm + 610;
    const deeperSpec: RoomSpec = { ...roomSpec, depthMm: deeperDepthMm };
    const deeperFitMap = new Map<string, ProductRoomFitResult>();
    for (const p of allProducts) {
      deeperFitMap.set(p.slug, checkProductRoomFit(p, deeperSpec, null, unitSystem));
    }
    const deeperCount = countMatching(filter, { ...roomFilter, depthMm: deeperDepthMm }, deeperFitMap);
    if (deeperCount > 0) {
      suggestions.push({
        id: "relax-room-depth",
        label: `Increase room depth from ${formatLength(roomFilter.depthMm, unitSystem)} to ${formatLength(deeperDepthMm, unitSystem)}`,
        recoveredCount: deeperCount,
        apply: () => updateRoomFilter({ depthMm: deeperDepthMm }),
      });
    }

    const unhiddenCount = countMatching(filter, { ...roomFilter, hideNonFitting: false });
    if (unhiddenCount > 0) {
      suggestions.push({
        id: "show-non-fitting",
        label: "Show models that exceed your room limits (with warning badges)",
        recoveredCount: unhiddenCount,
        apply: () => updateRoomFilter({ hideNonFitting: false }),
      });
    }
  }

  if (filter.zeroMandatoryFeeOnly) {
    const next = { ...filter, zeroMandatoryFeeOnly: false };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      suggestions.push({
        id: "relax-zero-fee",
        label: "Include models with paid 3rd-party vendor unlock tiers",
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  if (filter.maxMsrpUsd !== null) {
    const next = { ...filter, maxMsrpUsd: null };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      suggestions.push({
        id: "relax-max-msrp",
        label: `Remove ${formatUsd(filter.maxMsrpUsd)} max price limit`,
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  if (filter.query.trim().length > 0) {
    const next = { ...filter, query: "" };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      suggestions.push({
        id: "relax-query",
        label: `Clear keyword "${filter.query.trim()}"`,
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  if (filter.brands.length > 0) {
    const next = { ...filter, brands: [] };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      suggestions.push({
        id: "relax-brands",
        label: "Include all brands",
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  if (filter.availability === "current_only") {
    const next = { ...filter, availability: "all" as const };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      suggestions.push({
        id: "relax-availability",
        label: "Include discontinued & upcoming models",
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  for (const key of Object.keys(filter.enumFilters)) {
    if ((filter.enumFilters[key]?.length ?? 0) === 0) continue;
    const copyEnums = { ...filter.enumFilters };
    delete copyEnums[key];
    const next = { ...filter, enumFilters: copyEnums };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      const label = paramByKey.get(key)?.label ?? key;
      suggestions.push({
        id: `relax-enum-${key}`,
        label: `Remove ${label} filter`,
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  for (const key of Object.keys(filter.booleanFilters)) {
    const copyBools = { ...filter.booleanFilters };
    delete copyBools[key];
    const next = { ...filter, booleanFilters: copyBools };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      const label = paramByKey.get(key)?.label ?? key;
      suggestions.push({
        id: `relax-bool-${key}`,
        label: `Remove ${label} requirement`,
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  for (const key of Object.keys(filter.numericRanges)) {
    const copyRanges = { ...filter.numericRanges };
    delete copyRanges[key];
    const next = { ...filter, numericRanges: copyRanges };
    const c = countMatching(next, roomFilter);
    if (c > 0) {
      const label = paramByKey.get(key)?.label ?? key;
      suggestions.push({
        id: `relax-range-${key}`,
        label: `Widen ${label} range`,
        recoveredCount: c,
        apply: () => setFilter(next),
      });
    }
  }

  suggestions.sort((a, b) => b.recoveredCount - a.recoveredCount);
  return suggestions.slice(0, 4);
}

export function filterAndSortCategoryProducts(options: {
  readonly products: readonly CatalogProduct[];
  readonly filter: CategoryFilterState;
  readonly roomFilter: StoredRoomFilterState;
  readonly roomSpec: RoomSpec;
  readonly unitSystem?: UnitSystem | undefined;
}): {
  readonly filteredProducts: readonly CatalogProduct[];
  readonly roomFitBySlug: ReadonlyMap<string, ProductRoomFitResult>;
  readonly fittingTotalCount: number;
} {
  const { products, filter, roomFilter, roomSpec, unitSystem = "imperial" } = options;
  const softwareCompatibility = getSoftwareCompatibility();
  const catalogProducts = getAllProducts();

  const roomFitBySlug = new Map<string, ProductRoomFitResult>();
  let fittingTotalCount = 0;

  if (roomFilter.enabled) {
    for (const product of products) {
      const fit = checkProductRoomFit(product, roomSpec, null, unitSystem);
      roomFitBySlug.set(product.slug, fit);
      if (fit.fits) {
        fittingTotalCount += 1;
      }
    }
  } else {
    fittingTotalCount = products.length;
  }

  const matched = products.filter((p) =>
    matchesSingleProduct(p, filter, roomFilter, roomFitBySlug.get(p.slug), softwareCompatibility, catalogProducts),
  );
  const sorted = sortCatalogProducts(
    matched,
    filter.sortKey,
    roomFitBySlug,
    roomFilter.enabled,
    softwareCompatibility,
    catalogProducts,
  );

  return {
    filteredProducts: sorted,
    roomFitBySlug,
    fittingTotalCount,
  };
}
