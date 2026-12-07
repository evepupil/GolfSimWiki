"use client";

import Link from "next/link";
import { AlertTriangleIcon, ArrowRightIcon, CheckIcon, SparklesIcon } from "lucide-react";
import {
  computeGenerationDiff,
  formatParameterValue,
  formatUsd,
  type CatalogProduct,
  type CategoryDefinition,
} from "@golfsim/catalog";
import { useUnitSystem } from "@/lib/unit-context";
import { formatFullModelName, getProductHref } from "@/components/catalog/catalog-links";
import { Badge } from "@/components/ui/badge";

export interface GenerationDiffCardProps {
  readonly product: CatalogProduct;
  readonly predecessor: CatalogProduct | undefined;
  readonly successor: CatalogProduct | undefined;
  readonly category: CategoryDefinition;
}

export function GenerationDiffCard({ product, predecessor, successor, category }: GenerationDiffCardProps) {
  const { unitSystem } = useUnitSystem();

  const diff = predecessor !== undefined ? computeGenerationDiff(product, predecessor, category) : null;
  const paramMap = new Map(category.parameters.map((p) => [p.key, p]));

  if (diff === null && successor === undefined) {
    return null;
  }

  return (
    <div className="flex flex-col gap-4">
      {successor !== undefined && (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-optics-stroke/40 bg-optics-bg p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5 text-sm text-optics-fg">
            <SparklesIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Succeeded by newer generation: <strong className="font-semibold">{formatFullModelName(successor)}</strong>
            </span>
          </div>
          <Link
            href={getProductHref(successor, [category])}
            className="inline-flex items-center gap-1 text-sm font-semibold text-optics-fg underline-offset-3 hover:underline"
          >
            View {successor.modelName}
            <ArrowRightIcon className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {diff !== null && predecessor !== undefined && (
        <section
          aria-labelledby="generation-diff-heading"
          className="overflow-hidden rounded-lg border border-border bg-card"
        >
          <div className="flex flex-col justify-between gap-2 border-b border-border bg-secondary/35 px-5 py-3.5 sm:flex-row sm:items-center">
            <div>
              <h2 id="generation-diff-heading" className="font-heading text-base leading-6 font-semibold">
                Generation Upgrade vs.{" "}
                <Link
                  href={getProductHref(predecessor, [category])}
                  className="underline decoration-border underline-offset-3 hover:decoration-foreground"
                >
                  {formatFullModelName(predecessor)}
                </Link>
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
              {diff.msrpDeltaUsd !== null && (
                <Badge variant="outline">
                  MSRP:{" "}
                  {diff.msrpDeltaUsd === 0
                    ? "Unchanged"
                    : `${diff.msrpDeltaUsd > 0 ? "+" : ""}${formatUsd(diff.msrpDeltaUsd)}`}
                </Badge>
              )}
              {diff.baseVendorAnnualDeltaUsd !== 0 && (
                <Badge variant={diff.baseVendorAnnualDeltaUsd < 0 ? "safe" : "warn"}>
                  Annual Fee: {diff.baseVendorAnnualDeltaUsd > 0 ? "+" : ""}
                  {formatUsd(diff.baseVendorAnnualDeltaUsd)}/yr
                </Badge>
              )}
            </div>
          </div>

          {diff.parameterChanges.length === 0 ? (
            <p className="px-5 py-4 text-sm text-muted-foreground">
              Core tracked specifications match {formatFullModelName(predecessor)}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-secondary/20 text-xs font-medium text-muted-foreground">
                    <th className="px-5 py-2.5">Specification</th>
                    <th className="px-4 py-2.5">{predecessor.modelName}</th>
                    <th className="px-4 py-2.5">{product.modelName}</th>
                    <th className="px-5 py-2.5 text-right">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {diff.parameterChanges.map((change) => {
                    const paramDef = paramMap.get(change.key);
                    const prevRec = predecessor.parameters[change.key];
                    const currRec = product.parameters[change.key];
                    const prevText =
                      paramDef !== undefined && prevRec !== undefined
                        ? formatParameterValue(paramDef, prevRec, unitSystem)
                        : change.previousFormatted;
                    const currText =
                      paramDef !== undefined && currRec !== undefined
                        ? formatParameterValue(paramDef, currRec, unitSystem)
                        : change.currentFormatted;

                    return (
                      <tr key={change.key} className="hover:bg-secondary/20">
                        <td className="px-5 py-3 font-medium text-foreground">{change.label}</td>
                        <td className="px-4 py-3 text-muted-foreground tabular-nums">{prevText}</td>
                        <td className="px-4 py-3 font-medium text-foreground tabular-nums">{currText}</td>
                        <td className="px-5 py-3 text-right">
                          {change.direction === "improved" ? (
                            <Badge variant="safe">
                              <CheckIcon aria-hidden="true" />
                              Improved
                            </Badge>
                          ) : change.direction === "regressed" ? (
                            <Badge variant="warn">
                              <AlertTriangleIcon aria-hidden="true" />
                              Trade-off
                            </Badge>
                          ) : (
                            <Badge variant="secondary">Updated</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
