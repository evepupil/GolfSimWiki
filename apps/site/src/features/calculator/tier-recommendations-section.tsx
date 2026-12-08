"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, XCircle } from "lucide-react";
import { formatUsd, type CatalogBundle, type CatalogProduct, type CategoryId, type UnitSystem } from "@golfsim/catalog";
import {
  encodeShareState,
  formatProductDisplayName,
  recommendThreeTierBuilds,
  type RecommendedTierBuild,
  type RoomSpec,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { Badge, type BadgeProps } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface TierRecommendationsSectionProps {
  readonly room: RoomSpec;
  readonly selection?: SimBuildSelection | undefined;
  readonly bundle: CatalogBundle;
  readonly unitSystem?: UnitSystem | undefined;
}

interface TierStatusPresentation {
  readonly badgeVariant: NonNullable<BadgeProps["variant"]>;
  readonly badgeLabel: string;
  readonly iconKind: "safe" | "warn" | "danger" | "info";
}

function getTierStatusPresentation(tierBuild: RecommendedTierBuild): TierStatusPresentation {
  if (tierBuild.productConflicts.length > 0) {
    return {
      badgeVariant: "danger",
      badgeLabel: "Conflict",
      iconKind: "danger",
    };
  }

  const { swing } = tierBuild.report.roomEvaluation;
  if (!swing.canSwingDriver) {
    return {
      badgeVariant: "secondary",
      badgeLabel: "Irons-only room",
      iconKind: "info",
    };
  }

  if (tierBuild.roomLimitedReasons.length > 0) {
    return {
      badgeVariant: "warn",
      badgeLabel: swing.lateralStatus === "warn" ? "Fits w/ Offset" : "Room Note",
      iconKind: "warn",
    };
  }

  return {
    badgeVariant: "safe",
    badgeLabel: "Fits Cleanly",
    iconKind: "safe",
  };
}

function TierBadgeIcon({ kind }: { readonly kind: TierStatusPresentation["iconKind"] }) {
  switch (kind) {
    case "safe":
      return <CheckCircle2 className="size-3 text-status-safe-fg" aria-hidden="true" />;
    case "warn":
      return <AlertTriangle className="size-3 text-status-warn-fg" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3 text-status-danger-fg" aria-hidden="true" />;
    case "info":
      return <Info className="size-3 text-muted-foreground" aria-hidden="true" />;
  }
}

function resolveCategoryRouteSlug(bundle: CatalogBundle, categoryId: CategoryId): string {
  return bundle.categories.find((cat) => cat.id === categoryId)?.routeSlug ?? categoryId;
}

function formatItemPriceTag(product: CatalogProduct): string {
  if (product.category === "software") {
    if (product.softwareBillingMode === "free") {
      return "$0";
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

export const TierRecommendationsSection = memo(function TierRecommendationsSection({
  room,
  selection,
  bundle,
  unitSystem = "imperial",
}: TierRecommendationsSectionProps) {
  const tiers = useMemo(() => recommendThreeTierBuilds(room, bundle, unitSystem), [bundle, room, unitSystem]);

  return (
    <section aria-labelledby="tier-builds-heading" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="tier-builds-heading" className="text-xl leading-7 font-semibold text-foreground">
          Room-Matched Full Builds
        </h2>
        <span className="text-xs leading-4 text-muted-foreground">
          Filtered against your net ceiling, usable width &amp; depth
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        {tiers.map((tierBuild) => {
          const { resolvedProducts, tco } = tierBuild.report;
          const items: readonly { readonly slotLabel: string; readonly product: CatalogProduct | null }[] = [
            { slotLabel: "Monitor", product: resolvedProducts.launchMonitor },
            { slotLabel: "Enclosure", product: resolvedProducts.enclosure },
            { slotLabel: "Projector", product: resolvedProducts.projector },
            { slotLabel: "Mat", product: resolvedProducts.mat },
            { slotLabel: "Software", product: resolvedProducts.software },
            ...(resolvedProducts.accessory !== null
              ? [{ slotLabel: "Space Mod", product: resolvedProducts.accessory }]
              : []),
          ];

          const builderHref = `/builder/?${encodeShareState({
            room,
            selection: tierBuild.selection,
          })}`;

          if (!tierBuild.available) {
            const hasProductConflict = tierBuild.productConflicts.length > 0;
            const unavailableMessage =
              tierBuild.unavailableReason ??
              tierBuild.productConflicts[0] ??
              tierBuild.roomLimitedReasons[0] ??
              "No compatible launch monitor in this tier fits the current room dimensions.";

            return (
              <div
                key={tierBuild.tier}
                className={
                  hasProductConflict
                    ? "flex flex-col justify-between gap-4 rounded-2xl border border-status-danger-stroke/55 bg-card p-5"
                    : "flex flex-col justify-between gap-4 rounded-2xl border border-dashed border-border bg-card p-5"
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base leading-6 font-semibold text-foreground">{tierBuild.label}</h3>
                    <Badge variant={hasProductConflict ? "danger" : "secondary"}>
                      {hasProductConflict ? (
                        <>
                          <XCircle className="size-3" aria-hidden="true" />
                          Conflict
                        </>
                      ) : (
                        <>
                          <Info className="size-3" aria-hidden="true" />
                          Unavailable
                        </>
                      )}
                    </Badge>
                  </div>

                  <div
                    className={
                      hasProductConflict
                        ? "rounded-xl border border-status-danger-stroke/40 bg-status-danger-bg p-3 text-xs leading-5 text-status-danger-fg"
                        : "rounded-xl border border-border bg-muted/50 p-3 text-xs leading-5 text-muted-foreground"
                    }
                  >
                    {unavailableMessage}
                  </div>
                </div>

                <Button variant="outline" size="sm" asChild className="w-full">
                  <Link
                    href={`/builder/?${encodeShareState({ room, ...(selection !== undefined ? { selection } : {}) })}`}
                  >
                    Customize Manually in Sim Builder
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            );
          }

          const statusMeta = getTierStatusPresentation(tierBuild);

          return (
            <div
              key={tierBuild.tier}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5"
            >
              <div className="flex flex-col gap-3.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base leading-6 font-semibold text-foreground">{tierBuild.label}</h3>
                  <Badge variant={statusMeta.badgeVariant}>
                    <TierBadgeIcon kind={statusMeta.iconKind} />
                    {statusMeta.badgeLabel}
                  </Badge>
                </div>

                <p className="text-xs leading-4 text-muted-foreground">{tierBuild.note}</p>

                {tierBuild.productConflicts.length > 0 ? (
                  <p className="rounded-lg border border-status-danger-stroke/45 bg-status-danger-bg px-2.5 py-2 text-xs leading-4 text-status-danger-fg">
                    {tierBuild.productConflicts[0]}
                  </p>
                ) : (
                  tierBuild.roomLimitedReasons.length > 0 && (
                    <p className="rounded-lg border border-border bg-muted/50 px-2.5 py-2 text-xs leading-4 text-muted-foreground">
                      {tierBuild.roomLimitedReasons[0]}
                    </p>
                  )
                )}

                {/* 5-6 Included Hardware & Software Items */}
                <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background/50 px-3">
                  {items.map((entry) => (
                    <li
                      key={entry.slotLabel}
                      className="flex items-center justify-between gap-2 py-2 text-xs leading-4"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="w-16 shrink-0 font-medium text-muted-foreground">{entry.slotLabel}</span>
                        {entry.product !== null ? (
                          <Link
                            href={`/${resolveCategoryRouteSlug(bundle, entry.product.category)}/${entry.product.slug}/`}
                            className="truncate font-medium text-foreground hover:underline"
                          >
                            {formatProductDisplayName(entry.product)}
                          </Link>
                        ) : (
                          <span className="truncate text-muted-foreground">Optional / Not selected</span>
                        )}
                      </div>
                      {entry.product !== null && (
                        <span className="shrink-0 font-medium text-muted-foreground tabular-nums">
                          {formatItemPriceTag(entry.product)}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col gap-3">
                {/* Year-1 vs 3-Year True Cost Summary */}
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-background/70 p-3">
                  <div className="flex flex-col">
                    <span className="text-[11px] leading-[14px] font-medium text-muted-foreground uppercase">
                      Year-1 Upfront
                    </span>
                    <span className="text-lg leading-6 font-bold text-foreground tabular-nums">
                      {formatUsd(tco.year1TotalUsd)}
                    </span>
                  </div>
                  <div className="flex flex-col border-l border-border pl-2.5">
                    <span className="text-[11px] leading-[14px] font-semibold text-status-safe-fg uppercase">
                      3-Year True Cost
                    </span>
                    <span className="text-lg leading-6 font-bold text-status-safe-fg tabular-nums">
                      {formatUsd(tco.threeYearTotalUsd)}
                    </span>
                  </div>
                </div>

                <Button variant="brand" className="w-full" asChild>
                  <Link href={builderHref}>
                    Load in Sim Builder
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
});
