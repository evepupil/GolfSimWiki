"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckCircle2Icon } from "lucide-react";
import {
  formatLength,
  formatUsd,
  type CatalogProduct,
  type CategoryDefinition,
  type GuideTopic,
  type SoftwareCompatibilityRule,
  type UnitSystem,
} from "@golfsim/catalog";
import { checkProductRoomFit } from "@golfsim/sim-core";
import { getAllProducts } from "@/lib/catalog-data";
import { matchesGuidePreset } from "@/lib/guide-matching";
import { useUnitSystem } from "@/lib/unit-context";
import { getCategoryHref } from "@/components/catalog/catalog-links";
import { ProductCard } from "@/components/catalog/product-card";
import { MyRoomFilterPopover } from "@/features/filter-list/my-room-filter-popover";
import { useMyRoomFilter } from "@/features/filter-list/room-filter-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export { matchesGuidePreset };

function formatRuleChip(
  key: string,
  val: string | number | boolean,
  category: CategoryDefinition,
  unitSystem: UnitSystem,
): string | null {
  if (key === "supportLevel") {
    return null;
  }
  if (key === "compatibleSoftware" && typeof val === "string") {
    return `Direct ${val.toUpperCase()} Integration`;
  }
  if (key === "baseVendorAnnualUsd" && typeof val === "number") {
    return val === 0 ? "$0 Base & 3rd-Party Vendor Fee" : `Vendor Sub ≤ ${formatUsd(val)}/yr`;
  }

  const paramDef = category.parameters.find((p) => p.key === key);
  const label = paramDef?.label ?? key;

  if (typeof val === "number") {
    if (paramDef?.unit === "mm") {
      return `${label} ≤ ${formatLength(val, unitSystem)}`;
    }
    if (paramDef?.unit === "ratio") {
      return `${label} ≤ ${val.toFixed(2)}:1`;
    }
    if (paramDef?.unit === "usd") {
      return `${label} ≤ ${formatUsd(val)}`;
    }
    return `${label}: ${String(val)}`;
  }

  if (typeof val === "boolean") {
    return `${label}: ${val ? "Yes" : "No"}`;
  }

  return `${label}: ${val.replace(/_/g, " ")}`;
}

export interface GuideDetailClientProps {
  readonly guide: GuideTopic;
  readonly category: CategoryDefinition;
  readonly categoryProducts: readonly CatalogProduct[];
  readonly compatibilityRules: readonly SoftwareCompatibilityRule[];
}

export function GuideDetailClient({ guide, category, categoryProducts, compatibilityRules }: GuideDetailClientProps) {
  const { unitSystem } = useUnitSystem();
  const { state: roomFilterState, roomSpec } = useMyRoomFilter();
  const allProducts = getAllProducts();

  const matchedProducts = React.useMemo(
    () =>
      categoryProducts.filter((product) =>
        matchesGuidePreset(product, category, guide, compatibilityRules, allProducts),
      ),
    [categoryProducts, category, guide, compatibilityRules, allProducts],
  );

  const { visibleProducts, roomFitBySlug, fittingCount } = React.useMemo(() => {
    const fitMap = new Map<string, ReturnType<typeof checkProductRoomFit>>();
    let fitTotal = 0;
    for (const p of matchedProducts) {
      if (roomFilterState.enabled) {
        const fit = checkProductRoomFit(p, roomSpec, null, unitSystem);
        fitMap.set(p.slug, fit);
        if (fit.fits) fitTotal += 1;
      } else {
        fitTotal += 1;
      }
    }
    const list =
      roomFilterState.enabled && roomFilterState.hideNonFitting
        ? matchedProducts.filter((p) => fitMap.get(p.slug)?.fits !== false)
        : matchedProducts;

    return {
      visibleProducts: list,
      roomFitBySlug: fitMap,
      fittingCount: fitTotal,
    };
  }, [matchedProducts, roomFilterState, roomSpec, unitSystem]);

  const ruleChips = React.useMemo(() => {
    return Object.entries(guide.filterPreset)
      .map(([k, v]) => formatRuleChip(k, v, category, unitSystem))
      .filter((item): item is string => item !== null);
  }, [guide.filterPreset, category, unitSystem]);

  return (
    <div className="flex flex-col gap-6">
      {/* Applied Verification Criteria Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Verification Criteria:
          </span>
          {ruleChips.map((chip) => (
            <Badge key={chip} variant="safe" className="tabular-nums">
              <CheckCircle2Icon aria-hidden="true" />
              <span>{chip}</span>
            </Badge>
          ))}
        </div>

        <MyRoomFilterPopover fittingCount={fittingCount} totalCount={matchedProducts.length} />
      </div>

      {visibleProducts.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.slug}
              product={product}
              category={category}
              roomFit={roomFilterState.enabled ? roomFitBySlug.get(product.slug) : undefined}
            />
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-12 text-center">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-lg font-semibold text-foreground">
              0 models in the current snapshot match all criteria
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Browse the full {category.pluralName.toLowerCase()} catalog or model your exact room clearances in the 2D
              Space Calculator.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="brand" size="pill">
              <Link href={getCategoryHref(category)}>
                <span>Browse All {category.pluralName}</span>
                <ArrowRightIcon className="size-3.5" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="pill">
              <Link href="/calculator/">Space Calculator</Link>
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
