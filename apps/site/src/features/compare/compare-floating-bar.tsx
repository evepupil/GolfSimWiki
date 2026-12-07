"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangleIcon, ArrowRightIcon, ScaleIcon, XIcon } from "lucide-react";
import { getCategoryById, getProductBySlug } from "@/lib/catalog-data";
import { formatFullModelName } from "@/components/catalog/catalog-links";
import { MAX_COMPARE_MODELS, useCompareTray } from "@/features/compare/compare-store";
import { Button } from "@/components/ui/button";

export function CompareFloatingBar() {
  const pathname = usePathname();
  const {
    selectedSlugs,
    activeCategory,
    categoryConflict,
    switchCategoryAndSelect,
    dismissConflict,
    removeSlug,
    clearAll,
  } = useCompareTray();

  if (selectedSlugs.length === 0 || pathname.startsWith("/compare")) {
    return null;
  }

  const resolvedProducts = selectedSlugs
    .map((slug) => getProductBySlug(slug))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);

  if (resolvedProducts.length === 0) {
    return null;
  }

  const categoryDef = activeCategory !== null ? getCategoryById(activeCategory) : undefined;
  const conflictProduct = categoryConflict !== null ? getProductBySlug(categoryConflict.attemptedSlug) : undefined;
  const conflictCategoryDef =
    categoryConflict !== null ? getCategoryById(categoryConflict.attemptedCategory) : undefined;

  const compareHref = `/compare/?models=${encodeURIComponent(resolvedProducts.map((p) => p.slug).join(","))}`;

  return (
    <div
      role="region"
      aria-label="Comparison tray"
      className="fixed inset-x-0 bottom-4 z-40 mx-auto w-full max-w-[920px] px-4"
    >
      <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-popover/95 p-3.5 shadow-float backdrop-blur-md">
        {categoryConflict !== null && conflictProduct !== undefined && (
          <div className="flex flex-col justify-between gap-2 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg px-3 py-2 text-xs text-status-warn-fg sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Comparisons only group models in the same category ({categoryDef?.pluralName ?? "current category"}).
                Switch tray to <strong>{formatFullModelName(conflictProduct)}</strong>?
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => switchCategoryAndSelect(conflictProduct.slug)}
              >
                Switch to {conflictCategoryDef?.pluralName ?? "New Category"}
              </Button>
              <Button type="button" variant="ghost" size="xs" onClick={dismissConflict}>
                Keep Current
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground tabular-nums">
              <ScaleIcon className="size-4 text-brand" aria-hidden="true" />
              <span>
                {categoryDef !== undefined ? `Compare ${categoryDef.pluralName}` : "Compare"} (
                {String(resolvedProducts.length)}/{String(MAX_COMPARE_MODELS)})
              </span>
            </span>

            {resolvedProducts.map((product) => (
              <span
                key={product.slug}
                className="inline-flex max-w-[180px] items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground"
              >
                <span className="truncate">{formatFullModelName(product)}</span>
                <button
                  type="button"
                  onClick={() => removeSlug(product.slug)}
                  aria-label={`Remove ${formatFullModelName(product)}`}
                  className="shrink-0 rounded-full p-0.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <XIcon className="size-3" />
                </button>
              </span>
            ))}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={clearAll}>
              Clear
            </Button>
            <Button asChild variant="brand" size="sm" className="rounded-full px-4">
              <Link href={compareHref}>
                <span>{resolvedProducts.length >= 2 ? "Compare Now" : "Pick 2nd Model"}</span>
                <ArrowRightIcon className="size-3.5" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
