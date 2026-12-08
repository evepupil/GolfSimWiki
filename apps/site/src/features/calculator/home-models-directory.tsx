"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { formatUsd, type CatalogProduct, type CategoryDefinition, type CategoryId } from "@golfsim/catalog";
import { formatProductDisplayName } from "@golfsim/sim-core";
import { cn } from "@/lib/utils";
import { handleRovingGroupKeyDown } from "./keyboard-group-nav";

export interface DirectoryCategoryGroup {
  readonly category: CategoryDefinition;
  readonly products: readonly CatalogProduct[];
}

export interface HomeModelsDirectoryProps {
  readonly groups: readonly DirectoryCategoryGroup[];
}

function formatCompactDirectoryPrice(product: CatalogProduct): string {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return "Free";
    }
    if (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0) {
      return `${formatUsd(product.softwareAnnualUsd)}/yr`;
    }
    if (product.softwareLifetimeUsd !== undefined && product.softwareLifetimeUsd !== null) {
      return formatUsd(product.softwareLifetimeUsd);
    }
  }
  return product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "TBD";
}

/**
 * Full-catalog tabbed model index.
 * Every category panel and every product <Link> remains permanently mounted in the DOM
 * (toggled purely via CSS display classes) so static HTML crawlers index 100% of product URLs.
 */
export function HomeModelsDirectory({ groups }: HomeModelsDirectoryProps) {
  const defaultCategoryId: CategoryId = groups[0]?.category.id ?? "launch-monitor";
  const [activeCategoryId, setActiveCategoryId] = useState<CategoryId>(defaultCategoryId);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const totalModels = groups.reduce((sum, group) => sum + group.products.length, 0);

  return (
    <section
      aria-labelledby="all-models-directory-heading"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="all-models-directory-heading" className="text-xl leading-7 font-semibold text-foreground">
          All Models Directory
        </h2>
        <span className="text-xs text-muted-foreground tabular-nums">
          {totalModels} verified {totalModels === 1 ? "model" : "models"} across {groups.length} categories
        </span>
      </div>

      {/* Category Filter Tabs */}
      <div
        role="tablist"
        aria-label="Hardware and software categories"
        className="flex flex-wrap items-center gap-1.5 border-b border-border pb-3"
      >
        {groups.map(({ category, products }, index) => {
          const isSelected = activeCategoryId === category.id;
          return (
            <button
              key={category.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={`dir-tab-${category.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              aria-controls={`dir-panel-${category.id}`}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveCategoryId(category.id)}
              onKeyDown={(event) =>
                handleRovingGroupKeyDown(event, groups, index, tabRefs.current, (nextGroup) =>
                  setActiveCategoryId(nextGroup.category.id),
                )
              }
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors duration-150",
                isSelected
                  ? "border-foreground bg-foreground font-semibold text-background shadow-2xs"
                  : "border-input bg-card text-muted-foreground hover:border-foreground hover:text-foreground",
              )}
            >
              <span>{category.name}</span>
              <span className={cn("tabular-nums", isSelected ? "text-background/80" : "text-muted-foreground")}>
                ({products.length})
              </span>
            </button>
          );
        })}
      </div>

      {/* All Category Panels Rendered Permanently in DOM for Search Engine Indexing */}
      {groups.map(({ category, products }) => {
        const isActive = activeCategoryId === category.id;
        return (
          <div
            key={category.id}
            id={`dir-panel-${category.id}`}
            role="tabpanel"
            aria-labelledby={`dir-tab-${category.id}`}
            className={cn(isActive ? "block" : "hidden")}
          >
            {products.length === 0 ? (
              <div className="py-4 text-xs text-muted-foreground">
                Browse{" "}
                <Link href={`/${category.routeSlug}/`} className="font-medium text-foreground underline">
                  {category.name}
                </Link>
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                {products.map((product) => (
                  <li key={product.slug}>
                    <Link
                      href={`/${category.routeSlug}/${product.slug}/`}
                      className="group flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors hover:bg-muted/60"
                    >
                      <span className="truncate font-medium text-foreground group-hover:underline">
                        {formatProductDisplayName(product)}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {formatCompactDirectoryPrice(product)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
