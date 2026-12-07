"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangleIcon, CheckIcon, ExternalLinkIcon, InfoIcon, XCircleIcon, XIcon } from "lucide-react";
import {
  formatLength,
  formatMissingReason,
  formatParameterValue,
  formatUsd,
  type CatalogProduct,
  type CategoryDefinition,
  type ParameterDefinition,
} from "@golfsim/catalog";
import { calculateThreeYearTco } from "@golfsim/sim-core";
import {
  getAllBrands,
  getAllCategories,
  getAllProducts,
  getRetailers,
  getSoftwareCompatibility,
} from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { ProductThumbnail } from "@/components/catalog/category-wireframe-svg";
import {
  extractProductSpatialThresholds,
  formatFullModelName,
  getProductHref,
} from "@/components/catalog/catalog-links";
import { getGsproSoftwareOption } from "@/components/catalog/reference-software";
import { buildSortedSafeRetailerLinks, isValidHttpsUrl } from "@/components/catalog/safe-outbound-links";
import { analyzeVendorAnnualFee, formatProductPriceDisplay } from "@/components/catalog/vendor-fee-summary";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface CompareMatrixProps {
  readonly products: readonly CatalogProduct[];
  readonly category: CategoryDefinition;
  readonly onRemoveProduct?: ((slug: string) => void) | undefined;
}

function areFormattedCellsDifferent(values: readonly string[]): boolean {
  if (values.length <= 1) return false;
  const first = values[0];
  return values.some((v) => v !== first);
}

function computeWinningSlugs(products: readonly CatalogProduct[], paramDef: ParameterDefinition): ReadonlySet<string> {
  if (paramDef.type !== "number" || paramDef.preferredDirection === undefined) {
    return new Set();
  }
  const entries: { readonly slug: string; readonly value: number }[] = [];
  for (const product of products) {
    const rec = product.parameters[paramDef.key];
    if (rec?.status === "present" && typeof rec.value === "number" && Number.isFinite(rec.value)) {
      entries.push({ slug: product.slug, value: rec.value });
    }
  }
  if (entries.length < 2) {
    return new Set();
  }
  const allEqual = entries.every((e) => e.value === entries[0]?.value);
  if (allEqual) {
    return new Set();
  }
  const bestVal =
    paramDef.preferredDirection === "higher"
      ? Math.max(...entries.map((e) => e.value))
      : Math.min(...entries.map((e) => e.value));

  return new Set(entries.filter((e) => e.value === bestVal).map((e) => e.slug));
}

export function CompareMatrix({ products, category, onRemoveProduct }: CompareMatrixProps) {
  const { unitSystem } = useUnitSystem();
  const [differencesOnly, setDifferencesOnly] = React.useState(false);

  const headerScrollRef = React.useRef<HTMLDivElement>(null);
  const bodyScrollRef = React.useRef<HTMLDivElement>(null);
  const syncingRef = React.useRef<"header" | "body" | null>(null);

  // Enforce strict same-category isolation inside the matrix
  const safeProducts = React.useMemo(() => products.filter((p) => p.category === category.id), [products, category.id]);

  const allCategories = getAllCategories();
  const allProducts = getAllProducts();
  const retailers = getRetailers();
  const brands = getAllBrands();
  const softwareCompatibility = getSoftwareCompatibility();
  const gsproOption = React.useMemo(() => getGsproSoftwareOption(), []);

  const handleHeaderScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (syncingRef.current === "body") {
      syncingRef.current = null;
      return;
    }
    if (bodyScrollRef.current !== null) {
      syncingRef.current = "header";
      bodyScrollRef.current.scrollLeft = event.currentTarget.scrollLeft;
    }
  };

  const handleBodyScroll = (event: React.UIEvent<HTMLDivElement>) => {
    if (syncingRef.current === "header") {
      syncingRef.current = null;
      return;
    }
    if (headerScrollRef.current !== null) {
      syncingRef.current = "body";
      headerScrollRef.current.scrollLeft = event.currentTarget.scrollLeft;
    }
  };

  const tcoBySlug = React.useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateThreeYearTco>>();
    for (const p of safeProducts) {
      const tco = calculateThreeYearTco({
        hardwareProducts: p.category === "software" ? [] : [p],
        softwareProduct: p.category === "launch-monitor" ? gsproOption : p.category === "software" ? p : null,
        softwareCompatibility,
      });
      map.set(p.slug, tco);
    }
    return map;
  }, [safeProducts, gsproOption, softwareCompatibility]);

  const lowestThreeYearUsd = React.useMemo(() => {
    const validTotals: number[] = [];
    for (const p of safeProducts) {
      const tco = tcoBySlug.get(p.slug);
      if (tco !== undefined && !tco.hasMissingMsrp && tco.appliedCompatibilityRule?.supportLevel !== "unsupported") {
        validTotals.push(tco.threeYearTotalUsd);
      }
    }
    return validTotals.length >= 2 ? Math.min(...validTotals) : null;
  }, [safeProducts, tcoBySlug]);

  const highestThreeYearUsd = React.useMemo(() => {
    const validTotals: number[] = [];
    for (const p of safeProducts) {
      const tco = tcoBySlug.get(p.slug);
      if (tco !== undefined && !tco.hasMissingMsrp && tco.appliedCompatibilityRule?.supportLevel !== "unsupported") {
        validTotals.push(tco.threeYearTotalUsd);
      }
    }
    return validTotals.length >= 2 ? Math.max(...validTotals) : null;
  }, [safeProducts, tcoBySlug]);

  const lowestDepthMm = React.useMemo(() => {
    const depths = safeProducts
      .map((p) => extractProductSpatialThresholds(p).minDepthMm)
      .filter((d): d is number => d !== null);
    return depths.length >= 2 && new Set(depths).size > 1 ? Math.min(...depths) : null;
  }, [safeProducts]);

  const brandBySlug = React.useMemo(() => new Map(brands.map((b) => [b.slug, b])), [brands]);

  if (safeProducts.length === 0) {
    return null;
  }

  const isLaunchMonitorCategory = category.id === "launch-monitor";
  const hasAnyBaseHardwareSub = safeProducts.some((p) => p.baseVendorAnnualUsd > 0);
  const shouldShowVendorFeeRow = isLaunchMonitorCategory || hasAnyBaseHardwareSub;

  const tcoDeltaUsd =
    lowestThreeYearUsd !== null && highestThreeYearUsd !== null ? highestThreeYearUsd - lowestThreeYearUsd : null;

  const minTableWidthPx = 200 + safeProducts.length * 220;

  const renderColGroup = () => (
    <colgroup>
      <col className="w-[176px] sm:w-[224px]" />
      {safeProducts.map((p) => (
        <col key={p.slug} />
      ))}
    </colgroup>
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Top Executive Summary Box: Minimum Room Requirements & 3-Year GSPro True Cost Difference */}
      <section aria-labelledby="compare-key-differences" className="rounded-xl border border-border bg-card p-5">
        <div className="mb-4 flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="compare-key-differences" className="font-heading text-base font-semibold text-foreground">
              {category.id === "software"
                ? "Platform & 3-Year License Cost Summary"
                : `Room Footprint & ${isLaunchMonitorCategory ? "3-Year GSPro True Cost" : "3-Year True Cost"} Summary`}
            </h2>
            {tcoDeltaUsd !== null && tcoDeltaUsd > 0 && (
              <Badge variant="safe" className="tabular-nums">
                {formatUsd(tcoDeltaUsd)} 3-yr difference
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="differences-only-switch" className="text-xs font-medium text-muted-foreground">
              Show differences only
            </label>
            <Switch
              id="differences-only-switch"
              size="sm"
              checked={differencesOnly}
              onCheckedChange={(checked) => setDifferencesOnly(Boolean(checked))}
            />
          </div>
        </div>

        <div
          className={cn(
            "grid grid-cols-1 gap-3",
            safeProducts.length === 2 && "sm:grid-cols-2",
            safeProducts.length === 3 && "sm:grid-cols-3",
            safeProducts.length >= 4 && "sm:grid-cols-2 lg:grid-cols-4",
          )}
        >
          {safeProducts.map((product) => {
            const thresholds = extractProductSpatialThresholds(product);
            const tco = tcoBySlug.get(product.slug);
            const isIncompatible = tco?.appliedCompatibilityRule?.supportLevel === "unsupported";
            const isCheapest3Yr =
              lowestThreeYearUsd !== null &&
              tco !== undefined &&
              !isIncompatible &&
              !tco.hasMissingMsrp &&
              tco.threeYearTotalUsd === lowestThreeYearUsd &&
              lowestThreeYearUsd !== highestThreeYearUsd;
            const isCompactWinner =
              lowestDepthMm !== null && thresholds.minDepthMm !== null && thresholds.minDepthMm === lowestDepthMm;

            return (
              <div
                key={product.slug}
                className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-secondary/30 p-3.5"
              >
                <div className="flex flex-col gap-1">
                  <span className="line-clamp-1 text-sm font-semibold text-foreground">
                    {formatFullModelName(product)}
                  </span>
                  {category.id !== "software" ? (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                      <span>
                        Min Room:{" "}
                        {thresholds.minWidthMm !== null ||
                        thresholds.minDepthMm !== null ||
                        thresholds.minCeilingMm !== null ? (
                          <strong className="font-medium text-foreground">
                            {thresholds.minWidthMm !== null
                              ? `${formatLength(thresholds.minWidthMm, unitSystem)} W`
                              : "—"}{" "}
                            ×{" "}
                            {thresholds.minDepthMm !== null
                              ? `${formatLength(thresholds.minDepthMm, unitSystem)} D`
                              : "—"}{" "}
                            ×{" "}
                            {thresholds.minCeilingMm !== null
                              ? `${formatLength(thresholds.minCeilingMm, unitSystem)} H`
                              : "—"}
                          </strong>
                        ) : (
                          "Standard bay"
                        )}
                      </span>
                      {isCompactWinner && (
                        <Badge variant="safe" className="px-1.5 py-0 text-[11px]">
                          Shortest depth
                        </Badge>
                      )}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      License:{" "}
                      <strong className="font-medium text-foreground">{formatProductPriceDisplay(product)}</strong>
                    </span>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2 border-t border-border/80 pt-2.5">
                  <div className="flex flex-col">
                    <span className="text-[11px] font-medium text-muted-foreground uppercase">
                      {product.category === "launch-monitor"
                        ? "3-Yr w/ GSPro"
                        : product.category === "software"
                          ? "3-Yr License Total"
                          : "3-Yr True Cost"}
                    </span>
                    {isIncompatible ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-danger-fg">
                        <XCircleIcon className="size-3.5" />
                        GSPro Unsupported
                      </span>
                    ) : (
                      <span className="text-lg font-bold text-foreground tabular-nums">
                        {tco !== undefined && !(tco.hasMissingMsrp && tco.threeYearTotalUsd === 0)
                          ? formatUsd(tco.threeYearTotalUsd)
                          : "TBD"}
                      </span>
                    )}
                  </div>
                  {isCheapest3Yr && tco !== undefined && highestThreeYearUsd !== null && (
                    <Badge variant="safe" className="tabular-nums">
                      <CheckIcon aria-hidden="true" />
                      Saves {formatUsd(highestThreeYearUsd - tco.threeYearTotalUsd)}
                    </Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Side-by-Side Matrix with Viewport-Sticky Column Header & Synced Horizontal Scroll */}
      <div className="flex flex-col">
        {/* 1. Viewport-Sticky Model Column Headers */}
        <div className="sticky top-[72px] z-30 rounded-t-xl border border-border bg-card/95 shadow-xs backdrop-blur-md">
          <div
            ref={headerScrollRef}
            onScroll={handleHeaderScroll}
            className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <table
              className="w-full table-fixed border-collapse text-left text-sm"
              style={{ minWidth: `${String(minTableWidthPx)}px` }}
            >
              {renderColGroup()}
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 border-r border-border bg-card/95 p-3.5 align-bottom backdrop-blur-md sm:p-4">
                    <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Specification
                    </span>
                  </th>

                  {safeProducts.map((product) => {
                    const href = getProductHref(product, allCategories);
                    const fullName = formatFullModelName(product);
                    const validOutboundLinks = buildSortedSafeRetailerLinks(product.retailerListings, retailers);
                    const outbound = validOutboundLinks[0] ?? null;
                    const brandRecord = brandBySlug.get(product.brandSlug);
                    const hasSafeBrandUrl = brandRecord !== undefined && isValidHttpsUrl(brandRecord.websiteUrl);
                    const priceText = formatProductPriceDisplay(product, { compact: true });

                    return (
                      <th key={product.slug} className="border-r border-border p-3 align-top last:border-r-0 sm:p-4">
                        <div className="flex flex-col gap-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <Link href={href} className="flex min-w-0 items-center gap-2.5">
                              <ProductThumbnail
                                product={product}
                                className="size-11 shrink-0 rounded-md border border-border sm:size-13"
                                imgClassName="p-1"
                                wireframeClassName="p-1.5"
                              />
                              <span className="line-clamp-2 text-[14px] leading-5 font-semibold text-foreground hover:underline sm:text-[15px]">
                                {fullName}
                              </span>
                            </Link>

                            {onRemoveProduct !== undefined && (
                              <button
                                type="button"
                                onClick={() => onRemoveProduct(product.slug)}
                                aria-label={`Remove ${fullName} from comparison`}
                                className="flex size-6 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
                              >
                                <XIcon className="size-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-sm font-bold text-foreground tabular-nums sm:text-base">
                              {priceText}
                            </span>
                            <AvailabilityBadge availability={product.availability} />
                          </div>

                          {outbound !== null ? (
                            <Button asChild variant="brand" size="xs" className="h-7 w-full justify-between px-2.5">
                              <a href={outbound.url} target="_blank" rel={outbound.rel}>
                                <span className="truncate">Check at {outbound.retailerName}</span>
                                <ExternalLinkIcon className="size-3 shrink-0" />
                              </a>
                            </Button>
                          ) : hasSafeBrandUrl && brandRecord !== undefined ? (
                            <Button asChild variant="outline" size="xs" className="h-7 w-full justify-between px-2.5">
                              <a href={brandRecord.websiteUrl.trim()} target="_blank" rel="noopener noreferrer">
                                <span className="truncate">Official Site</span>
                                <ExternalLinkIcon className="size-3 shrink-0" />
                              </a>
                            </Button>
                          ) : null}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
            </table>
          </div>
        </div>

        {/* 2. Horizontally-Synced Specification Rows Body */}
        <div
          ref={bodyScrollRef}
          onScroll={handleBodyScroll}
          className="overflow-x-auto rounded-b-xl border-x border-b border-border bg-card"
        >
          <table
            className="w-full table-fixed border-collapse text-left text-sm"
            style={{ minWidth: `${String(minTableWidthPx)}px` }}
          >
            {renderColGroup()}

            <tbody className="divide-y divide-border">
              {/* Vendor Annual & 3rd-Party Unlock Fee Row (shown only for Launch Monitors or paid hardware subs) */}
              {shouldShowVendorFeeRow &&
                (() => {
                  const feeAnalyses = safeProducts.map((p) =>
                    analyzeVendorAnnualFee(p, softwareCompatibility, allProducts),
                  );
                  const feeLabels = feeAnalyses.map((fa) => fa.badgeLabel);
                  const showFeeRow = !differencesOnly || areFormattedCellsDifferent(feeLabels);
                  if (!showFeeRow) return null;

                  const hasFeeDiff = areFormattedCellsDifferent(feeLabels);

                  return (
                    <tr className="hover:bg-secondary/25">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-r border-border bg-card px-3.5 py-3 font-medium text-muted-foreground sm:px-4"
                      >
                        Vendor &amp; 3rd-Party Unlock Fee
                      </th>
                      {safeProducts.map((p, idx) => {
                        const analysis = feeAnalyses[idx]!;
                        return (
                          <td
                            key={p.slug}
                            className="border-r border-border px-3.5 py-3 font-medium text-foreground tabular-nums last:border-r-0 sm:px-4"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              {analysis.isTrulyZeroVendorFee ? (
                                <Badge variant="safe">
                                  <CheckIcon aria-hidden="true" />
                                  {analysis.badgeLabel}
                                </Badge>
                              ) : (
                                <Badge variant="warn">
                                  <AlertTriangleIcon aria-hidden="true" />
                                  {analysis.badgeLabel}
                                </Badge>
                              )}
                              {hasFeeDiff && analysis.isTrulyZeroVendorFee && (
                                <span className="text-xs font-medium text-status-safe-fg">No lock-in</span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })()}

              {/* Grouped Category Parameter Rows */}
              {category.groups.map((group) => {
                const groupParams = category.parameters.filter((param) => param.group === group.key);
                const renderedRows = groupParams
                  .map((paramDef) => {
                    const formattedCells = safeProducts.map((product) => {
                      const rec = product.parameters[paramDef.key];
                      if (rec === undefined) {
                        return formatMissingReason("not_disclosed");
                      }
                      return formatParameterValue(paramDef, rec, unitSystem);
                    });

                    const differs = areFormattedCellsDifferent(formattedCells);
                    if (differencesOnly && !differs) {
                      return null;
                    }
                    const winners = computeWinningSlugs(safeProducts, paramDef);
                    return { paramDef, formattedCells, winners, differs };
                  })
                  .filter((row): row is NonNullable<typeof row> => row !== null);

                if (renderedRows.length === 0) {
                  return null;
                }

                return (
                  <React.Fragment key={group.key}>
                    <tr className="bg-secondary/45">
                      <th
                        colSpan={safeProducts.length + 1}
                        className="sticky left-0 px-3.5 py-2.5 text-xs font-semibold tracking-wider text-foreground uppercase sm:px-4"
                      >
                        {group.label}
                      </th>
                    </tr>
                    {renderedRows.map(({ paramDef, formattedCells, winners }) => (
                      <tr key={paramDef.key} className="hover:bg-secondary/25">
                        <th
                          scope="row"
                          className="sticky left-0 z-10 border-r border-border bg-card px-3.5 py-3 font-normal text-muted-foreground sm:px-4"
                        >
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 text-left decoration-muted-foreground/55 decoration-dotted underline-offset-4 hover:text-foreground hover:underline"
                              >
                                <span className="underline decoration-muted-foreground/50 decoration-dotted underline-offset-4">
                                  {paramDef.label}
                                </span>
                                <InfoIcon className="size-3 shrink-0 opacity-60" aria-hidden="true" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="right" className="max-w-xs leading-4">
                              {paramDef.description}
                            </TooltipContent>
                          </Tooltip>
                        </th>

                        {safeProducts.map((product, idx) => {
                          const rec = product.parameters[paramDef.key];
                          const isWinner = winners.has(product.slug);
                          return (
                            <td
                              key={product.slug}
                              className="border-r border-border px-3.5 py-3 align-middle tabular-nums last:border-r-0 sm:px-4"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={cn(
                                    rec?.status === "present"
                                      ? "font-medium text-foreground"
                                      : "text-xs text-muted-foreground",
                                  )}
                                >
                                  {formattedCells[idx]}
                                </span>
                                {isWinner && (
                                  <Badge variant="safe">
                                    <CheckIcon aria-hidden="true" />
                                    Best
                                  </Badge>
                                )}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
