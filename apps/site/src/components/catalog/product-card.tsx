"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangleIcon, CheckIcon, PlusIcon, XCircleIcon } from "lucide-react";
import {
  STANDARD_PARAM_KEYS,
  formatParameterValue,
  type CatalogProduct,
  type CategoryDefinition,
  type CategoryId,
} from "@golfsim/catalog";
import type { ProductRoomFitResult } from "@golfsim/sim-core";
import { getAllProducts, getSoftwareCompatibility } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { ProductThumbnail } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getProductHref } from "@/components/catalog/catalog-links";
import { analyzeVendorAnnualFee, formatProductPriceDisplay } from "@/components/catalog/vendor-fee-summary";
import { useCompareTray } from "@/features/compare/compare-store";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const CARD_HERO_KEYS: Readonly<Record<CategoryId, readonly string[]>> = {
  "launch-monitor": [
    STANDARD_PARAM_KEYS.launchMonitor.trackingTech,
    STANDARD_PARAM_KEYS.launchMonitor.placement,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
    STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
  ],
  projector: [
    STANDARD_PARAM_KEYS.projector.nativeResolution,
    STANDARD_PARAM_KEYS.projector.brightnessLumens,
    STANDARD_PARAM_KEYS.projector.throwRatioMin,
  ],
  enclosure: [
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
    STANDARD_PARAM_KEYS.software.supportsOffsetAim,
  ],
  accessory: [
    STANDARD_PARAM_KEYS.accessory.accessoryKind,
    STANDARD_PARAM_KEYS.accessory.solvesObstacle,
    STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm,
  ],
};

export function summarizeRoomEliminationReason(roomFit: ProductRoomFitResult): string {
  const first = roomFit.reasons[0];
  if (first === undefined) {
    return roomFit.fits ? "Fits your room" : "Exceeds room limits";
  }
  if (first.length <= 44) {
    return first.replace(/\.$/, "");
  }
  return `${first.slice(0, 42).trimEnd()}…`;
}

export interface ProductCardProps {
  readonly product: CatalogProduct;
  readonly category: CategoryDefinition;
  readonly roomFit?: ProductRoomFitResult | undefined;
}

export function ProductCard({ product, category, roomFit }: ProductCardProps) {
  const { unitSystem } = useUnitSystem();
  const { isSelected, isFull, toggleSlug } = useCompareTray();

  const softwareCompatibility = getSoftwareCompatibility();
  const allProducts = getAllProducts();

  const href = getProductHref(product, [category]);
  const fullName = formatFullModelName(product);
  const inCompare = isSelected(product.slug);
  const compareDisabled = !inCompare && isFull;

  const heroSpecs = React.useMemo(() => {
    const paramByKey = new Map(category.parameters.map((p) => [p.key, p]));
    const keys = CARD_HERO_KEYS[product.category];
    const items: { readonly key: string; readonly label: string; readonly value: string }[] = [];

    for (const key of keys) {
      if (items.length >= 3) {
        break;
      }
      const def = paramByKey.get(key);
      const rec = product.parameters[key];
      if (def !== undefined && rec?.status === "present") {
        items.push({
          key,
          label: def.label,
          value: formatParameterValue(def, rec, unitSystem),
        });
      }
    }
    return items;
  }, [category.parameters, product.category, product.parameters, unitSystem]);

  const priceDisplay = React.useMemo(() => formatProductPriceDisplay(product, { compact: true }), [product]);

  const feeAnalysis = React.useMemo(
    () => analyzeVendorAnnualFee(product, softwareCompatibility, allProducts),
    [product, softwareCompatibility, allProducts],
  );

  const isEliminatedByRoom = roomFit !== undefined && !roomFit.fits;

  return (
    <article
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-foreground/35",
        isEliminatedByRoom && "opacity-75",
      )}
    >
      {/* Top Image Area */}
      <div className="relative">
        <Link href={href} className="block focus-visible:outline-none" tabIndex={-1} aria-hidden="true">
          <ProductThumbnail
            product={product}
            className="aspect-[4/3] w-full border-b border-border"
            imgClassName="group-hover:scale-[1.03]"
          />
        </Link>

        {/* Room Fit Overlay Pill */}
        {roomFit !== undefined && (
          <div className="pointer-events-none absolute top-2.5 left-2.5 max-w-[calc(100%-7rem)]">
            {!roomFit.fits ? (
              <Badge variant="muted" className="max-w-full truncate bg-card/95 shadow-xs">
                <XCircleIcon className="shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{summarizeRoomEliminationReason(roomFit)}</span>
              </Badge>
            ) : roomFit.status === "warn" ? (
              <Badge variant="warn" className="max-w-full truncate shadow-xs">
                <AlertTriangleIcon className="shrink-0" aria-hidden="true" />
                <span className="truncate">{summarizeRoomEliminationReason(roomFit)}</span>
              </Badge>
            ) : (
              <Badge variant="safe" className="shadow-xs">
                <CheckIcon className="shrink-0" aria-hidden="true" />
                <span>Fits room</span>
              </Badge>
            )}
          </div>
        )}

        {/* Compare Toggle Pill */}
        <button
          type="button"
          disabled={compareDisabled}
          onClick={() => toggleSlug(product.slug)}
          aria-pressed={inCompare}
          aria-label={inCompare ? `Remove ${fullName} from comparison` : `Add ${fullName} to comparison`}
          title={compareDisabled ? "Maximum 4 models in comparison" : undefined}
          className={cn(
            "absolute top-2.5 right-2.5 inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium shadow-pill transition-all duration-150",
            inCompare
              ? "border-primary bg-primary text-primary-foreground"
              : "border-input bg-card/95 text-foreground hover:border-foreground",
            compareDisabled && "cursor-not-allowed opacity-40",
          )}
        >
          {inCompare ? <CheckIcon className="size-3.5" /> : <PlusIcon className="size-3.5" />}
          <span>{inCompare ? "Added" : "Compare"}</span>
        </button>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="truncate font-medium">{product.brandName}</span>
            {product.availability !== "current" && <span className="shrink-0 capitalize">{product.availability}</span>}
          </div>

          <h3 className="line-clamp-2 text-[15px] leading-[22px] font-medium text-foreground">
            <Link href={href} className="hover:underline focus-visible:underline">
              {fullName}
            </Link>
          </h3>

          {heroSpecs.length > 0 && (
            <dl className="mt-0.5 flex flex-col gap-1 border-t border-border/70 pt-2 text-xs">
              {heroSpecs.map((spec) => (
                <div key={spec.key} className="flex items-center justify-between gap-2">
                  <dt className="truncate text-muted-foreground">{spec.label}</dt>
                  <dd className="shrink-0 font-medium text-foreground tabular-nums">{spec.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {/* Price & Subscription Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <div className="flex min-w-0 flex-col">
            <span className="text-base leading-5 font-semibold text-foreground tabular-nums">{priceDisplay}</span>
            {product.category === "launch-monitor" && (
              <span
                className={cn(
                  "truncate text-[11px] tabular-nums",
                  feeAnalysis.isTrulyZeroVendorFee ? "font-medium text-status-safe-fg" : "text-status-warn-fg",
                )}
              >
                {feeAnalysis.shortSubtext}
              </span>
            )}
          </div>
          <Link
            href={href}
            className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
          >
            Specs →
          </Link>
        </div>
      </div>
    </article>
  );
}
