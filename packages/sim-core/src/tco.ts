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

function resolveSoftwareCosts(software: CatalogProduct): ResolvedSoftwareCost {
  const mode = software.softwareBillingMode;
  const annualUsd = Math.max(0, software.softwareAnnualUsd ?? 0);
  const rawLifetime = software.softwareLifetimeUsd;
  const lifetimeUsd = rawLifetime !== undefined && rawLifetime !== null && rawLifetime > 0 ? rawLifetime : null;
  const fallbackMsrp = Math.max(0, software.msrpUsd ?? 0);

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
      years2To3Usd: effectiveAnnual * 2,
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
        years2To3Usd: effectiveAnnual * 2,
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
      years2To3Usd: annualUsd * 2,
      billingNote: `${formatUsd(annualUsd)}/yr annual subscription`,
      missingPrice: false,
    };
  }

  if (annualUsd > 0) {
    return {
      chosenMode: "annual",
      year1Usd: annualUsd,
      years2To3Usd: annualUsd * 2,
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
  let hardwareMsrpTotalUsd = 0;
  let hasMissingMsrp = false;

  for (const product of nonSoftwareHardware) {
    const isMissing = product.msrpUsd === null;
    if (isMissing) {
      hasMissingMsrp = true;
    }
    const msrpUsd = Math.max(0, product.msrpUsd ?? 0);
    hardwareMsrpTotalUsd += msrpUsd;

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

  let oneTimeUnlockUsd = 0;
  if (
    launchMonitor !== null &&
    appliedCompatibilityRule !== null &&
    appliedCompatibilityRule.supportLevel !== "unsupported" &&
    appliedCompatibilityRule.oneTimeUnlockUsd > 0
  ) {
    oneTimeUnlockUsd = Math.max(0, appliedCompatibilityRule.oneTimeUnlockUsd);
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

    const baseAnnualUsd = Math.max(0, launchMonitor.baseVendorAnnualUsd);
    const ruleAnnualUsd = supportedRule !== null ? Math.max(0, supportedRule.requiredVendorAnnualUsd) : 0;
    const lmAnnualUsd = supportedRule !== null ? Math.max(baseAnnualUsd, ruleAnnualUsd) : baseAnnualUsd;

    if (lmAnnualUsd > 0) {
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
        years2To3SubscriptionUsd: lmAnnualUsd * 2,
        threeYearTotalUsd: lmAnnualUsd * 3,
      });
    }
  }

  for (const product of nonSoftwareHardware) {
    if (product !== launchMonitor && product.baseVendorAnnualUsd > 0) {
      const annualUsd = Math.max(0, product.baseVendorAnnualUsd);
      lineItems.push({
        kind: "vendor_subscription",
        category: product.category,
        productSlug: product.slug,
        label: `${formatProductDisplayName(product)} Membership`,
        billingNote: `${formatUsd(annualUsd)}/yr vendor subscription`,
        upfrontUsd: 0,
        year1SubscriptionUsd: annualUsd,
        years2To3SubscriptionUsd: annualUsd * 2,
        threeYearTotalUsd: annualUsd * 3,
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

    lineItems.push({
      kind: "software_license",
      category: "software",
      productSlug: softwareProduct.slug,
      label: formatProductDisplayName(softwareProduct),
      billingNote: resolvedSoftware.billingNote,
      upfrontUsd: 0,
      year1SubscriptionUsd: resolvedSoftware.year1Usd,
      years2To3SubscriptionUsd: resolvedSoftware.years2To3Usd,
      threeYearTotalUsd: resolvedSoftware.year1Usd + resolvedSoftware.years2To3Usd,
      ...(resolvedSoftware.missingPrice ? { missingMsrp: true } : {}),
    });
  }

  const upfrontHardwareUsd = hardwareMsrpTotalUsd + oneTimeUnlockUsd;
  const year1SubscriptionsUsd = lineItems.reduce((sum, item) => sum + item.year1SubscriptionUsd, 0);
  const year1TotalUsd = upfrontHardwareUsd + year1SubscriptionsUsd;
  const years2To3SubscriptionsUsd = lineItems.reduce((sum, item) => sum + item.years2To3SubscriptionUsd, 0);
  const threeYearSubscriptionsTotalUsd = year1SubscriptionsUsd + years2To3SubscriptionsUsd;
  const threeYearTotalUsd = year1TotalUsd + years2To3SubscriptionsUsd;

  return {
    upfrontHardwareUsd,
    oneTimeUnlockUsd,
    year1SubscriptionsUsd,
    year1TotalUsd,
    years2To3SubscriptionsUsd,
    threeYearSubscriptionsTotalUsd,
    threeYearTotalUsd,
    chosenSoftwareBillingMode,
    appliedCompatibilityRule,
    hasMissingMsrp,
    lineItems,
  };
}
