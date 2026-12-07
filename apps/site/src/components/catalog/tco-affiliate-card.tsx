"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  ExternalLinkIcon,
  PlusIcon,
  RulerIcon,
  ScaleIcon,
  XCircleIcon,
} from "lucide-react";
import {
  STANDARD_PARAM_KEYS,
  formatLength,
  formatUsd,
  type BrandRecord,
  type CatalogProduct,
  type RetailerConfig,
  type SoftwareCompatibilityRule,
} from "@golfsim/catalog";
import { calculateThreeYearTco, getNumberParam } from "@golfsim/sim-core";
import { getAllProducts } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import {
  buildCalculatorHrefForProduct,
  buildSimBuilderHrefForProduct,
  extractProductSpatialThresholds,
} from "@/components/catalog/catalog-links";
import { getTargetSoftwareOptions, pickDefaultTargetSoftwareSlug } from "@/components/catalog/reference-software";
import { buildSortedSafeRetailerLinks, isValidHttpsUrl } from "@/components/catalog/safe-outbound-links";
import { SourceCitationPopover } from "@/components/catalog/source-citation-popover";
import {
  analyzeVendorAnnualFee,
  formatProductPriceDisplay,
  formatSoftwareDropdownPriceTag,
} from "@/components/catalog/vendor-fee-summary";
import { useCompareTray } from "@/features/compare/compare-store";
import { useMyRoomFilter } from "@/features/filter-list/room-filter-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface TcoAffiliateCardProps {
  readonly product: CatalogProduct;
  readonly brand: BrandRecord | undefined;
  readonly retailers: readonly RetailerConfig[];
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
}

const DEVICE_ONLY_VALUE = "__device_only__";

export function TcoAffiliateCard({ product, brand, retailers, softwareCompatibility }: TcoAffiliateCardProps) {
  const { unitSystem } = useUnitSystem();
  const { isSelected, isFull, toggleSlug } = useCompareTray();
  const { state: roomFilterState, roomSpec: activeUserRoom } = useMyRoomFilter();

  const allProducts = getAllProducts();
  const softwareOptions = React.useMemo(() => getTargetSoftwareOptions(), []);

  const defaultSoftwareSlug = React.useMemo(() => {
    if (product.category !== "launch-monitor") {
      return DEVICE_ONLY_VALUE;
    }
    return pickDefaultTargetSoftwareSlug(product.slug, softwareOptions, softwareCompatibility, DEVICE_ONLY_VALUE);
  }, [product.category, product.slug, softwareOptions, softwareCompatibility]);

  const [overrideByProductSlug, setOverrideByProductSlug] = React.useState<Readonly<Record<string, string>>>({});

  const selectedSoftwareSlug = overrideByProductSlug[product.slug] ?? defaultSoftwareSlug;

  const handleSoftwareChange = (nextSlug: string) => {
    setOverrideByProductSlug((prev) => ({
      ...prev,
      [product.slug]: nextSlug,
    }));
  };

  const selectedSoftwareProduct = React.useMemo(() => {
    if (product.category !== "launch-monitor" || selectedSoftwareSlug === DEVICE_ONLY_VALUE) {
      return null;
    }
    return softwareOptions.find((item) => item.slug === selectedSoftwareSlug) ?? null;
  }, [product.category, selectedSoftwareSlug, softwareOptions]);

  const tco = React.useMemo(
    () =>
      calculateThreeYearTco({
        hardwareProducts: product.category === "software" ? [] : [product],
        softwareProduct: product.category === "software" ? product : selectedSoftwareProduct,
        softwareCompatibility,
      }),
    [product, selectedSoftwareProduct, softwareCompatibility],
  );

  const isUnsupportedSoftware = tco.appliedCompatibilityRule?.supportLevel === "unsupported";

  const feeAnalysis = React.useMemo(
    () => analyzeVendorAnnualFee(product, softwareCompatibility, allProducts),
    [product, softwareCompatibility, allProducts],
  );

  const outboundRetailerLinks = React.useMemo(
    () => buildSortedSafeRetailerLinks(product.retailerListings, retailers),
    [product.retailerListings, retailers],
  );

  const hasValidBrandWebsite = brand !== undefined && isValidHttpsUrl(brand.websiteUrl);

  const thresholds = React.useMemo(() => extractProductSpatialThresholds(product), [product]);
  const throwMin =
    product.category === "projector" ? getNumberParam(product, STANDARD_PARAM_KEYS.projector.throwRatioMin) : null;
  const throwMax =
    product.category === "projector" ? getNumberParam(product, STANDARD_PARAM_KEYS.projector.throwRatioMax) : null;
  const matThicknessMm =
    product.category === "mat" ? getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm) : null;

  const customRoom = roomFilterState.enabled ? activeUserRoom : undefined;
  const calculatorHref = buildCalculatorHrefForProduct(product, customRoom);
  const builderSoftwareSlug = isUnsupportedSoftware ? null : (selectedSoftwareProduct?.slug ?? null);
  const builderHref = buildSimBuilderHrefForProduct(product, builderSoftwareSlug, customRoom);

  const inCompare = isSelected(product.slug);
  const compareDisabled = !inCompare && isFull;

  const primaryPriceLabel = React.useMemo(() => {
    if (product.category === "software") {
      if (product.softwareBillingMode === "free") {
        return "Free";
      }
      if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
        return `${formatUsd(product.softwareAnnualUsd)}/yr`;
      }
      return formatProductPriceDisplay(product);
    }
    return product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "Not disclosed";
  }, [product]);

  return (
    <aside
      aria-label="Pricing, 3-Year True Cost, and Retailer Links"
      className="flex w-full flex-col gap-4 rounded-xl border border-border bg-card p-5 lg:sticky lg:top-[92px] lg:w-[360px] lg:shrink-0"
    >
      {/* 1. Official MSRP Header */}
      <div className="flex flex-col gap-1.5 border-b border-border pb-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            {product.category === "software" ? "Official License Price" : "Official MSRP"}
          </span>
          {product.msrpSource !== null && (
            <SourceCitationPopover sources={[product.msrpSource]} indexLabel="MSRP" title="Official MSRP Source" />
          )}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-heading text-[28px] leading-[34px] font-bold text-foreground tabular-nums">
            {primaryPriceLabel}
          </span>
          {product.category === "launch-monitor" &&
            (feeAnalysis.isTrulyZeroVendorFee ? (
              <Badge variant="safe">
                <CheckIcon aria-hidden="true" />
                {feeAnalysis.badgeLabel}
              </Badge>
            ) : (
              <Badge variant="warn">
                <AlertTriangleIcon aria-hidden="true" />
                {feeAnalysis.badgeLabel}
              </Badge>
            ))}
          {product.category === "software" &&
            product.softwareLifetimeUsd !== undefined &&
            product.softwareLifetimeUsd !== null &&
            product.softwareAnnualUsd !== undefined &&
            product.softwareAnnualUsd > 0 && (
              <span className="text-xs text-muted-foreground tabular-nums">
                or {formatUsd(product.softwareLifetimeUsd)} lifetime
              </span>
            )}
        </div>
      </div>

      {/* 2. 3-Year True Cost Live Estimator */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-secondary/35 p-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-heading text-sm font-semibold text-foreground">3-Year True Cost</h2>
          <span className="text-xs text-muted-foreground">
            {product.category === "software" ? "3-yr software license total" : "Hardware + 3 yrs subs"}
          </span>
        </div>

        {product.category === "launch-monitor" && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor="target-sim-software-select" className="text-xs font-medium text-muted-foreground">
              Target Sim Software
            </label>
            <Select value={selectedSoftwareSlug} onValueChange={handleSoftwareChange}>
              <SelectTrigger id="target-sim-software-select" size="sm" className="w-full bg-card">
                <SelectValue placeholder="Choose target software" />
              </SelectTrigger>
              <SelectContent>
                {softwareOptions.map((sw) => {
                  const priceTag = formatSoftwareDropdownPriceTag(sw);
                  return (
                    <SelectItem key={sw.slug} value={sw.slug}>
                      {sw.modelName} {priceTag !== "" ? `(${priceTag})` : ""}
                    </SelectItem>
                  );
                })}
                <SelectItem value={DEVICE_ONLY_VALUE}>Device Only (No 3rd-Party Software)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        {isUnsupportedSoftware && selectedSoftwareProduct !== null ? (
          <div className="flex items-start gap-2 rounded-lg border border-status-danger-stroke/50 bg-status-danger-bg p-3 text-xs leading-4 text-status-danger-fg">
            <XCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <div>
              <strong className="font-semibold">Incompatible with {selectedSoftwareProduct.modelName}.</strong>{" "}
              {tco.appliedCompatibilityRule?.note ??
                "This launch monitor does not offer an official connector for the selected software."}
            </div>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-card p-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[11px] font-medium text-muted-foreground uppercase">Year-1 Total</span>
                <span className="text-lg leading-6 font-semibold text-foreground tabular-nums">
                  {tco.hasMissingMsrp && tco.year1TotalUsd === 0 ? "TBD" : formatUsd(tco.year1TotalUsd)}
                </span>
              </div>
              <div className="flex flex-col gap-0.5 border-l border-border pl-2.5">
                <span className="text-[11px] font-semibold text-brand uppercase">3-Year Total</span>
                <span className="font-heading text-[24px] leading-7 font-bold text-foreground tabular-nums">
                  {tco.hasMissingMsrp && tco.threeYearTotalUsd === 0 ? "TBD" : formatUsd(tco.threeYearTotalUsd)}
                </span>
              </div>
            </div>

            <ul className="flex flex-col gap-1.5 text-xs">
              {tco.lineItems.map((item, idx) => (
                <li
                  key={`${item.kind}-${item.productSlug ?? String(idx)}`}
                  className="flex items-start justify-between gap-2 text-muted-foreground"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-foreground">{item.label}</div>
                    <div className="text-[11px] leading-4">{item.billingNote}</div>
                  </div>
                  <span className="shrink-0 font-semibold text-foreground tabular-nums">
                    {item.missingMsrp === true && item.threeYearTotalUsd === 0
                      ? "N/A"
                      : formatUsd(item.threeYearTotalUsd)}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {/* 3. Minimum Room / Spatial Quick Row -> Calculator */}
      <Link
        href={calculatorHref}
        className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-2.5 text-xs transition-colors hover:border-foreground hover:bg-secondary/40"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
            <RulerIcon className="size-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <div className="font-semibold text-foreground">{thresholds.label}</div>
            <div className="truncate text-muted-foreground tabular-nums">
              {thresholds.minWidthMm !== null || thresholds.minDepthMm !== null || thresholds.minCeilingMm !== null ? (
                <>
                  {thresholds.minWidthMm !== null ? `${formatLength(thresholds.minWidthMm, unitSystem)} W` : "Any W"}
                  {" × "}
                  {thresholds.minDepthMm !== null ? `${formatLength(thresholds.minDepthMm, unitSystem)} D` : "Any D"}
                  {thresholds.minCeilingMm !== null ? ` × ${formatLength(thresholds.minCeilingMm, unitSystem)} H` : ""}
                </>
              ) : throwMin !== null ? (
                <>
                  Throw ratio {throwMin.toFixed(2)}
                  {throwMax !== null && throwMax !== throwMin ? `–${throwMax.toFixed(2)}:1` : ":1"}
                </>
              ) : matThicknessMm !== null ? (
                <>Ceiling deduction: {formatLength(matThicknessMm, unitSystem)}</>
              ) : (
                <>Test swing &amp; projector fit in your room</>
              )}
            </div>
          </div>
        </div>
        <ArrowRightIcon
          className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground"
          aria-hidden="true"
        />
      </Link>

      {/* 4. Compliant Multi-Channel Retailer Links */}
      <div className="flex flex-col gap-2">
        {outboundRetailerLinks.length > 0 ? (
          outboundRetailerLinks.map((link, index) => (
            <Button
              key={`${link.retailerId}-${String(index)}`}
              asChild
              variant={index === 0 ? "brand" : "outline"}
              size="lg"
              className="w-full justify-between"
            >
              <a href={link.url} target="_blank" rel={link.rel}>
                <span className="truncate">{link.label}</span>
                <ExternalLinkIcon className="size-4 shrink-0" aria-hidden="true" />
              </a>
            </Button>
          ))
        ) : hasValidBrandWebsite && brand !== undefined ? (
          <Button asChild variant="brand" size="lg" className="w-full justify-between">
            <a href={brand.websiteUrl.trim()} target="_blank" rel="noopener noreferrer">
              <span className="truncate">Check Latest Price at {brand.name}</span>
              <ExternalLinkIcon className="size-4 shrink-0" aria-hidden="true" />
            </a>
          </Button>
        ) : null}
      </div>

      {/* 5. Sim Builder & Compare Actions */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <Button asChild variant="outline" size="default" className="w-full">
          <Link href={builderHref}>
            <PlusIcon aria-hidden="true" />
            <span>Open in Sim Builder</span>
          </Link>
        </Button>

        <Button
          type="button"
          variant={inCompare ? "default" : "outline"}
          size="default"
          disabled={compareDisabled}
          onClick={() => toggleSlug(product.slug)}
          className="w-full"
          title={compareDisabled ? "Compare tray full (max 4 models)" : undefined}
        >
          {inCompare ? <CheckIcon aria-hidden="true" /> : <ScaleIcon aria-hidden="true" />}
          <span>{inCompare ? "In Compare" : "+ Compare"}</span>
        </Button>
      </div>
    </aside>
  );
}
