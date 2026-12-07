"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangleIcon, ArrowRightIcon, PlusIcon, RotateCcwIcon, ScaleIcon, SearchIcon } from "lucide-react";
import type { CatalogProduct, CategoryDefinition, CategoryId } from "@golfsim/catalog";
import {
  getAllCategories,
  getAllProducts,
  getCategoryById,
  getCuratedVsPairs,
  getProductBySlug,
} from "@/lib/catalog-data";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getCategoryHref } from "@/components/catalog/catalog-links";
import { formatProductPriceDisplay } from "@/components/catalog/vendor-fee-summary";
import { CompareMatrix } from "@/features/compare/compare-matrix";
import { MAX_COMPARE_MODELS, useCompareTray } from "@/features/compare/compare-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const MAX_URL_INPUT_SLUGS = 12;

export function DynamicCompareView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { selectedSlugs: traySlugs, setSlugs: setTraySlugs, clearAll } = useCompareTray();

  const allProducts = getAllProducts();
  const allCategories = getAllCategories();
  const curatedVsPairs = getCuratedVsPairs();

  const urlModelsParam = searchParams.get("models");

  const rawRequestedSlugs = React.useMemo(() => {
    if (urlModelsParam !== null && urlModelsParam.trim().length > 0) {
      const fromUrl = urlModelsParam
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s.length > 0);
      return [...new Set(fromUrl)].slice(0, MAX_URL_INPUT_SLUGS);
    }
    return traySlugs;
  }, [urlModelsParam, traySlugs]);

  const allRequestedProducts = React.useMemo(
    () => rawRequestedSlugs.map((slug) => getProductBySlug(slug)).filter((p): p is CatalogProduct => p !== undefined),
    [rawRequestedSlugs],
  );

  // Detect distinct categories present in the URL / selection so cross-category mixes are strictly isolated
  const presentCategories = React.useMemo<readonly CategoryDefinition[]>(() => {
    const seen = new Set<CategoryId>();
    const list: CategoryDefinition[] = [];
    for (const product of allRequestedProducts) {
      if (!seen.has(product.category)) {
        seen.add(product.category);
        const cat = getCategoryById(product.category);
        if (cat !== undefined) {
          list.push(cat);
        }
      }
    }
    return list;
  }, [allRequestedProducts]);

  const [selectedCategoryTab, setSelectedCategoryTab] = React.useState<CategoryId | null>(null);
  const [pickerCategoryFilter, setPickerCategoryFilter] = React.useState<CategoryId | "all">("all");
  const [pickerSearch, setPickerSearch] = React.useState("");

  const activeCategoryId: CategoryId = React.useMemo(() => {
    if (selectedCategoryTab !== null && presentCategories.some((cat) => cat.id === selectedCategoryTab)) {
      return selectedCategoryTab;
    }
    return presentCategories[0]?.id ?? "launch-monitor";
  }, [selectedCategoryTab, presentCategories]);

  const activeCategory = React.useMemo(
    () => getCategoryById(activeCategoryId) ?? allCategories[0]!,
    [activeCategoryId, allCategories],
  );

  // Only pass homogeneous products belonging to activeCategory into CompareMatrix
  const activeCategoryProducts = React.useMemo(
    () => allRequestedProducts.filter((product) => product.category === activeCategory.id).slice(0, MAX_COMPARE_MODELS),
    [allRequestedProducts, activeCategory],
  );

  const updateComparedSlugsForActiveCategory = (nextCategorySlugs: readonly string[]) => {
    const cleaned = [...new Set(nextCategorySlugs)].slice(0, MAX_COMPARE_MODELS);
    setTraySlugs(cleaned);
    setSelectedCategoryTab(activeCategory.id);
    if (cleaned.length === 0) {
      router.replace("/compare/");
    } else {
      router.replace(`/compare/?models=${encodeURIComponent(cleaned.join(","))}`);
    }
  };

  const handleAddSlug = (slug: string) => {
    const product = getProductBySlug(slug);
    if (product === undefined) {
      return;
    }
    if (activeCategoryProducts.length === 0) {
      setTraySlugs([slug]);
      setSelectedCategoryTab(product.category);
      router.replace(`/compare/?models=${encodeURIComponent(slug)}`);
      setPickerSearch("");
      return;
    }
    if (
      product.category !== activeCategory.id ||
      activeCategoryProducts.some((p) => p.slug === slug) ||
      activeCategoryProducts.length >= MAX_COMPARE_MODELS
    ) {
      return;
    }
    updateComparedSlugsForActiveCategory([...activeCategoryProducts.map((p) => p.slug), slug]);
    setPickerSearch("");
  };

  const handleRemoveSlug = (slug: string) => {
    const remainingInActive = activeCategoryProducts.filter((p) => p.slug !== slug).map((p) => p.slug);
    updateComparedSlugsForActiveCategory(remainingInActive);
  };

  const handleResetAll = () => {
    clearAll();
    setSelectedCategoryTab(null);
    router.replace("/compare/");
  };

  const candidateProducts = React.useMemo(() => {
    const activeSlugSet = new Set(activeCategoryProducts.map((p) => p.slug));
    const effectiveCategory =
      activeCategoryProducts.length > 0
        ? activeCategory.id
        : pickerCategoryFilter === "all"
          ? null
          : pickerCategoryFilter;

    return allProducts
      .filter((p) => !activeSlugSet.has(p.slug))
      .filter((p) => (effectiveCategory !== null ? p.category === effectiveCategory : true))
      .filter((p) => {
        if (pickerSearch.trim().length === 0) return true;
        const q = pickerSearch.trim().toLowerCase();
        return `${p.brandName} ${p.modelName} ${p.slug}`.toLowerCase().includes(q);
      })
      .slice(0, 12);
  }, [allProducts, activeCategoryProducts, activeCategory, pickerCategoryFilter, pickerSearch]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Clear Action */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
            Side-by-Side Hardware Comparison
          </h1>
          <p className="text-sm text-muted-foreground">
            Compare 2 to 4 models within the same category across room clearance thresholds, verified specs, and 3-year
            ownership cost.
          </p>
        </div>

        {allRequestedProducts.length > 0 && (
          <Button type="button" variant="outline" size="sm" onClick={handleResetAll}>
            <RotateCcwIcon className="size-3.5" />
            <span>Clear selection</span>
          </Button>
        )}
      </div>

      {/* Category Isolation Switcher when URL contains mixed categories */}
      {presentCategories.length > 1 && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs font-medium text-status-warn-fg">
            <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Your link includes multiple categories. Switch category tabs below to compare like-for-like specs:
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {presentCategories.map((cat) => {
              const count = allRequestedProducts.filter((p) => p.category === cat.id).length;
              const isCurrent = cat.id === activeCategory.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryTab(cat.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-card text-foreground hover:border-foreground",
                  )}
                >
                  <CategoryIcon category={cat.id} className="size-3.5" />
                  <span>
                    {cat.pluralName} ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Model Picker Strip (shown whenever < 4 models selected in active category) */}
      {activeCategoryProducts.length < MAX_COMPARE_MODELS && (
        <section
          aria-label="Select models to compare"
          className="flex flex-col gap-3.5 rounded-xl border border-border bg-card p-4"
        >
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ScaleIcon className="size-4 text-brand" aria-hidden="true" />
              <span>
                {activeCategoryProducts.length === 0
                  ? "Select 2 to 4 models in the same category to start comparing"
                  : activeCategoryProducts.length === 1
                    ? `Add at least 1 more ${activeCategory.singularName.toLowerCase()} to compare with ${formatFullModelName(activeCategoryProducts[0]!)}`
                    : `Add up to ${String(MAX_COMPARE_MODELS - activeCategoryProducts.length)} more ${activeCategory.singularName.toLowerCase()}`}
              </span>
            </div>

            <div className="flex h-9 w-full items-center rounded-full border border-input bg-background px-3 sm:w-64">
              <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder={`Search ${activeCategoryProducts.length > 0 ? activeCategory.pluralName.toLowerCase() : "models"}...`}
                aria-label="Search models to add to comparison"
                className="w-full bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
              />
            </div>
          </div>

          {activeCategoryProducts.length === 0 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setPickerCategoryFilter("all")}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                  pickerCategoryFilter === "all"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-secondary/50 text-muted-foreground hover:text-foreground",
                )}
              >
                All Categories
              </button>
              {allCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setPickerCategoryFilter(cat.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    pickerCategoryFilter === cat.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-secondary/50 text-muted-foreground hover:text-foreground",
                  )}
                >
                  <CategoryIcon category={cat.id} className="size-3.5" />
                  <span>{cat.pluralName}</span>
                </button>
              ))}
            </div>
          )}

          {candidateProducts.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {candidateProducts.map((candidate) => (
                <button
                  key={candidate.slug}
                  type="button"
                  onClick={() => handleAddSlug(candidate.slug)}
                  className="inline-flex items-center gap-2 rounded-full border border-input bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground hover:bg-secondary/50"
                >
                  <PlusIcon className="size-3.5 text-brand" aria-hidden="true" />
                  <span>{formatFullModelName(candidate)}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {formatProductPriceDisplay(candidate, { compact: true })}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              No additional matching {activeCategory.pluralName.toLowerCase()} found in the current catalog snapshot.
            </p>
          )}
        </section>
      )}

      {/* Comparison Matrix (strictly homogeneous activeCategoryProducts) */}
      {activeCategoryProducts.length >= 1 ? (
        <CompareMatrix products={activeCategoryProducts} category={activeCategory} onRemoveProduct={handleRemoveSlug} />
      ) : (
        /* Empty Guided Starter State */
        <div className="flex flex-col gap-6">
          {curatedVsPairs.length > 0 && (
            <section aria-labelledby="popular-matchups-heading" className="flex flex-col gap-3">
              <h2 id="popular-matchups-heading" className="font-heading text-lg font-semibold text-foreground">
                Popular Head-to-Head Matchups
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {curatedVsPairs.map((pair) => (
                  <Link
                    key={pair.slug}
                    href={`/vs/${pair.slug}/`}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/40"
                  >
                    <span className="text-sm font-medium text-foreground group-hover:underline">{pair.headline}</span>
                    <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="browse-categories-compare" className="flex flex-col gap-3">
            <h2 id="browse-categories-compare" className="font-heading text-base font-semibold text-foreground">
              Browse by Hardware Category
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {allCategories.map((cat) => (
                <Link
                  key={cat.id}
                  href={getCategoryHref(cat)}
                  className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/40"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
                      <CategoryIcon category={cat.id} className="size-4.5" />
                    </span>
                    <span className="font-medium text-foreground">{cat.pluralName}</span>
                  </div>
                  <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
