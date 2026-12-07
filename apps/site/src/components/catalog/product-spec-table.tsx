"use client";

import * as React from "react";
import { InfoIcon } from "lucide-react";
import {
  computeParameterPercentile,
  formatMissingReason,
  formatParameterValue,
  type CatalogProduct,
  type CategoryDefinition,
  type ParameterDefinition,
  type ParameterValueRecord,
} from "@golfsim/catalog";
import { useUnitSystem } from "@/lib/unit-context";
import { SourceCitationPopover } from "@/components/catalog/source-citation-popover";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface ProductSpecTableProps {
  readonly product: CatalogProduct;
  readonly category: CategoryDefinition;
  readonly categoryProducts: readonly CatalogProduct[];
}

function formatValueWithoutDuplicateMethod(
  paramDef: ParameterDefinition,
  record: Extract<ParameterValueRecord, { readonly status: "present" }>,
  unitSystem: "imperial" | "metric",
): string {
  if (paramDef.supportsMeasurementMethod === true && record.method !== undefined) {
    const stripped: ParameterValueRecord = {
      status: "present",
      value: record.value,
      source: record.source,
      ...(record.rawText !== undefined ? { rawText: record.rawText } : {}),
    };
    return formatParameterValue(paramDef, stripped, unitSystem);
  }
  return formatParameterValue(paramDef, record, unitSystem);
}

export function ProductSpecTable({ product, category, categoryProducts }: ProductSpecTableProps) {
  const { unitSystem } = useUnitSystem();

  // Assign deterministic sequential citation numbers across all present parameter sources on the page
  const citationIndexByParamKey = React.useMemo(() => {
    const map = new Map<string, number>();
    let counter = 1;
    for (const group of category.groups) {
      for (const param of category.parameters) {
        if (param.group !== group.key) {
          continue;
        }
        const rec = product.parameters[param.key];
        if (rec?.status === "present") {
          map.set(param.key, counter);
          counter += 1;
        }
      }
    }
    return map;
  }, [category, product.parameters]);

  return (
    <div className="flex flex-col gap-6">
      {category.groups.map((group) => {
        const groupParams = category.parameters.filter((param) => param.group === group.key);
        if (groupParams.length === 0) {
          return null;
        }

        return (
          <section
            key={group.key}
            aria-labelledby={`spec-group-${group.key}`}
            className="overflow-hidden rounded-lg border border-border bg-card"
          >
            <div className="border-b border-border bg-secondary/35 px-5 py-3.5">
              <h2
                id={`spec-group-${group.key}`}
                className="font-heading text-base leading-6 font-semibold text-foreground"
              >
                {group.label}
              </h2>
            </div>

            <dl className="divide-y divide-border">
              {groupParams.map((paramDef) => {
                const record = product.parameters[paramDef.key];
                const citationNum = citationIndexByParamKey.get(paramDef.key);
                const percentile =
                  paramDef.type === "number"
                    ? computeParameterPercentile(
                        categoryProducts,
                        product.slug,
                        paramDef.key,
                        paramDef.preferredDirection ?? "higher",
                      )
                    : null;

                return (
                  <div
                    key={paramDef.key}
                    className="grid grid-cols-1 gap-2 px-5 py-3.5 transition-colors hover:bg-secondary/25 sm:grid-cols-[220px_1fr] sm:items-start sm:gap-4"
                  >
                    {/* Parameter Label with Dotted Underline & Tooltip */}
                    <dt className="flex items-center gap-1.5 text-[15px] leading-[22px] text-muted-foreground">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 text-left decoration-muted-foreground/60 decoration-dotted underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
                          >
                            <span className="underline decoration-muted-foreground/55 decoration-dotted underline-offset-4">
                              {paramDef.label}
                            </span>
                            <InfoIcon className="size-3.5 shrink-0 opacity-60" aria-hidden="true" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="top" align="start" className="max-w-xs leading-4">
                          {paramDef.description}
                        </TooltipContent>
                      </Tooltip>
                    </dt>

                    {/* Parameter Value, Measurement Method Badge, Citation & Percentile Bar */}
                    <dd className="flex flex-col gap-1.5">
                      {record === undefined ? (
                        <span className="text-[15px] leading-[22px] text-muted-foreground">
                          {formatMissingReason("not_disclosed")}
                        </span>
                      ) : record.status === "missing" ? (
                        <div className="flex flex-wrap items-center gap-2">
                          {record.reason === "conflicting" ? (
                            <SourceCitationPopover
                              isConflict
                              sources={record.sources ?? []}
                              conflictNote={record.note}
                              title={paramDef.label}
                            />
                          ) : (
                            <span className="text-[15px] leading-[22px] text-muted-foreground">
                              {formatMissingReason(record.reason)}
                              {record.note !== undefined && record.note.trim().length > 0 ? ` (${record.note})` : ""}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] leading-[22px] font-medium text-foreground tabular-nums">
                              {formatValueWithoutDuplicateMethod(paramDef, record, unitSystem)}
                            </span>

                            {record.method === "measured" && <Badge variant="measured">MEASURED</Badge>}
                            {record.method === "calculated" && <Badge variant="calculated">CALCULATED</Badge>}
                            {record.method === "unsupported" && (
                              <Badge variant="muted" className="px-2 py-0.5 text-[11px] leading-[14px] uppercase">
                                UNSUPPORTED
                              </Badge>
                            )}

                            <SourceCitationPopover
                              sources={[record.source]}
                              indexLabel={citationNum}
                              title={paramDef.label}
                              rawText={record.rawText}
                            />
                          </div>
                        </div>
                      )}

                      {percentile !== null && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
                          <div
                            className="relative h-1.5 w-36 overflow-hidden rounded-full bg-secondary"
                            aria-hidden="true"
                          >
                            <div
                              className="h-full rounded-full bg-brand"
                              style={{ width: `${String(Math.max(6, Math.min(100, percentile.percentile)))}%` }}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground tabular-nums">{percentile.summaryText}</span>
                        </div>
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
