import { formatUsd, type CatalogProduct, type SoftwareCompatibilityRule } from "@golfsim/catalog";

const MAINSTREAM_THIRD_PARTY_SOFTWARE_SLUGS: ReadonlySet<string> = new Set(["gspro", "e6-connect", "awesome-golf"]);

const FIRST_PARTY_VENDOR_SOFTWARE_SLUGS: ReadonlySet<string> = new Set([
  "foresight-fsx-play",
  "trackman-virtual-golf",
  "uneekor-refine-plus",
]);

export type VendorFeeTierKind = "truly_zero" | "paid_third_party_unlock" | "mandatory_base";

export interface VendorAnnualFeeAnalysis {
  readonly kind: VendorFeeTierKind;
  /** True only when base annual fee is $0 AND connecting supported 3rd-party software requires $0/yr vendor fee. */
  readonly isTrulyZeroVendorFee: boolean;
  readonly baseAnnualUsd: number;
  readonly minThirdPartyAnnualUsd: number | null;
  readonly minThirdPartyOneTimeUsd: number;
  /** Effective annual vendor cost relevant to 3rd-party simulator play (for sorting / comparison). */
  readonly effectiveAnnualUsd: number;
  readonly badgeLabel: string;
  readonly shortSubtext: string;
}

function isThirdPartySoftwareRule(
  monitor: CatalogProduct,
  rule: SoftwareCompatibilityRule,
  softwareBySlug: ReadonlyMap<string, CatalogProduct>,
): boolean {
  if (MAINSTREAM_THIRD_PARTY_SOFTWARE_SLUGS.has(rule.softwareSlug)) {
    return true;
  }
  if (FIRST_PARTY_VENDOR_SOFTWARE_SLUGS.has(rule.softwareSlug)) {
    return false;
  }
  const sw = softwareBySlug.get(rule.softwareSlug);
  if (sw !== undefined) {
    return sw.brandSlug !== monitor.brandSlug;
  }
  return true;
}

/**
 * Evaluates a product's true annual hardware vendor subscription obligation by combining
 * `product.baseVendorAnnualUsd` with the minimum `requiredVendorAnnualUsd` needed to connect
 * supported third-party golf simulation software (e.g., GSPro, E6 Connect, Awesome Golf).
 */
export function analyzeVendorAnnualFee(
  product: CatalogProduct,
  softwareCompatibility: readonly SoftwareCompatibilityRule[],
  allProducts?: readonly CatalogProduct[] | undefined,
): VendorAnnualFeeAnalysis {
  const baseAnnualUsd = Math.max(0, product.baseVendorAnnualUsd);

  if (baseAnnualUsd > 0) {
    return {
      kind: "mandatory_base",
      isTrulyZeroVendorFee: false,
      baseAnnualUsd,
      minThirdPartyAnnualUsd: null,
      minThirdPartyOneTimeUsd: 0,
      effectiveAnnualUsd: baseAnnualUsd,
      badgeLabel: `+${formatUsd(baseAnnualUsd)}/yr mandatory fee`,
      shortSubtext: `+${formatUsd(baseAnnualUsd)}/yr base sub`,
    };
  }

  if (product.category !== "launch-monitor") {
    return {
      kind: "truly_zero",
      isTrulyZeroVendorFee: true,
      baseAnnualUsd: 0,
      minThirdPartyAnnualUsd: null,
      minThirdPartyOneTimeUsd: 0,
      effectiveAnnualUsd: 0,
      badgeLabel: "$0/yr vendor fee",
      shortSubtext: "$0/yr vendor fee",
    };
  }

  const softwareBySlug = new Map<string, CatalogProduct>();
  if (allProducts !== undefined) {
    for (const item of allProducts) {
      if (item.category === "software") {
        softwareBySlug.set(item.slug, item);
      }
    }
  }

  const supportedThirdPartyRules = softwareCompatibility.filter(
    (rule) =>
      rule.launchMonitorSlug === product.slug &&
      rule.supportLevel !== "unsupported" &&
      isThirdPartySoftwareRule(product, rule, softwareBySlug),
  );

  if (supportedThirdPartyRules.length === 0) {
    return {
      kind: "truly_zero",
      isTrulyZeroVendorFee: true,
      baseAnnualUsd: 0,
      minThirdPartyAnnualUsd: null,
      minThirdPartyOneTimeUsd: 0,
      effectiveAnnualUsd: 0,
      badgeLabel: "$0/yr vendor fee",
      shortSubtext: "$0/yr vendor fee",
    };
  }

  let bestAnnual = Number.POSITIVE_INFINITY;
  let bestOneTimeForBestAnnual = Number.POSITIVE_INFINITY;

  for (const rule of supportedThirdPartyRules) {
    const annual = Math.max(0, rule.requiredVendorAnnualUsd);
    const oneTime = Math.max(0, rule.oneTimeUnlockUsd);
    if (annual < bestAnnual || (annual === bestAnnual && oneTime < bestOneTimeForBestAnnual)) {
      bestAnnual = annual;
      bestOneTimeForBestAnnual = oneTime;
    }
  }

  const minThirdPartyAnnualUsd = Number.isFinite(bestAnnual) ? bestAnnual : 0;
  const minThirdPartyOneTimeUsd = Number.isFinite(bestOneTimeForBestAnnual) ? bestOneTimeForBestAnnual : 0;

  if (minThirdPartyAnnualUsd > 0) {
    return {
      kind: "paid_third_party_unlock",
      isTrulyZeroVendorFee: false,
      baseAnnualUsd: 0,
      minThirdPartyAnnualUsd,
      minThirdPartyOneTimeUsd,
      effectiveAnnualUsd: minThirdPartyAnnualUsd,
      badgeLabel: `+${formatUsd(minThirdPartyAnnualUsd)}/yr 3rd-party unlock`,
      shortSubtext: `Free basic · +${formatUsd(minThirdPartyAnnualUsd)}/yr 3rd-party`,
    };
  }

  if (minThirdPartyOneTimeUsd > 0) {
    return {
      kind: "paid_third_party_unlock",
      isTrulyZeroVendorFee: false,
      baseAnnualUsd: 0,
      minThirdPartyAnnualUsd: 0,
      minThirdPartyOneTimeUsd,
      effectiveAnnualUsd: 0,
      badgeLabel: `+${formatUsd(minThirdPartyOneTimeUsd)} 3rd-party unlock`,
      shortSubtext: `Free basic · +${formatUsd(minThirdPartyOneTimeUsd)} unlock`,
    };
  }

  return {
    kind: "truly_zero",
    isTrulyZeroVendorFee: true,
    baseAnnualUsd: 0,
    minThirdPartyAnnualUsd: 0,
    minThirdPartyOneTimeUsd: 0,
    effectiveAnnualUsd: 0,
    badgeLabel: "$0/yr vendor fee",
    shortSubtext: "$0/yr vendor fee",
  };
}

/**
 * Formats a product's primary price label, respecting `softwareBillingMode` for software products
 * (`$250/yr`, `$2,000 one-time`, `$159.99/yr or $349.99 one-time`, `Free`).
 */
export function formatProductPriceDisplay(
  product: CatalogProduct,
  options?: { readonly compact?: boolean | undefined } | undefined,
): string {
  const compact = options?.compact === true;

  if (product.category === "software") {
    const mode = product.softwareBillingMode;
    const annual = product.softwareAnnualUsd;
    const lifetime = product.softwareLifetimeUsd;

    if (mode === "free") {
      return "Free";
    }

    if (mode === "hybrid") {
      if (annual !== undefined && annual > 0 && lifetime !== undefined && lifetime !== null && lifetime > 0) {
        return compact
          ? `${formatUsd(annual)}/yr · ${formatUsd(lifetime)}`
          : `${formatUsd(annual)}/yr or ${formatUsd(lifetime)} one-time`;
      }
    }

    if (mode === "annual") {
      const effectiveAnnual = annual !== undefined && annual > 0 ? annual : product.msrpUsd;
      return effectiveAnnual !== null && effectiveAnnual > 0 ? `${formatUsd(effectiveAnnual)}/yr` : "Subscription";
    }

    if (mode === "one_time") {
      const effectiveBuyout = lifetime !== undefined && lifetime !== null && lifetime > 0 ? lifetime : product.msrpUsd;
      return effectiveBuyout !== null && effectiveBuyout > 0 ? `${formatUsd(effectiveBuyout)} one-time` : "One-time";
    }

    // Fallback inference for software without explicit billing mode
    if (annual !== undefined && annual > 0 && lifetime !== undefined && lifetime !== null && lifetime > 0) {
      return compact
        ? `${formatUsd(annual)}/yr · ${formatUsd(lifetime)}`
        : `${formatUsd(annual)}/yr or ${formatUsd(lifetime)} one-time`;
    }
    if (annual !== undefined && annual > 0) {
      return `${formatUsd(annual)}/yr`;
    }
    if (lifetime !== undefined && lifetime !== null && lifetime > 0) {
      return `${formatUsd(lifetime)} one-time`;
    }
    if (product.msrpUsd !== null) {
      return product.msrpUsd === 0 ? "Free" : formatUsd(product.msrpUsd);
    }
    return "Pricing N/A";
  }

  return product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "MSRP N/A";
}

/**
 * Formats the parenthetical price tag inside software dropdown selectors,
 * explicitly showing both annual and lifetime buyout options for `hybrid` software.
 */
export function formatSoftwareDropdownPriceTag(sw: CatalogProduct): string {
  const mode = sw.softwareBillingMode;
  const annual = sw.softwareAnnualUsd;
  const lifetime = sw.softwareLifetimeUsd;

  if (mode === "free") {
    return "Free";
  }
  if (
    (mode === "hybrid" || mode === undefined) &&
    annual !== undefined &&
    annual > 0 &&
    lifetime !== undefined &&
    lifetime !== null &&
    lifetime > 0
  ) {
    return `${formatUsd(annual)}/yr or ${formatUsd(lifetime)} lifetime`;
  }
  if (mode === "annual" || (annual !== undefined && annual > 0)) {
    const val = annual !== undefined && annual > 0 ? annual : (sw.msrpUsd ?? 0);
    return val > 0 ? `${formatUsd(val)}/yr` : "";
  }
  if (mode === "one_time" || (lifetime !== undefined && lifetime !== null && lifetime > 0)) {
    const val = lifetime !== undefined && lifetime !== null && lifetime > 0 ? lifetime : (sw.msrpUsd ?? 0);
    return val > 0 ? `${formatUsd(val)} lifetime` : "";
  }
  return sw.msrpUsd !== null && sw.msrpUsd > 0 ? formatUsd(sw.msrpUsd) : "";
}
