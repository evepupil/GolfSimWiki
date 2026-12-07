"use client";

import * as React from "react";
import Link from "next/link";
import { SearchIcon } from "lucide-react";
import {
  formatLength,
  formatUsd,
  formatWeight,
  type CatalogProduct,
  type CategoryDefinition,
  type CategoryId,
  type ParameterDefinition,
  type UnitSystem,
} from "@golfsim/catalog";
import { useUnitSystem } from "@/lib/unit-context";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { getCategoryHref } from "@/components/catalog/catalog-links";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

function formatScalarStat(val: number, paramDef: ParameterDefinition, unitSystem: UnitSystem): string {
  switch (paramDef.unit) {
    case "mm":
      return formatLength(Math.max(0, Math.round(val)), unitSystem);
    case "g":
      return formatWeight(Math.max(0, Math.round(val)), unitSystem);
    case "usd":
      return formatUsd(val);
    case "lumens":
      return `${Math.round(val).toLocaleString("en-US")} lumens`;
    case "ratio":
      return `${val.toFixed(2)}:1`;
    case "hours":
      return `${(Math.round(val * 10) / 10).toString()} hrs`;
    case "year":
      return String(Math.round(val));
    case "db":
      return `${(Math.round(val * 10) / 10).toString()} dB`;
    case "count":
    case null:
      return Math.round(val).toLocaleString("en-US");
  }
}

function computeParameterDistribution(
  products: readonly CatalogProduct[],
  categoryId: CategoryId,
  paramDef: ParameterDefinition,
  unitSystem: UnitSystem,
): string | null {
  const catProducts = products.filter((p) => p.category === categoryId);
  if (catProducts.length === 0) {
    return null;
  }

  if (paramDef.type === "number") {
    const nums: number[] = [];
    for (const p of catProducts) {
      const rec = p.parameters[paramDef.key];
      if (rec?.status === "present" && typeof rec.value === "number" && Number.isFinite(rec.value)) {
        nums.push(rec.value);
      }
    }
    if (nums.length === 0) {
      return null;
    }
    nums.sort((a, b) => a - b);
    const min = nums[0]!;
    const max = nums[nums.length - 1]!;
    const median = nums[Math.floor(nums.length / 2)]!;
    if (min === max) {
      return `Indexed value: ${formatScalarStat(min, paramDef, unitSystem)} (${String(nums.length)} ${nums.length === 1 ? "model" : "models"})`;
    }
    return `Range: ${formatScalarStat(min, paramDef, unitSystem)} – ${formatScalarStat(max, paramDef, unitSystem)} · Median: ${formatScalarStat(median, paramDef, unitSystem)} (${String(nums.length)} models)`;
  }

  if (paramDef.type === "boolean") {
    let yes = 0;
    let total = 0;
    for (const p of catProducts) {
      const rec = p.parameters[paramDef.key];
      if (rec?.status === "present" && typeof rec.value === "boolean") {
        total += 1;
        if (rec.value) yes += 1;
      }
    }
    if (total === 0) return null;
    return `${String(yes)} of ${String(total)} verified models support this`;
  }

  return null;
}

const CORE_PLANNING_CONCEPTS: readonly {
  readonly id: string;
  readonly term: string;
  readonly summary: string;
}[] = [
  {
    id: "effective-ceiling",
    term: "Effective Ceiling Height",
    summary:
      "Finished floor-to-ceiling height minus hitting mat total thickness. A 2-inch shock-absorbing hitting mat inside a 9' 0\" garage leaves 8' 10\" of net swing height.",
  },
  {
    id: "hitting-offset",
    term: "Lateral Hitting Offset",
    summary:
      "Horizontal shift of the tee position away from the room centerline in narrow (< 13 ft) bays so a right- or left-handed golfer's driver backswing clears the rear-side wall.",
  },
  {
    id: "three-year-tco",
    term: "3-Year True Cost of Ownership (3-Year TCO)",
    summary:
      "Combined hardware MSRP, mandatory one-time vendor third-party unlock packages, three years of compulsory vendor connector tiers, and three years of golf course software licensing.",
  },
  {
    id: "measured-vs-calculated",
    term: "Measured vs. Calculated Metrics",
    summary:
      "Measured metrics are directly captured by high-speed optical cameras or Doppler radar antennas at impact; calculated metrics are derived algorithmically from ball flight or club speed assumptions.",
  },
];

export interface GlossaryClientProps {
  readonly categories: readonly CategoryDefinition[];
  readonly products: readonly CatalogProduct[];
}

export function GlossaryClient({ categories, products }: GlossaryClientProps) {
  const { unitSystem } = useUnitSystem();
  const [selectedCategory, setSelectedCategory] = React.useState<CategoryId | "all">("all");
  const [query, setQuery] = React.useState("");

  const normalizedQuery = query.trim().toLowerCase();

  const visibleConcepts = React.useMemo(() => {
    if (selectedCategory !== "all") {
      return [];
    }
    if (normalizedQuery === "") {
      return CORE_PLANNING_CONCEPTS;
    }
    return CORE_PLANNING_CONCEPTS.filter(
      (c) => c.term.toLowerCase().includes(normalizedQuery) || c.summary.toLowerCase().includes(normalizedQuery),
    );
  }, [selectedCategory, normalizedQuery]);

  return (
    <div className="flex flex-col gap-6">
      {/* Category & Keyword Filter Bar */}
      <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              selectedCategory === "all"
                ? "border-primary bg-primary font-semibold text-primary-foreground"
                : "border-input bg-card text-foreground hover:border-foreground",
            )}
          >
            All Categories
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                selectedCategory === cat.id
                  ? "border-primary bg-primary font-semibold text-primary-foreground"
                  : "border-input bg-card text-foreground hover:border-foreground",
              )}
            >
              <CategoryIcon category={cat.id} className="size-3.5" />
              <span>{cat.pluralName}</span>
            </button>
          ))}
        </div>

        <div className="flex h-9 w-full items-center rounded-full border border-input bg-background px-3 sm:w-64">
          <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter terms..."
            aria-label="Filter glossary terms"
            className="w-full bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
      </div>

      {/* Core Room Geometry & TCO Concepts */}
      {visibleConcepts.length > 0 && (
        <section aria-labelledby="core-concepts-heading" className="flex flex-col gap-3">
          <h2 id="core-concepts-heading" className="font-heading text-lg font-semibold text-foreground">
            Room Geometry &amp; Ownership Concepts
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {visibleConcepts.map((concept) => (
              <div key={concept.id} className="rounded-xl border border-border bg-card p-5">
                <h3 className="font-heading text-base font-semibold text-foreground">{concept.term}</h3>
                <p className="mt-1.5 text-base leading-[26px] text-muted-foreground">{concept.summary}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Per-Category Specification Definitions & Distributions */}
      {categories
        .filter((cat) => selectedCategory === "all" || cat.id === selectedCategory)
        .map((category) => {
          const matchingParams = category.parameters.filter((param) => {
            if (normalizedQuery === "") return true;
            return (
              param.label.toLowerCase().includes(normalizedQuery) ||
              param.description.toLowerCase().includes(normalizedQuery) ||
              param.key.toLowerCase().includes(normalizedQuery)
            );
          });

          if (matchingParams.length === 0) {
            return null;
          }

          return (
            <section
              key={category.id}
              aria-labelledby={`glossary-cat-${category.id}`}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <div className="flex items-center justify-between gap-3 border-b border-border bg-secondary/35 px-5 py-3.5">
                <div className="flex items-center gap-2.5">
                  <CategoryIcon category={category.id} className="size-4.5 text-brand" />
                  <h2 id={`glossary-cat-${category.id}`} className="font-heading text-lg font-semibold text-foreground">
                    {category.pluralName}
                  </h2>
                </div>
                <Link
                  href={getCategoryHref(category)}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                >
                  Browse {category.pluralName} →
                </Link>
              </div>

              <dl className="divide-y divide-border">
                {matchingParams.map((param) => {
                  const distribution = computeParameterDistribution(products, category.id, param, unitSystem);
                  return (
                    <div key={param.key} className="flex flex-col gap-1.5 px-5 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <dt className="font-heading text-base font-semibold text-foreground">{param.label}</dt>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {param.supportsMeasurementMethod === true && (
                            <Badge variant="measured">Measured / Calculated Tracked</Badge>
                          )}
                          {param.preferredDirection !== undefined && (
                            <Badge variant="outline" className="text-[11px]">
                              {param.preferredDirection === "higher" ? "Higher is better" : "Lower fits tighter rooms"}
                            </Badge>
                          )}
                          {param.options !== undefined && param.options.length > 0 && (
                            <Badge variant="secondary" className="text-[11px]">
                              {String(param.options.length)} options
                            </Badge>
                          )}
                        </div>
                      </div>

                      <dd className="text-base leading-[26px] text-muted-foreground">{param.description}</dd>

                      {distribution !== null && (
                        <div className="mt-1 text-xs font-medium text-foreground tabular-nums">{distribution}</div>
                      )}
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
