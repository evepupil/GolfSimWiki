"use client";

import Link from "next/link";
import { AlertTriangleIcon, CheckIcon, XCircleIcon } from "lucide-react";
import { formatParameterValue, type CatalogProduct, type CategoryDefinition } from "@golfsim/catalog";
import type { ProductRoomFitResult } from "@golfsim/sim-core";
import { getAllProducts, getSoftwareCompatibility } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { ProductThumbnail } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getProductHref } from "@/components/catalog/catalog-links";
import { summarizeRoomEliminationReason } from "@/components/catalog/product-card";
import { analyzeVendorAnnualFee, formatProductPriceDisplay } from "@/components/catalog/vendor-fee-summary";
import { useCompareTray } from "@/features/compare/compare-store";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

export interface ProductTableViewProps {
  readonly products: readonly CatalogProduct[];
  readonly category: CategoryDefinition;
  readonly visibleParamKeys: readonly string[];
  readonly roomFilterEnabled: boolean;
  readonly roomFitBySlug: ReadonlyMap<string, ProductRoomFitResult>;
}

export function ProductTableView({
  products,
  category,
  visibleParamKeys,
  roomFilterEnabled,
  roomFitBySlug,
}: ProductTableViewProps) {
  const { unitSystem } = useUnitSystem();
  const { isSelected, isFull, toggleSlug } = useCompareTray();

  const softwareCompatibility = getSoftwareCompatibility();
  const allProducts = getAllProducts();

  const paramByKey = new Map(category.parameters.map((p) => [p.key, p]));
  const visibleParams = visibleParamKeys
    .map((k) => paramByKey.get(k))
    .filter((p): p is NonNullable<typeof p> => p !== undefined);

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card">
      <table className="w-full min-w-[720px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-secondary/40 text-xs font-semibold text-muted-foreground">
            <th className="w-11 px-3.5 py-3 text-center">Cmp</th>
            <th className="min-w-[230px] px-3 py-3">Model</th>
            {roomFilterEnabled && <th className="min-w-[160px] px-3 py-3">My Room Fit</th>}
            {visibleParams.map((param) => (
              <th key={param.key} className="px-3 py-3 whitespace-nowrap">
                {param.label}
              </th>
            ))}
            <th className="px-4 py-3 text-right whitespace-nowrap">
              {category.id === "software" ? "License" : "MSRP"}
            </th>
            {category.id === "launch-monitor" && <th className="px-4 py-3 text-right whitespace-nowrap">Vendor Fee</th>}
          </tr>
        </thead>

        <tbody className="divide-y divide-border">
          {products.map((product) => {
            const href = getProductHref(product, [category]);
            const fullName = formatFullModelName(product);
            const inCompare = isSelected(product.slug);
            const compareDisabled = !inCompare && isFull;
            const roomFit = roomFitBySlug.get(product.slug);
            const isEliminated = roomFilterEnabled && roomFit !== undefined && !roomFit.fits;
            const priceLabel = formatProductPriceDisplay(product, { compact: true });
            const feeAnalysis =
              category.id === "launch-monitor"
                ? analyzeVendorAnnualFee(product, softwareCompatibility, allProducts)
                : null;

            return (
              <tr
                key={product.slug}
                className={cn("h-[72px] transition-colors hover:bg-secondary/45", isEliminated && "opacity-70")}
              >
                <td className="px-3.5 text-center align-middle">
                  <Checkbox
                    checked={inCompare}
                    disabled={compareDisabled}
                    onCheckedChange={() => toggleSlug(product.slug)}
                    aria-label={`Compare ${fullName}`}
                  />
                </td>

                <td className="px-3 align-middle">
                  <div className="flex items-center gap-3">
                    <Link href={href} className="shrink-0" tabIndex={-1} aria-hidden="true">
                      <ProductThumbnail
                        product={product}
                        className="size-12 rounded-md border border-border"
                        imgClassName="p-1"
                        wireframeClassName="p-1.5"
                      />
                    </Link>
                    <div className="min-w-0">
                      <Link
                        href={href}
                        className="line-clamp-2 text-[15px] leading-5 font-medium text-foreground hover:underline"
                      >
                        {fullName}
                      </Link>
                      {product.availability !== "current" && (
                        <span className="text-xs text-muted-foreground capitalize">{product.availability}</span>
                      )}
                    </div>
                  </div>
                </td>

                {roomFilterEnabled && (
                  <td className="px-3 align-middle">
                    {roomFit === undefined ? (
                      <span className="text-xs text-muted-foreground">—</span>
                    ) : !roomFit.fits ? (
                      <Badge variant="muted" className="max-w-[200px] truncate">
                        <XCircleIcon className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{summarizeRoomEliminationReason(roomFit)}</span>
                      </Badge>
                    ) : roomFit.status === "warn" ? (
                      <Badge variant="warn" className="max-w-[200px] truncate">
                        <AlertTriangleIcon className="shrink-0" aria-hidden="true" />
                        <span className="truncate">{summarizeRoomEliminationReason(roomFit)}</span>
                      </Badge>
                    ) : (
                      <Badge variant="safe">
                        <CheckIcon aria-hidden="true" />
                        Fits
                      </Badge>
                    )}
                  </td>
                )}

                {visibleParams.map((param) => {
                  const rec = product.parameters[param.key];
                  const formatted = rec !== undefined ? formatParameterValue(param, rec, unitSystem) : "Not disclosed";
                  return (
                    <td key={param.key} className="px-3 align-middle text-sm text-foreground tabular-nums">
                      <span className={cn(rec?.status !== "present" && "text-xs text-muted-foreground")}>
                        {formatted}
                      </span>
                    </td>
                  );
                })}

                <td className="px-4 text-right align-middle font-semibold text-foreground tabular-nums whitespace-nowrap">
                  {priceLabel}
                </td>

                {category.id === "launch-monitor" && feeAnalysis !== null && (
                  <td className="px-4 text-right align-middle text-xs tabular-nums whitespace-nowrap">
                    {feeAnalysis.isTrulyZeroVendorFee ? (
                      <span className="font-medium text-status-safe-fg">$0/yr</span>
                    ) : (
                      <span className="font-medium text-status-warn-fg">{feeAnalysis.badgeLabel}</span>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
