import type { CatalogProduct, SoftwareCompatibilityRule } from "@golfsim/catalog";
import { getProductsByCategory } from "@/lib/catalog-data";

const CANONICAL_FALLBACK_SOFTWARE: readonly CatalogProduct[] = [
  {
    slug: "gspro",
    category: "software",
    brandSlug: "gspro",
    brandName: "GSPro",
    modelName: "GSPro",
    availability: "current",
    releaseYear: 2022,
    predecessorSlug: null,
    msrpUsd: 250,
    msrpSource: {
      url: "https://gsprogolf.com",
      kind: "official",
      checkedAt: "2026-12-07",
    },
    baseVendorAnnualUsd: 0,
    softwareBillingMode: "annual",
    softwareAnnualUsd: 250,
    softwareLifetimeUsd: null,
    lastVerifiedAt: "2026-12-07",
    images: [],
    parameters: {},
    retailerListings: [],
  },
  {
    slug: "awesome-golf",
    category: "software",
    brandSlug: "awesome-golf",
    brandName: "Awesome Golf",
    modelName: "Awesome Golf",
    availability: "current",
    releaseYear: 2021,
    predecessorSlug: null,
    msrpUsd: 349.99,
    msrpSource: {
      url: "https://www.awesome-golf.com",
      kind: "official",
      checkedAt: "2026-12-07",
    },
    baseVendorAnnualUsd: 0,
    softwareBillingMode: "hybrid",
    softwareAnnualUsd: 159.99,
    softwareLifetimeUsd: 349.99,
    lastVerifiedAt: "2026-12-07",
    images: [],
    parameters: {},
    retailerListings: [],
  },
  {
    slug: "e6-connect",
    category: "software",
    brandSlug: "trugolf",
    brandName: "TruGolf",
    modelName: "E6 Connect",
    availability: "current",
    releaseYear: 2020,
    predecessorSlug: null,
    msrpUsd: 300,
    msrpSource: {
      url: "https://e6golf.com",
      kind: "official",
      checkedAt: "2026-12-07",
    },
    baseVendorAnnualUsd: 0,
    softwareBillingMode: "annual",
    softwareAnnualUsd: 300,
    softwareLifetimeUsd: null,
    lastVerifiedAt: "2026-12-07",
    images: [],
    parameters: {},
    retailerListings: [],
  },
];

export function getTargetSoftwareOptions(): readonly CatalogProduct[] {
  const fromCatalog = getProductsByCategory("software");
  const bySlug = new Map<string, CatalogProduct>();

  for (const product of fromCatalog) {
    bySlug.set(product.slug, product);
  }
  for (const fallback of CANONICAL_FALLBACK_SOFTWARE) {
    if (!bySlug.has(fallback.slug)) {
      bySlug.set(fallback.slug, fallback);
    }
  }

  const preferredOrder = ["gspro", "awesome-golf", "e6-connect"];
  const ordered: CatalogProduct[] = [];
  for (const slug of preferredOrder) {
    const found = bySlug.get(slug);
    if (found !== undefined) {
      ordered.push(found);
      bySlug.delete(slug);
    }
  }
  for (const remaining of bySlug.values()) {
    ordered.push(remaining);
  }
  return ordered;
}

export function getGsproSoftwareOption(): CatalogProduct {
  const options = getTargetSoftwareOptions();
  return options.find((item) => item.slug === "gspro") ?? CANONICAL_FALLBACK_SOFTWARE[0]!;
}

/**
 * Picks the initial target simulation software slug for a launch monitor's 3-Year TCO estimator:
 * - Prefers `"gspro"` when `softwareCompatibility` has a non-`"unsupported"` rule for `"gspro"`;
 * - Otherwise falls back to the first software option with a non-`"unsupported"` rule;
 * - Falls back to `deviceOnlyFallback` when no supported software rule exists.
 */
export function pickDefaultTargetSoftwareSlug(
  monitorSlug: string,
  softwareOptions: readonly CatalogProduct[],
  softwareCompatibility: readonly SoftwareCompatibilityRule[],
  deviceOnlyFallback: string,
): string {
  const supportedSlugs = new Set(
    softwareCompatibility
      .filter((rule) => rule.launchMonitorSlug === monitorSlug && rule.supportLevel !== "unsupported")
      .map((rule) => rule.softwareSlug),
  );

  if (supportedSlugs.has("gspro") && softwareOptions.some((sw) => sw.slug === "gspro")) {
    return "gspro";
  }

  for (const option of softwareOptions) {
    if (supportedSlugs.has(option.slug)) {
      return option.slug;
    }
  }

  return deviceOnlyFallback;
}
