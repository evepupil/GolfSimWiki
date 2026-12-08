"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Info, Wrench, X } from "lucide-react";
import type { CatalogBundle, CatalogProduct, UnitSystem } from "@golfsim/catalog";
import { formatNonZeroOffsetByUnit, formatProductDisplayName, type RoomRescueSuggestion } from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBlueprintSmallLength } from "@/components/blueprint";
import { cn } from "@/lib/utils";

export interface RoomRescuePanelProps {
  readonly rescues: readonly RoomRescueSuggestion[];
  readonly appliedAccessory: CatalogProduct | null;
  readonly openerSolvedByAccessory: boolean;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
  readonly onApplyRescue: (rescue: RoomRescueSuggestion) => void;
  readonly onClearAccessory: () => void;
  readonly className?: string | undefined;
}

function getRescueBadgeText(rescue: RoomRescueSuggestion, unitSystem: UnitSystem): string {
  if (rescue.targetConstraint === "lateral" && rescue.recoveredMm > 0) {
    return `${formatNonZeroOffsetByUnit(rescue.recoveredMm, unitSystem)} offset`;
  }
  if (rescue.recoveredMm > 0) {
    const decimals = rescue.targetConstraint === "ceiling" ? 1 : 0;
    const gain = `+${formatBlueprintSmallLength(rescue.recoveredMm, unitSystem, decimals)}`;
    return rescue.resolvesIssue ? `${gain} · Resolves` : gain;
  }
  return "Advised";
}

function resolveProductHref(bundle: CatalogBundle, slug: string): string | null {
  const product = bundle.products.find((item) => item.slug === slug);
  if (!product) {
    return null;
  }
  const routeSlug = bundle.categories.find((cat) => cat.id === product.category)?.routeSlug ?? product.category;
  return `/${routeSlug}/${product.slug}/`;
}

/**
 * Displays benefit-ranked room rescue suggestions with 1-click parameter/gear apply actions
 * and an undoable strip when a wall-mount jackshaft accessory resolves an overhead opener.
 */
export function RoomRescuePanel({
  rescues,
  appliedAccessory,
  openerSolvedByAccessory,
  bundle,
  unitSystem,
  onApplyRescue,
  onClearAccessory,
  className,
}: RoomRescuePanelProps) {
  const [showAllMobile, setShowAllMobile] = useState<boolean>(false);

  if (rescues.length === 0 && !openerSolvedByAccessory) {
    return null;
  }

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      {openerSolvedByAccessory && appliedAccessory !== null && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-safe-stroke/45 bg-status-safe-bg px-3.5 py-2.5 text-xs text-status-safe-fg"
        >
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium">
              Opener resolved with {formatProductDisplayName(appliedAccessory)}
            </span>
          </div>
          <Button
            variant="ghost"
            size="xs"
            onClick={onClearAccessory}
            className="text-status-safe-fg hover:bg-status-safe-fg/10 hover:text-status-safe-fg"
          >
            <X className="size-3" aria-hidden="true" />
            Remove
          </Button>
        </div>
      )}

      {rescues.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
              <Wrench className="size-3.5" aria-hidden="true" />
              <span>Room Fixes &amp; Options</span>
            </div>

            {rescues.length > 1 && (
              <button
                type="button"
                aria-expanded={showAllMobile}
                onClick={() => setShowAllMobile((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground lg:hidden"
              >
                {showAllMobile ? (
                  <>
                    <ChevronUp className="size-3.5" aria-hidden="true" />
                    Fewer
                  </>
                ) : (
                  <>
                    <ChevronDown className="size-3.5" aria-hidden="true" />+{String(rescues.length - 1)} more
                  </>
                )}
              </button>
            )}
          </div>

          <ul className="flex flex-col gap-2">
            {rescues.map((rescue, index) => {
              const hasAction = rescue.roomPatch !== undefined || rescue.selectionPatch !== undefined;
              const productHref =
                rescue.recommendedProductSlug !== undefined
                  ? resolveProductHref(bundle, rescue.recommendedProductSlug)
                  : null;
              const badgeVariant = rescue.resolvesIssue
                ? rescue.targetConstraint === "lateral"
                  ? "warn"
                  : "safe"
                : "outline";
              const hiddenOnMobileCollapsed = index > 0 && !showAllMobile;

              return (
                <li
                  key={rescue.id}
                  className={cn(
                    "flex-col justify-between gap-2.5 rounded-xl border border-border bg-background/60 p-3 sm:flex-row sm:items-center",
                    hiddenOnMobileCollapsed ? "hidden lg:flex" : "flex",
                  )}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    {rescue.resolvesIssue ? (
                      rescue.targetConstraint === "lateral" ? (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warn-fg" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-safe-fg" aria-hidden="true" />
                      )
                    ) : (
                      <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}

                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs leading-4 font-semibold text-foreground">{rescue.title}</span>
                        <Badge variant={badgeVariant} className="px-2 py-0 text-[11px] leading-[16px] tabular-nums">
                          {getRescueBadgeText(rescue, unitSystem)}
                        </Badge>
                      </div>

                      <p className="text-xs leading-4 text-muted-foreground">{rescue.description}</p>
                    </div>
                  </div>

                  {(hasAction || productHref !== null) && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pl-2">
                      {productHref !== null && (
                        <Button variant="outline" size="xs" asChild>
                          <Link href={productHref}>Specs</Link>
                        </Button>
                      )}
                      {hasAction && (
                        <Button variant="brand" size="xs" onClick={() => onApplyRescue(rescue)}>
                          {rescue.actionLabel ?? "Apply"}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
