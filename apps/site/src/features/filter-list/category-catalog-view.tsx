"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon, Columns3Icon, LayoutGridIcon, ListIcon, RotateCcwIcon, SearchIcon, XIcon } from "lucide-react";
import {
  STANDARD_PARAM_KEYS,
  formatUsd,
  type CatalogProduct,
  type CategoryDefinition,
  type CategoryId,
  type CuratedVsPair,
  type GuideTopic,
} from "@golfsim/catalog";
import { getAllBrands } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { ProductCard } from "@/components/catalog/product-card";
import { FilterDialog } from "@/features/filter-list/filter-dialog";
import {
  INITIAL_CATEGORY_FILTER_STATE,
  buildFilterRelaxations,
  countActiveFilters,
  filterAndSortCategoryProducts,
  formatEnumFilterLabel,
  formatNumericParamBound,
  type CatalogSortKey,
  type CategoryFilterState,
} from "@/features/filter-list/filter-engine";
import { MyRoomFilterPopover } from "@/features/filter-list/my-room-filter-popover";
import { ProductTableView } from "@/features/filter-list/product-table-view";
import { useMyRoomFilter } from "@/features/filter-list/room-filter-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";

const DEFAULT_TABLE_COLUMNS: Readonly<Record<CategoryId, readonly string[]>> = {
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
    STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift,
  ],
  enclosure: [
    STANDARD_PARAM_KEYS.enclosure.enclosureType,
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
    STANDARD_PARAM_KEYS.software.minGpuTier,
    STANDARD_PARAM_KEYS.software.supportsOffsetAim,
    STANDARD_PARAM_KEYS.software.courseCount,
  ],
  accessory: [
    STANDARD_PARAM_KEYS.accessory.accessoryKind,
    STANDARD_PARAM_KEYS.accessory.solvesObstacle,
    STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm,
  ],
};

export interface CategoryCatalogViewProps {
  readonly category: CategoryDefinition;
  readonly allCategories: readonly CategoryDefinition[];
  readonly products: readonly CatalogProduct[];
  readonly categoryVsPairs: readonly CuratedVsPair[];
  readonly categoryGuides: readonly GuideTopic[];
}

export function CategoryCatalogView({
  category,
  allCategories,
  products,
  categoryVsPairs,
  categoryGuides,
}: CategoryCatalogViewProps) {
  const { unitSystem } = useUnitSystem();
  const { state: roomFilterState, roomSpec, updateRoomFilter } = useMyRoomFilter();

  const allBrands = getAllBrands();
  const brandNameBySlug = React.useMemo(() => new Map(allBrands.map((b) => [b.slug, b.name])), [allBrands]);
  const paramByKey = React.useMemo(() => new Map(category.parameters.map((p) => [p.key, p])), [category.parameters]);

  const [filter, setFilter] = React.useState<CategoryFilterState>(INITIAL_CATEGORY_FILTER_STATE);
  const [customColumnsByCategory, setCustomColumnsByCategory] = React.useState<
    Readonly<Partial<Record<CategoryId, readonly string[]>>>
  >({});

  const visibleColumns = React.useMemo(
    () =>
      customColumnsByCategory[category.id] ??
      DEFAULT_TABLE_COLUMNS[category.id] ??
      category.parameters.slice(0, 4).map((p) => p.key),
    [customColumnsByCategory, category],
  );

  const { filteredProducts, roomFitBySlug, fittingTotalCount } = React.useMemo(
    () =>
      filterAndSortCategoryProducts({
        products,
        filter,
        roomFilter: roomFilterState,
        roomSpec,
        unitSystem,
      }),
    [products, filter, roomFilterState, roomSpec, unitSystem],
  );

  const activeFilterCount = React.useMemo(() => countActiveFilters(filter, roomFilterState), [filter, roomFilterState]);

  const relaxations = React.useMemo(() => {
    if (filteredProducts.length > 0 || products.length === 0) {
      return [];
    }
    return buildFilterRelaxations({
      allProducts: products,
      category,
      filter,
      setFilter,
      roomFilter: roomFilterState,
      roomSpec,
      updateRoomFilter,
      roomFitBySlug,
      unitSystem,
    });
  }, [
    filteredProducts.length,
    products,
    category,
    filter,
    roomFilterState,
    roomSpec,
    updateRoomFilter,
    roomFitBySlug,
    unitSystem,
  ]);

  const sortableParams = React.useMemo(
    () => category.parameters.filter((p) => p.sortable === true && p.type === "number"),
    [category.parameters],
  );

  const resetAllFilters = React.useCallback(() => {
    setFilter((prev) => ({
      ...INITIAL_CATEGORY_FILTER_STATE,
      viewMode: prev.viewMode,
      sortKey: prev.sortKey,
    }));
    if (roomFilterState.hideNonFitting) {
      updateRoomFilter({ hideNonFitting: false });
    }
  }, [roomFilterState.hideNonFitting, updateRoomFilter]);

  const removeEnumFilter = (paramKey: string) => {
    setFilter((prev) => {
      const nextEnums = { ...prev.enumFilters };
      delete nextEnums[paramKey];
      return { ...prev, enumFilters: nextEnums };
    });
  };

  const removeBooleanFilter = (paramKey: string) => {
    setFilter((prev) => {
      const nextBools = { ...prev.booleanFilters };
      delete nextBools[paramKey];
      return { ...prev, booleanFilters: nextBools };
    });
  };

  const removeNumericRange = (paramKey: string) => {
    setFilter((prev) => {
      const nextRanges = { ...prev.numericRanges };
      delete nextRanges[paramKey];
      return { ...prev, numericRanges: nextRanges };
    });
  };

  const toggleColumn = (paramKey: string) => {
    setCustomColumnsByCategory((prev) => {
      const current =
        prev[category.id] ?? DEFAULT_TABLE_COLUMNS[category.id] ?? category.parameters.slice(0, 4).map((p) => p.key);
      const updated = current.includes(paramKey) ? current.filter((k) => k !== paramKey) : [...current, paramKey];
      return {
        ...prev,
        [category.id]: updated,
      };
    });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Horizontal 6-Category Quick Bar */}
      <nav aria-label="Hardware categories" className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1">
        {allCategories.map((cat) => {
          const active = cat.id === category.id;
          return (
            <Link
              key={cat.id}
              href={getCategoryHref(cat)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-sm transition-colors",
                active
                  ? "border-primary bg-primary font-semibold text-primary-foreground"
                  : "border-border bg-card font-medium text-muted-foreground hover:border-foreground hover:text-foreground",
              )}
            >
              <CategoryIcon category={cat.id} className="size-4" />
              <span>{cat.pluralName}</span>
            </Link>
          );
        })}
      </nav>

      {/* Page Heading */}
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
            {category.pluralName}
          </h1>
          <span className="text-sm font-medium text-muted-foreground tabular-nums">
            Showing {String(filteredProducts.length)} of {String(products.length)}{" "}
            {products.length === 1 ? "model" : "models"}
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-5 text-muted-foreground">{category.description}</p>
      </div>

      {/* Filter & View Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Left: My Room Filter + Filters Modal + Quick Toggles */}
          <div className="flex flex-wrap items-center gap-2">
            <MyRoomFilterPopover fittingCount={fittingTotalCount} totalCount={products.length} />

            <FilterDialog
              category={category}
              allProducts={products}
              matchedCount={filteredProducts.length}
              activeFilterCount={activeFilterCount}
              filter={filter}
              onChangeFilter={setFilter}
              onResetAll={resetAllFilters}
            />

            {category.id === "launch-monitor" && (
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, zeroMandatoryFeeOnly: !prev.zeroMandatoryFeeOnly }))}
                className={cn(
                  "inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors",
                  filter.zeroMandatoryFeeOnly
                    ? "border-primary bg-primary font-semibold text-primary-foreground"
                    : "border-input bg-card text-foreground hover:border-foreground",
                )}
              >
                $0 Vendor Fee
              </button>
            )}

            {/* In-Category Keyword Filter */}
            <div className="relative flex h-9 items-center rounded-full border border-input bg-background px-3 focus-within:border-ring">
              <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={filter.query}
                onChange={(e) => setFilter((prev) => ({ ...prev, query: e.target.value }))}
                placeholder={`Filter ${category.pluralName.toLowerCase()}...`}
                aria-label={`Filter ${category.pluralName}`}
                className="w-36 bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none sm:w-44 [&::-webkit-search-cancel-button]:hidden"
              />
              {filter.query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter((prev) => ({ ...prev, query: "" }))}
                  aria-label="Clear keyword filter"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Sort + Table Columns + Grid/Table Switch */}
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={filter.sortKey}
              onValueChange={(val) => setFilter((prev) => ({ ...prev, sortKey: val as CatalogSortKey }))}
            >
              <SelectTrigger size="sm" aria-label="Sort models" className="h-9 rounded-full px-3.5">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="featured">Sort: Best Fit &amp; Featured</SelectItem>
                <SelectItem value="msrp_asc">Price: Low to High</SelectItem>
                <SelectItem value="msrp_desc">Price: High to Low</SelectItem>
                <SelectItem value="three_year_asc">3-Year Cost: Low to High</SelectItem>
                <SelectItem value="name_asc">Name: A to Z</SelectItem>
                {sortableParams.map((p) => (
                  <SelectItem
                    key={p.key}
                    value={p.preferredDirection === "higher" ? `param_desc:${p.key}` : `param_asc:${p.key}`}
                  >
                    {p.label} ({p.preferredDirection === "higher" ? "High to Low" : "Low to High"})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {filter.viewMode === "table" && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="pill" className="h-9 px-3">
                    <Columns3Icon className="size-4" aria-hidden="true" />
                    <span>Columns</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>Visible Spec Columns</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {category.parameters.map((param) => (
                    <DropdownMenuCheckboxItem
                      key={param.key}
                      checked={visibleColumns.includes(param.key)}
                      onCheckedChange={() => toggleColumn(param.key)}
                    >
                      {param.label}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )}

            <div
              role="group"
              aria-label="Catalog view layout"
              className="inline-flex h-9 items-center rounded-full border border-input bg-secondary p-0.5"
            >
              <button
                type="button"
                aria-pressed={filter.viewMode === "grid"}
                aria-label="Card grid view"
                onClick={() => setFilter((prev) => ({ ...prev, viewMode: "grid" }))}
                className={cn(
                  "inline-flex h-[30px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors",
                  filter.viewMode === "grid"
                    ? "bg-card font-semibold text-foreground shadow-pill"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutGridIcon className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                aria-pressed={filter.viewMode === "table"}
                aria-label="Compact table view"
                onClick={() => setFilter((prev) => ({ ...prev, viewMode: "table" }))}
                className={cn(
                  "inline-flex h-[30px] items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors",
                  filter.viewMode === "table"
                    ? "bg-card font-semibold text-foreground shadow-pill"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ListIcon className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Table</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Filter Removable Pills (covers every active filter field) */}
        {activeFilterCount > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
            {roomFilterState.enabled && roomFilterState.hideNonFitting && (
              <button
                type="button"
                onClick={() => updateRoomFilter({ hideNonFitting: false })}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
              >
                <span>Hiding non-fitting models</span>
                <XIcon className="size-3" />
              </button>
            )}

            {filter.query.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, query: "" }))}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
              >
                <span>Keyword: &ldquo;{filter.query.trim()}&rdquo;</span>
                <XIcon className="size-3" />
              </button>
            )}

            {filter.zeroMandatoryFeeOnly && (
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, zeroMandatoryFeeOnly: false }))}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
              >
                <span>$0 Vendor Fee</span>
                <XIcon className="size-3" />
              </button>
            )}

            {filter.maxMsrpUsd !== null && (
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, maxMsrpUsd: null }))}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground tabular-nums hover:bg-secondary/75"
              >
                <span>Max {formatUsd(filter.maxMsrpUsd)}</span>
                <XIcon className="size-3" />
              </button>
            )}

            {filter.availability === "current_only" && (
              <button
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, availability: "all" }))}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
              >
                <span>Current production</span>
                <XIcon className="size-3" />
              </button>
            )}

            {filter.brands.map((brandSlug) => (
              <button
                key={brandSlug}
                type="button"
                onClick={() => setFilter((prev) => ({ ...prev, brands: prev.brands.filter((b) => b !== brandSlug) }))}
                className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
              >
                <span>Brand: {brandNameBySlug.get(brandSlug) ?? brandSlug}</span>
                <XIcon className="size-3" />
              </button>
            ))}

            {Object.entries(filter.enumFilters).map(([paramKey, values]) => {
              if (values.length === 0) return null;
              const label = paramByKey.get(paramKey)?.label ?? paramKey;
              const valText = values.map((v) => formatEnumFilterLabel(v)).join(", ");
              return (
                <button
                  key={`enum-${paramKey}`}
                  type="button"
                  onClick={() => removeEnumFilter(paramKey)}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
                >
                  <span>
                    {label}: {valText}
                  </span>
                  <XIcon className="size-3" />
                </button>
              );
            })}

            {Object.entries(filter.booleanFilters).map(([paramKey, expectedBool]) => {
              const label = paramByKey.get(paramKey)?.label ?? paramKey;
              return (
                <button
                  key={`bool-${paramKey}`}
                  type="button"
                  onClick={() => removeBooleanFilter(paramKey)}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground hover:bg-secondary/75"
                >
                  <span>
                    {label}: {expectedBool ? "Yes" : "No"}
                  </span>
                  <XIcon className="size-3" />
                </button>
              );
            })}

            {Object.entries(filter.numericRanges).map(([paramKey, range]) => {
              const paramDef = paramByKey.get(paramKey);
              const label = paramDef?.label ?? paramKey;
              const lowText =
                paramDef !== undefined ? formatNumericParamBound(range[0], paramDef, unitSystem) : String(range[0]);
              const highText =
                paramDef !== undefined ? formatNumericParamBound(range[1], paramDef, unitSystem) : String(range[1]);

              return (
                <button
                  key={`range-${paramKey}`}
                  type="button"
                  onClick={() => removeNumericRange(paramKey)}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-foreground tabular-nums hover:bg-secondary/75"
                >
                  <span>
                    {label}: {lowText} – {highText}
                  </span>
                  <XIcon className="size-3" />
                </button>
              );
            })}

            <button
              type="button"
              onClick={resetAllFilters}
              className="ml-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <RotateCcwIcon className="size-3" />
              Reset all
            </button>
          </div>
        )}
      </div>

      {/* Main Catalog Results or Smart Empty State */}
      {filteredProducts.length > 0 ? (
        filter.viewMode === "grid" ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((product) => (
              <ProductCard
                key={product.slug}
                product={product}
                category={category}
                roomFit={roomFilterState.enabled ? roomFitBySlug.get(product.slug) : undefined}
              />
            ))}
          </div>
        ) : (
          <ProductTableView
            products={filteredProducts}
            category={category}
            visibleParamKeys={visibleColumns}
            roomFilterEnabled={roomFilterState.enabled}
            roomFitBySlug={roomFitBySlug}
          />
        )
      ) : products.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-12 text-center">
          <CategoryIcon category={category.id} className="size-8 text-muted-foreground" />
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-lg font-semibold text-foreground">
              0 models currently exported in {category.pluralName}
            </h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Test your room geometry in the Space Calculator or explore other hardware categories.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button asChild variant="brand" size="pill">
              <Link href="/calculator/">Open Space Calculator</Link>
            </Button>
            <Button asChild variant="outline" size="pill">
              <Link href="/builder/">Open Sim Builder</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-12 text-center">
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-lg font-semibold text-foreground">0 matches for your filters</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Relax one constraint below to restore matching {category.pluralName.toLowerCase()}:
            </p>
          </div>

          {relaxations.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {relaxations.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={opt.apply}
                  className="inline-flex items-center gap-2 rounded-full border border-input bg-card px-4 py-2 text-sm font-medium text-foreground shadow-pill transition-colors hover:border-foreground hover:bg-secondary/50"
                >
                  <span>{opt.label}</span>
                  <span className="rounded-full bg-status-safe-bg px-2 py-0.5 text-xs font-semibold text-status-safe-fg tabular-nums">
                    +{opt.recoveredCount}
                  </span>
                </button>
              ))}
            </div>
          )}

          <Button type="button" variant="outline" size="pill" onClick={resetAllFilters}>
            <RotateCcwIcon className="size-3.5" />
            <span>Clear all filters ({String(products.length)} models)</span>
          </Button>
        </div>
      )}

      {/* Curated Scenario Guides for this Category */}
      {categoryGuides.length > 0 && (
        <section aria-labelledby="category-guides-heading" className="flex flex-col gap-3 pt-4">
          <h2 id="category-guides-heading" className="font-heading text-lg font-semibold text-foreground">
            Scenario Buying Guides
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {categoryGuides.map((guide) => (
              <Link
                key={guide.slug}
                href={`/guides/${guide.slug}/`}
                className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-foreground/40"
              >
                <div className="min-w-0">
                  <h3 className="font-medium text-foreground group-hover:underline">{guide.title}</h3>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{guide.description}</p>
                </div>
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Curated A vs B Matchups for this Category */}
      {categoryVsPairs.length > 0 && (
        <section aria-labelledby="category-vs-heading" className="flex flex-col gap-3 pt-2">
          <h2 id="category-vs-heading" className="font-heading text-lg font-semibold text-foreground">
            Head-to-Head Comparisons
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {categoryVsPairs.map((pair) => (
              <Link
                key={pair.slug}
                href={`/vs/${pair.slug}/`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-foreground/40 hover:bg-secondary/35"
              >
                <span className="line-clamp-2">{pair.headline}</span>
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Full Model Index Footer */}
      {products.length > 0 && (
        <section aria-labelledby="category-index-heading" className="flex flex-col gap-3 border-t border-border pt-6">
          <h2
            id="category-index-heading"
            className="text-xs font-semibold tracking-wider text-muted-foreground uppercase"
          >
            All Indexed {category.pluralName} ({String(products.length)})
          </h2>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {[...products]
              .sort((a, b) => formatFullModelName(a).localeCompare(formatFullModelName(b)))
              .map((product) => (
                <Link
                  key={product.slug}
                  href={getProductHref(product, [category])}
                  className="text-muted-foreground transition-colors hover:text-foreground hover:underline"
                >
                  {formatFullModelName(product)}
                </Link>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
