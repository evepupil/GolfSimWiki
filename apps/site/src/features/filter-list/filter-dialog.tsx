"use client";

import * as React from "react";
import { SlidersHorizontalIcon } from "lucide-react";
import { formatUsd, type CatalogProduct, type CategoryDefinition } from "@golfsim/catalog";
import { useUnitSystem } from "@/lib/unit-context";
import {
  computeNumericHistogram,
  extractProductEffectivePriceUsd,
  formatEnumFilterLabel,
  formatNumericParamBound,
  type CategoryFilterState,
} from "@/features/filter-list/filter-engine";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface FilterDialogProps {
  readonly category: CategoryDefinition;
  readonly allProducts: readonly CatalogProduct[];
  readonly matchedCount: number;
  readonly activeFilterCount: number;
  readonly filter: CategoryFilterState;
  readonly onChangeFilter: (next: CategoryFilterState) => void;
  readonly onResetAll: () => void;
}

export function FilterDialog({
  category,
  allProducts,
  matchedCount,
  activeFilterCount,
  filter,
  onChangeFilter,
  onResetAll,
}: FilterDialogProps) {
  const { unitSystem } = useUnitSystem();
  const [open, setOpen] = React.useState(false);

  const priceHistogram = React.useMemo(
    () => computeNumericHistogram(allProducts, extractProductEffectivePriceUsd, 14),
    [allProducts],
  );

  const brandCounts = React.useMemo(() => {
    const map = new Map<string, { readonly slug: string; readonly name: string; count: number }>();
    for (const p of allProducts) {
      const existing = map.get(p.brandSlug);
      if (existing !== undefined) {
        existing.count += 1;
      } else {
        map.set(p.brandSlug, { slug: p.brandSlug, name: p.brandName, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [allProducts]);

  const filterableParams = React.useMemo(
    () => category.parameters.filter((p) => p.filterable === true),
    [category.parameters],
  );

  const toggleBrand = (brandSlug: string) => {
    const exists = filter.brands.includes(brandSlug);
    const nextBrands = exists ? filter.brands.filter((s) => s !== brandSlug) : [...filter.brands, brandSlug];
    onChangeFilter({ ...filter, brands: nextBrands });
  };

  const toggleEnumOption = (paramKey: string, optValue: string) => {
    const current = filter.enumFilters[paramKey] ?? [];
    const exists = current.includes(optValue);
    const updated = exists ? current.filter((v) => v !== optValue) : [...current, optValue];
    const nextEnums = { ...filter.enumFilters };
    if (updated.length === 0) {
      delete nextEnums[paramKey];
    } else {
      nextEnums[paramKey] = updated;
    }
    onChangeFilter({ ...filter, enumFilters: nextEnums });
  };

  const toggleBooleanParam = (paramKey: string, targetValue: boolean) => {
    const current = filter.booleanFilters[paramKey];
    const nextBools = { ...filter.booleanFilters };
    if (current === targetValue) {
      delete nextBools[paramKey];
    } else {
      nextBools[paramKey] = targetValue;
    }
    onChangeFilter({ ...filter, booleanFilters: nextBools });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="pill" className="shadow-pill">
          <SlidersHorizontalIcon className="size-4" aria-hidden="true" />
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className="inline-flex size-5 items-center justify-center rounded-full bg-primary text-[11px] font-semibold text-primary-foreground tabular-nums">
              {activeFilterCount}
            </span>
          )}
        </Button>
      </DialogTrigger>

      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Filter {category.pluralName}</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-6 py-2">
          {/* Price Range with Distribution Histogram */}
          {priceHistogram !== null && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="font-heading text-sm font-semibold text-foreground">
                  {category.id === "software" ? "Maximum License Price" : "Maximum Price (MSRP)"}
                </span>
                <span className="text-sm font-semibold text-foreground tabular-nums">
                  {filter.maxMsrpUsd !== null ? `Up to ${formatUsd(filter.maxMsrpUsd)}` : "Any price"}
                </span>
              </div>

              <div className="flex h-10 items-end gap-1 px-1" aria-hidden="true">
                {(() => {
                  const maxBin = Math.max(...priceHistogram.bins, 1);
                  return priceHistogram.bins.map((count, idx) => {
                    const binUpper =
                      priceHistogram.min +
                      ((idx + 1) / priceHistogram.bins.length) * (priceHistogram.max - priceHistogram.min);
                    const withinCap = filter.maxMsrpUsd === null || binUpper <= filter.maxMsrpUsd * 1.05;
                    const heightPct = count === 0 ? 8 : Math.max(14, Math.round((count / maxBin) * 100));
                    return (
                      <div
                        key={idx}
                        className={cn(
                          "flex-1 rounded-t-xs transition-colors",
                          withinCap ? "bg-brand/75" : "bg-secondary",
                        )}
                        style={{ height: `${String(heightPct)}%` }}
                      />
                    );
                  });
                })()}
              </div>

              <Slider
                min={Math.floor(priceHistogram.min)}
                max={Math.ceil(priceHistogram.max)}
                step={Math.max(10, Math.round((priceHistogram.max - priceHistogram.min) / 50))}
                value={[filter.maxMsrpUsd ?? Math.ceil(priceHistogram.max)]}
                onValueChange={(vals) => {
                  const chosen = vals[0];
                  if (chosen === undefined) return;
                  onChangeFilter({
                    ...filter,
                    maxMsrpUsd: chosen >= Math.ceil(priceHistogram.max) ? null : chosen,
                  });
                }}
              />
              <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>{formatUsd(priceHistogram.min)}</span>
                <span>{formatUsd(priceHistogram.max)}</span>
              </div>
            </div>
          )}

          {/* Subscription & Availability Switches */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {category.id === "launch-monitor" && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5">
                <label htmlFor="zero-fee-filter-switch" className="text-sm font-medium text-foreground">
                  $0 Vendor &amp; 3rd-Party Unlock Fee
                </label>
                <Switch
                  id="zero-fee-filter-switch"
                  size="sm"
                  checked={filter.zeroMandatoryFeeOnly}
                  onCheckedChange={(checked) => onChangeFilter({ ...filter, zeroMandatoryFeeOnly: Boolean(checked) })}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3.5 py-2.5">
              <label htmlFor="current-only-switch" className="text-sm font-medium text-foreground">
                Current Production Only
              </label>
              <Switch
                id="current-only-switch"
                size="sm"
                checked={filter.availability === "current_only"}
                onCheckedChange={(checked) =>
                  onChangeFilter({
                    ...filter,
                    availability: checked ? "current_only" : "all",
                  })
                }
              />
            </div>
          </div>

          {/* Brands Filter */}
          {brandCounts.length > 1 && (
            <div className="flex flex-col gap-2">
              <span className="font-heading text-sm font-semibold text-foreground">Brands</span>
              <div className="flex flex-wrap gap-1.5">
                {brandCounts.map((brand) => {
                  const selected = filter.brands.includes(brand.slug);
                  return (
                    <button
                      key={brand.slug}
                      type="button"
                      disabled={brand.count === 0 && !selected}
                      onClick={() => toggleBrand(brand.slug)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        selected
                          ? "border-primary bg-primary font-semibold text-primary-foreground"
                          : "border-input bg-card text-foreground hover:border-foreground",
                      )}
                    >
                      <span>{brand.name}</span>
                      <span className={cn("tabular-nums", selected ? "opacity-80" : "text-muted-foreground")}>
                        {brand.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Category Parameters */}
          {filterableParams.map((paramDef) => {
            if (paramDef.type === "enum" || paramDef.type === "multi_enum" || paramDef.type === "text") {
              const countMap = new Map<string, number>();
              for (const opt of paramDef.options ?? []) {
                countMap.set(opt, 0);
              }
              for (const p of allProducts) {
                const rec = p.parameters[paramDef.key];
                if (rec?.status !== "present") continue;
                if (Array.isArray(rec.value)) {
                  for (const item of rec.value) {
                    const str = String(item);
                    countMap.set(str, (countMap.get(str) ?? 0) + 1);
                  }
                } else {
                  const str = String(rec.value);
                  countMap.set(str, (countMap.get(str) ?? 0) + 1);
                }
              }

              const entries = [...countMap.entries()].filter(
                ([, count]) => count > 0 || (paramDef.options?.length ?? 0) <= 8,
              );
              if (entries.length === 0) {
                return null;
              }
              const selectedList = filter.enumFilters[paramDef.key] ?? [];

              return (
                <div key={paramDef.key} className="flex flex-col gap-2 border-t border-border pt-4">
                  <span className="font-heading text-sm font-semibold text-foreground">{paramDef.label}</span>
                  <div className="flex flex-wrap gap-1.5">
                    {entries.map(([optValue, count]) => {
                      const selected = selectedList.includes(optValue);
                      const disabled = count === 0 && !selected;
                      return (
                        <button
                          key={optValue}
                          type="button"
                          disabled={disabled}
                          onClick={() => toggleEnumOption(paramDef.key, optValue)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                            selected
                              ? "border-primary bg-primary font-semibold text-primary-foreground"
                              : "border-input bg-card text-foreground hover:border-foreground",
                          )}
                        >
                          <span>{formatEnumFilterLabel(optValue)}</span>
                          <span className={cn("tabular-nums", selected ? "opacity-80" : "text-muted-foreground")}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            }

            if (paramDef.type === "boolean") {
              let yesCount = 0;
              let noCount = 0;
              for (const p of allProducts) {
                const rec = p.parameters[paramDef.key];
                if (rec?.status === "present" && typeof rec.value === "boolean") {
                  if (rec.value) yesCount += 1;
                  else noCount += 1;
                }
              }
              const activeVal = filter.booleanFilters[paramDef.key];

              return (
                <div key={paramDef.key} className="flex items-center justify-between gap-3 border-t border-border pt-4">
                  <span className="text-sm font-medium text-foreground">{paramDef.label}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={yesCount === 0 && activeVal !== true}
                      onClick={() => toggleBooleanParam(paramDef.key, true)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        activeVal === true
                          ? "border-primary bg-primary font-semibold text-primary-foreground"
                          : "border-input bg-card text-foreground hover:border-foreground",
                      )}
                    >
                      Yes ({yesCount})
                    </button>
                    <button
                      type="button"
                      disabled={noCount === 0 && activeVal !== false}
                      onClick={() => toggleBooleanParam(paramDef.key, false)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                        activeVal === false
                          ? "border-primary bg-primary font-semibold text-primary-foreground"
                          : "border-input bg-card text-foreground hover:border-foreground",
                      )}
                    >
                      No ({noCount})
                    </button>
                  </div>
                </div>
              );
            }

            if (paramDef.type === "number") {
              const hist = computeNumericHistogram(
                allProducts,
                (p) => {
                  const r = p.parameters[paramDef.key];
                  return r?.status === "present" && typeof r.value === "number" ? r.value : null;
                },
                10,
              );
              if (hist === null) {
                return null;
              }
              const currentRange = filter.numericRanges[paramDef.key] ?? [hist.min, hist.max];
              const step = paramDef.unit === "ratio" ? 0.02 : Math.max(1, Math.round((hist.max - hist.min) / 40));

              return (
                <div key={paramDef.key} className="flex flex-col gap-2.5 border-t border-border pt-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-heading text-sm font-semibold text-foreground">{paramDef.label}</span>
                    <span className="text-xs font-medium text-foreground tabular-nums">
                      {formatNumericParamBound(currentRange[0], paramDef, unitSystem)} –{" "}
                      {formatNumericParamBound(currentRange[1], paramDef, unitSystem)}
                    </span>
                  </div>
                  <Slider
                    min={hist.min}
                    max={hist.max}
                    step={step}
                    value={[currentRange[0], currentRange[1]]}
                    onValueChange={(vals) => {
                      const low = vals[0];
                      const high = vals[1];
                      if (low === undefined || high === undefined) return;
                      const nextRanges = { ...filter.numericRanges };
                      if (low <= hist.min && high >= hist.max) {
                        delete nextRanges[paramDef.key];
                      } else {
                        nextRanges[paramDef.key] = [low, high];
                      }
                      onChangeFilter({ ...filter, numericRanges: nextRanges });
                    }}
                  />
                </div>
              );
            }

            return null;
          })}
        </div>

        <DialogFooter className="flex-row items-center justify-between sm:justify-between">
          <Button type="button" variant="ghost" onClick={onResetAll}>
            Reset all
          </Button>
          <Button type="button" variant="brand" onClick={() => setOpen(false)}>
            Show {String(matchedCount)} {matchedCount === 1 ? "model" : "models"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
