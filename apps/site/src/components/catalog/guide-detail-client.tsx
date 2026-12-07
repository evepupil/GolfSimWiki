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
import { useUnitSystem } from "@/lib/unit-context";
import { getCategoryHref } from "@/components/catalog/catalog-links";
import { ProductCard } from "@/components/catalog/product-card";
import { analyzeVendorAnnualFee } from "@/components/catalog/vendor-fee-summary";
import { MyRoomFilterPopover } from "@/features/filter-list/my-room-filter-popover";
import { useMyRoomFilter } from "@/features/filter-list/room-filter-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const ENUM_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ["overhead_opener", "overhead_garage_opener", "center_garage_opener"],
  ["beside_ball", "side_floor"],
  ["behind_ball", "rear_floor"],
  ["low_beam_or_duct", "low_beam_duct"],
  ["laser", "laser_led"],
];

function areEnumValuesEquivalent(expectedRaw: string, actualRaw: string): boolean {
  const exp = expectedRaw.trim().toLowerCase();
  const act = actualRaw.trim().toLowerCase();
  if (exp === act) {
    return true;
  }
  return ENUM_SYNONYM_GROUPS.some((group) => group.includes(exp) && group.includes(act));
}

export function matchesGuidePreset(
  product: CatalogProduct,
  category: CategoryDefinition,
  guide: GuideTopic,
  compatibilityRules: readonly SoftwareCompatibilityRule[],
  allProducts?: readonly CatalogProduct[] | undefined,
): boolean {
  if (product.category !== guide.category) {
    return false;
  }

  const preset = guide.filterPreset;
  const paramByKey = new Map(category.parameters.map((p) => [p.key, p]));

  const compatSoftware = preset.compatibleSoftware;
  if (typeof compatSoftware === "string") {
    const requiredLevel = typeof preset.supportLevel === "string" ? preset.supportLevel : null;
    const matchedRule = compatibilityRules.find(
      (rule) =>
        rule.launchMonitorSlug === product.slug &&
        rule.softwareSlug.toLowerCase() === compatSoftware.toLowerCase() &&
        (requiredLevel !== null ? rule.supportLevel === requiredLevel : rule.supportLevel !== "unsupported"),
    );
    if (matchedRule === undefined) {
      return false;
    }
  }

  for (const [key, expected] of Object.entries(preset)) {
    if (key === "compatibleSoftware" || key === "supportLevel") {
      continue;
    }
    if (key === "baseVendorAnnualUsd" && typeof expected === "number") {
      const feeSummary = analyzeVendorAnnualFee(product, compatibilityRules, allProducts);
      if (expected === 0) {
        if (!feeSummary.isTrulyZeroVendorFee) {
          return false;
        }
      } else if (feeSummary.effectiveAnnualUsd > expected) {
        return false;
      }
      continue;
    }

    const paramDef = paramByKey.get(key);
    const rec = product.parameters[key];
    if (rec?.status !== "present") {
      return false;
    }

    if (typeof expected === "number") {
      if (typeof rec.value !== "number") {
        return false;
      }
      if (paramDef?.preferredDirection === "higher") {
        if (rec.value < expected) return false;
      } else {
        if (rec.value > expected) return false;
      }
    } else if (typeof expected === "boolean") {
      if (rec.value !== expected) {
        return false;
      }
    } else if (typeof expected === "string") {
      if (Array.isArray(rec.value)) {
        const hit = rec.value.some((v) => areEnumValuesEquivalent(expected, String(v)));
        if (!hit) return false;
      } else if (!areEnumValuesEquivalent(expected, String(rec.value))) {
        return false;
      }
    }
  }

  return true;
}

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
