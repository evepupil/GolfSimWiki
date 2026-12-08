import type { CatalogProduct, SoftwareBillingMode, SoftwareCompatibilityRule } from "@golfsim/catalog";
import { formatProductDisplayName, formatUsd } from "./param-helpers";
import type { TcoLineItem, ThreeYearTcoInput, ThreeYearTcoResult } from "./types";

interface ResolvedSoftwareCost {
  readonly chosenMode: SoftwareBillingMode;
  readonly year1Usd: number;
  readonly years2To3Usd: number;
  readonly billingNote: string;
  readonly missingPrice: boolean;
}

function toCents(amountUsd: number): number {
  if (!Number.isFinite(amountUsd)) {
    return 0;
  }
  return Math.round(amountUsd * 100);
}

function fromCents(cents: number): number {
  return cents / 100;
}

function roundUsdCents(amountUsd: number): number {
  return fromCents(toCents(amountUsd));
}

function resolveSoftwareCosts(software: CatalogProduct): ResolvedSoftwareCost {
  const mode = software.softwareBillingMode;
  const annualUsd = roundUsdCents(Math.max(0, software.softwareAnnualUsd ?? 0));
  const rawLifetime = software.softwareLifetimeUsd;
  const lifetimeUsd =
    rawLifetime !== undefined && rawLifetime !== null && rawLifetime > 0 ? roundUsdCents(rawLifetime) : null;
  const fallbackMsrp = roundUsdCents(Math.max(0, software.msrpUsd ?? 0));

  if (mode === "free") {
    return {
      chosenMode: "free",
      year1Usd: 0,
      years2To3Usd: 0,
      billingNote: "Free simulation software ($0/yr)",
      missingPrice: false,
    };
  }

  if (mode === "annual") {
    const effectiveAnnual = annualUsd > 0 ? annualUsd : fallbackMsrp;
    if (effectiveAnnual <= 0) {
      return {
        chosenMode: "annual",
        year1Usd: 0,
        years2To3Usd: 0,
        billingNote: "Annual software pricing not disclosed by manufacturer",
        missingPrice: true,
      };
    }
    return {
      chosenMode: "annual",
      year1Usd: effectiveAnnual,
      years2To3Usd: roundUsdCents(effectiveAnnual * 2),
      billingNote: `${formatUsd(effectiveAnnual)}/yr annual software subscription`,
      missingPrice: false,
    };
  }

  if (mode === "one_time") {
    const effectiveLifetime = lifetimeUsd ?? fallbackMsrp;
    if (effectiveLifetime <= 0) {
      return {
        chosenMode: "one_time",
        year1Usd: 0,
        years2To3Usd: 0,
        billingNote: "Lifetime software pricing not disclosed by manufacturer",
        missingPrice: true,
      };
    }
    return {
      chosenMode: "one_time",
      year1Usd: effectiveLifetime,
      years2To3Usd: 0,
      billingNote: "One-time lifetime software buyout ($0 renewal)",
      missingPrice: false,
    };
  }

  if (mode === "hybrid") {
    if (lifetimeUsd !== null && (annualUsd <= 0 || lifetimeUsd <= annualUsd * 3)) {
      return {
        chosenMode: "one_time",
        year1Usd: lifetimeUsd,
        years2To3Usd: 0,
        billingNote: "Lifetime buyout selected (lower 3-year cost than annual plan)",
        missingPrice: false,
      };
    }
    const effectiveAnnual = annualUsd > 0 ? annualUsd : fallbackMsrp;
    if (effectiveAnnual > 0) {
      return {
        chosenMode: "annual",
        year1Usd: effectiveAnnual,
        years2To3Usd: roundUsdCents(effectiveAnnual * 2),
        billingNote:
          lifetimeUsd !== null
            ? `${formatUsd(effectiveAnnual)}/yr annual plan selected (lower 3-year cost than lifetime buyout)`
            : `${formatUsd(effectiveAnnual)}/yr annual software subscription`,
        missingPrice: false,
      };
    }
    return {
      chosenMode: "hybrid",
      year1Usd: 0,
      years2To3Usd: 0,
      billingNote: "Software pricing not disclosed by manufacturer",
      missingPrice: true,
    };
  }

  // Fallback inference when softwareBillingMode was omitted (not explicitly "free")
  if (annualUsd > 0 && lifetimeUsd !== null) {
    if (lifetimeUsd <= annualUsd * 3) {
      return {
        chosenMode: "one_time",
        year1Usd: lifetimeUsd,
        years2To3Usd: 0,
        billingNote: "Lifetime buyout selected (lower 3-year cost)",
        missingPrice: false,
      };
    }
    return {
      chosenMode: "annual",
      year1Usd: annualUsd,
      years2To3Usd: roundUsdCents(annualUsd * 2),
      billingNote: `${formatUsd(annualUsd)}/yr annual subscription`,
      missingPrice: false,
    };
  }

  if (annualUsd > 0) {
    return {
      chosenMode: "annual",
      year1Usd: annualUsd,
      years2To3Usd: roundUsdCents(annualUsd * 2),
      billingNote: `${formatUsd(annualUsd)}/yr annual software subscription`,
      missingPrice: false,
    };
  }

  const inferredBuyout = lifetimeUsd ?? fallbackMsrp;
  if (inferredBuyout > 0) {
    return {
      chosenMode: "one_time",
      year1Usd: inferredBuyout,
      years2To3Usd: 0,
      billingNote: "One-time lifetime software buyout ($0 renewal)",
      missingPrice: false,
    };
  }

  return {
    chosenMode: "annual",
    year1Usd: 0,
    years2To3Usd: 0,
    billingNote: "Software pricing not disclosed by manufacturer",
    missingPrice: true,
  };
}

/**
 * Calculates Year-1 Upfront vs 3-Year True Cost of Ownership (3-Year TCO),
 * combining hardware MSRPs, mandatory vendor connector/membership tiers, one-time unlock packages,
 * and simulation course software annual/lifetime costs.
 */
export function calculateThreeYearTco(input: ThreeYearTcoInput): ThreeYearTcoResult {
  const nonSoftwareHardware = input.hardwareProducts.filter((product) => product.category !== "software");
  const softwareProduct =
    input.softwareProduct ?? input.hardwareProducts.find((product) => product.category === "software") ?? null;
  const launchMonitor = nonSoftwareHardware.find((product) => product.category === "launch-monitor") ?? null;

  const lineItems: TcoLineItem[] = [];
  let hardwareMsrpTotalCents = 0;
  let hasMissingMsrp = false;

  for (const product of nonSoftwareHardware) {
    const isMissing = product.msrpUsd === null;
    if (isMissing) {
      hasMissingMsrp = true;
    }
    const msrpUsd = roundUsdCents(Math.max(0, product.msrpUsd ?? 0));
    hardwareMsrpTotalCents += toCents(msrpUsd);

    const baseItem: TcoLineItem = {
      kind: "hardware_msrp",
      category: product.category,
      productSlug: product.slug,
      label: formatProductDisplayName(product),
      billingNote: isMissing ? "MSRP not disclosed by manufacturer" : "Hardware MSRP (one-time)",
      upfrontUsd: msrpUsd,
      year1SubscriptionUsd: 0,
      years2To3SubscriptionUsd: 0,
      threeYearTotalUsd: msrpUsd,
      ...(isMissing ? { missingMsrp: true } : {}),
    };
    lineItems.push(baseItem);
  }

  let appliedCompatibilityRule: SoftwareCompatibilityRule | null = null;
  if (launchMonitor !== null && softwareProduct !== null && input.softwareCompatibility !== undefined) {
    appliedCompatibilityRule =
      input.softwareCompatibility.find(
        (rule) => rule.launchMonitorSlug === launchMonitor.slug && rule.softwareSlug === softwareProduct.slug,
      ) ?? null;
  }

  let oneTimeUnlockCents = 0;
  if (
    launchMonitor !== null &&
    appliedCompatibilityRule !== null &&
    appliedCompatibilityRule.supportLevel !== "unsupported" &&
    appliedCompatibilityRule.oneTimeUnlockUsd > 0
  ) {
    const oneTimeUnlockUsd = roundUsdCents(Math.max(0, appliedCompatibilityRule.oneTimeUnlockUsd));
    oneTimeUnlockCents = toCents(oneTimeUnlockUsd);
    lineItems.push({
      kind: "vendor_unlock_one_time",
      category: "launch-monitor",
      productSlug: launchMonitor.slug,
      label: `${launchMonitor.brandName} One-Time Unlock`,
      billingNote:
        appliedCompatibilityRule.requiredVendorTierName ??
        `One-time unlock for ${softwareProduct?.modelName ?? "3rd-party software"}`,
      upfrontUsd: oneTimeUnlockUsd,
      year1SubscriptionUsd: 0,
      years2To3SubscriptionUsd: 0,
      threeYearTotalUsd: oneTimeUnlockUsd,
    });
  }

  // Hardware vendor annual subscription(s)
  if (launchMonitor !== null) {
    const supportedRule =
      softwareProduct !== null &&
      appliedCompatibilityRule !== null &&
      appliedCompatibilityRule.supportLevel !== "unsupported"
        ? appliedCompatibilityRule
        : null;

    const baseAnnualUsd = roundUsdCents(Math.max(0, launchMonitor.baseVendorAnnualUsd));
    const ruleAnnualUsd =
      supportedRule !== null ? roundUsdCents(Math.max(0, supportedRule.requiredVendorAnnualUsd)) : 0;
    const lmAnnualUsd = supportedRule !== null ? Math.max(baseAnnualUsd, ruleAnnualUsd) : baseAnnualUsd;

    if (lmAnnualUsd > 0) {
      const lmAnnualCents = toCents(lmAnnualUsd);
      const connectorContext =
        supportedRule !== null && softwareProduct !== null && ruleAnnualUsd >= baseAnnualUsd && ruleAnnualUsd > 0
          ? { tierName: supportedRule.requiredVendorTierName, softwareName: softwareProduct.modelName }
          : null;
      const tierLabel =
        connectorContext !== null && connectorContext.tierName !== null
          ? `${launchMonitor.brandName} ${connectorContext.tierName}`
          : `${launchMonitor.brandName} Annual Membership`;

      const billingNote =
        connectorContext !== null
          ? `Mandatory ${formatUsd(lmAnnualUsd)}/yr vendor tier to connect ${connectorContext.softwareName}`
          : `Base device annual subscription (${formatUsd(lmAnnualUsd)}/yr)`;

      lineItems.push({
        kind: "vendor_subscription",
        category: "launch-monitor",
        productSlug: launchMonitor.slug,
        label: tierLabel,
        billingNote,
        upfrontUsd: 0,
        year1SubscriptionUsd: lmAnnualUsd,
        years2To3SubscriptionUsd: fromCents(lmAnnualCents * 2),
        threeYearTotalUsd: fromCents(lmAnnualCents * 3),
      });
    }
  }

  for (const product of nonSoftwareHardware) {
    if (product !== launchMonitor && product.baseVendorAnnualUsd > 0) {
      const annualUsd = roundUsdCents(Math.max(0, product.baseVendorAnnualUsd));
      const annualCents = toCents(annualUsd);
      lineItems.push({
        kind: "vendor_subscription",
        category: product.category,
        productSlug: product.slug,
        label: `${formatProductDisplayName(product)} Membership`,
        billingNote: `${formatUsd(annualUsd)}/yr vendor subscription`,
        upfrontUsd: 0,
        year1SubscriptionUsd: annualUsd,
        years2To3SubscriptionUsd: fromCents(annualCents * 2),
        threeYearTotalUsd: fromCents(annualCents * 3),
      });
    }
  }

  let chosenSoftwareBillingMode: SoftwareBillingMode | null = null;
  if (softwareProduct !== null) {
    const resolvedSoftware = resolveSoftwareCosts(softwareProduct);
    chosenSoftwareBillingMode = resolvedSoftware.chosenMode;

    if (resolvedSoftware.missingPrice) {
      hasMissingMsrp = true;
    }

    const year1Cents = toCents(resolvedSoftware.year1Usd);
    const years2To3Cents = toCents(resolvedSoftware.years2To3Usd);

    lineItems.push({
      kind: "software_license",
      category: "software",
      productSlug: softwareProduct.slug,
      label: formatProductDisplayName(softwareProduct),
      billingNote: resolvedSoftware.billingNote,
      upfrontUsd: 0,
      year1SubscriptionUsd: fromCents(year1Cents),
      years2To3SubscriptionUsd: fromCents(years2To3Cents),
      threeYearTotalUsd: fromCents(year1Cents + years2To3Cents),
      ...(resolvedSoftware.missingPrice ? { missingMsrp: true } : {}),
    });
  }

  const upfrontHardwareCents = hardwareMsrpTotalCents + oneTimeUnlockCents;
  const year1SubscriptionsCents = lineItems.reduce((sum, item) => sum + toCents(item.year1SubscriptionUsd), 0);
  const year1TotalCents = upfrontHardwareCents + year1SubscriptionsCents;
  const years2To3SubscriptionsCents = lineItems.reduce((sum, item) => sum + toCents(item.years2To3SubscriptionUsd), 0);
  const threeYearSubscriptionsTotalCents = year1SubscriptionsCents + years2To3SubscriptionsCents;
  const threeYearTotalCents = year1TotalCents + years2To3SubscriptionsCents;

  return {
    upfrontHardwareUsd: fromCents(upfrontHardwareCents),
    oneTimeUnlockUsd: fromCents(oneTimeUnlockCents),
    year1SubscriptionsUsd: fromCents(year1SubscriptionsCents),
    year1TotalUsd: fromCents(year1TotalCents),
    years2To3SubscriptionsUsd: fromCents(years2To3SubscriptionsCents),
    threeYearSubscriptionsTotalUsd: fromCents(threeYearSubscriptionsTotalCents),
    threeYearTotalUsd: fromCents(threeYearTotalCents),
    chosenSoftwareBillingMode,
    appliedCompatibilityRule,
    hasMissingMsrp,
    lineItems,
  };
}
