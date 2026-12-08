"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Crosshair, Eye, Info, XCircle } from "lucide-react";
import {
  STANDARD_PARAM_KEYS,
  formatUsd,
  type CatalogBundle,
  type CatalogProduct,
  type UnitSystem,
} from "@golfsim/catalog";
import {
  DEFAULT_REAR_UNIT_TO_BALL_MM,
  DEFAULT_REAR_WALL_BUFFER_MM,
  MIN_BALL_TO_SCREEN_MM,
  MIN_REAR_BACKSWING_DEPTH_MM,
  REAR_MONITOR_HALF_DEPTH_MM,
  calculateSwingClearance,
  calculateThreeYearTco,
  checkProductRoomFit,
  encodeShareState,
  formatProductDisplayName,
  getNumberParam,
  getStringParam,
  isRearPlacedMonitor,
  type ProductRoomFitResult,
  type RoomSpec,
  type SimBuildSelection,
  type ThreeYearTcoResult,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";
import { cn } from "@/lib/utils";

export interface RoomMonitorFitListProps {
  readonly room: RoomSpec;
  readonly selection?: SimBuildSelection | undefined;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
  readonly onPreviewMonitor?: ((slug: string | null) => void) | undefined;
}

function formatPlacementToken(raw: string | null): string {
  if (raw === null) {
    return "Floor / Overhead";
  }
  switch (raw) {
    case "side_floor":
      return "Side Floor";
    case "rear_floor":
    case "behind_ball":
      return "Rear Radar";
    case "overhead":
      return "Overhead Mount";
    default:
      return raw.replace(/_/g, " ");
  }
}

function formatTechToken(raw: string | null): string {
  if (raw === null) {
    return "Optical / Radar";
  }
  return raw.charAt(0).toUpperCase() + raw.slice(1).replace(/_/g, " ");
}

function resolveRequiredDepthMm(product: CatalogProduct): number | null {
  const minDepthMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
  const ballToScreenMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm);
  const unitToBallMinMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm);

  const flightNeededMm = Math.max(
    MIN_BALL_TO_SCREEN_MM,
    ballToScreenMinMm !== null ? Math.round(ballToScreenMinMm) : MIN_BALL_TO_SCREEN_MM,
  );

  let derivedDepthMm: number;
  if (isRearPlacedMonitor(product)) {
    const rearUnitNeededMm = Math.round(unitToBallMinMm ?? DEFAULT_REAR_UNIT_TO_BALL_MM);
    const rearSpaceNeededMm = Math.max(MIN_REAR_BACKSWING_DEPTH_MM, rearUnitNeededMm + REAR_MONITOR_HALF_DEPTH_MM);
    derivedDepthMm = DEFAULT_REAR_WALL_BUFFER_MM + flightNeededMm + rearSpaceNeededMm;
  } else {
    derivedDepthMm = DEFAULT_REAR_WALL_BUFFER_MM + flightNeededMm + MIN_REAR_BACKSWING_DEPTH_MM;
  }

  const requiredMm = Math.max(minDepthMm ?? 0, derivedDepthMm);
  return requiredMm > 0 ? requiredMm : null;
}

function buildEmptyMonitorGuidance(
  eliminated: readonly { readonly product: CatalogProduct; readonly fit: ProductRoomFitResult }[],
  room: RoomSpec,
  unitSystem: UnitSystem,
): string {
  if (eliminated.length === 0) {
    return "No active launch monitors are available in the current catalog.";
  }

  const swing = calculateSwingClearance(room);
  const sideClearanceTotalMm =
    Math.max(0, room.obstacles.sideClearanceLeftMm) + Math.max(0, room.obstacles.sideClearanceRightMm);

  let widthFailed = false;
  let depthFailed = false;
  let ceilingFailed = false;
  let minWidthThresholdMm: number | null = null;
  let minDepthThresholdMm: number | null = null;
  let minCeilingThresholdMm: number | null = null;

  for (const { product, fit } of eliminated) {
    const reasonText = fit.reasons.join(" ").toLowerCase();

    if (reasonText.includes("width") || reasonText.includes("narrow")) {
      widthFailed = true;
      const w = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm);
      if (w !== null && (minWidthThresholdMm === null || w < minWidthThresholdMm)) {
        minWidthThresholdMm = w;
      }
    }

    if (reasonText.includes("depth") || reasonText.includes("ball-to-screen")) {
      depthFailed = true;
      const d = resolveRequiredDepthMm(product);
      if (d !== null && (minDepthThresholdMm === null || d < minDepthThresholdMm)) {
        minDepthThresholdMm = d;
      }
    }

    if (reasonText.includes("ceiling") || reasonText.includes("height")) {
      ceilingFailed = true;
      const h = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
      if (h !== null && (minCeilingThresholdMm === null || h < minCeilingThresholdMm)) {
        minCeilingThresholdMm = h;
      }
    }
  }

  const actions: string[] = [];

  if (widthFailed) {
    if (sideClearanceTotalMm > 0 && (minWidthThresholdMm === null || room.widthMm >= minWidthThresholdMm)) {
      actions.push(
        `reduce side door clearance (${formatBlueprintDimension(sideClearanceTotalMm, unitSystem)} reserved)${
          minWidthThresholdMm !== null
            ? ` so usable width reaches at least ${formatBlueprintDimension(minWidthThresholdMm, unitSystem)}`
            : ""
        }`,
      );
    } else if (sideClearanceTotalMm > 0) {
      actions.push(
        `reduce side door clearance or widen the room${
          minWidthThresholdMm !== null
            ? ` so usable width reaches at least ${formatBlueprintDimension(minWidthThresholdMm, unitSystem)}`
            : ""
        }`,
      );
    } else {
      actions.push(
        `increase room width${
          minWidthThresholdMm !== null
            ? ` to at least ${formatBlueprintDimension(minWidthThresholdMm, unitSystem)}`
            : ` beyond ${formatBlueprintDimension(swing.usableWidthMm, unitSystem)}`
        }`,
      );
    }
  }

  if (depthFailed) {
    actions.push(
      `increase room depth${
        minDepthThresholdMm !== null
          ? ` to at least ${formatBlueprintDimension(minDepthThresholdMm, unitSystem)}`
          : ` beyond ${formatBlueprintDimension(room.depthMm, unitSystem)}`
      }`,
    );
  }

  if (ceilingFailed) {
    actions.push(
      `increase ceiling height${
        minCeilingThresholdMm !== null
          ? ` to at least ${formatBlueprintDimension(minCeilingThresholdMm, unitSystem)}`
          : ` beyond ${formatBlueprintDimension(room.ceilingMm, unitSystem)}`
      }`,
    );
  }

  if (actions.length === 0) {
    return (
      eliminated[0]?.fit.reasons[0] ?? "Adjust your room dimensions or side clearances to unlock compatible monitors."
    );
  }

  const joined =
    actions.length === 1
      ? (actions[0] ?? "")
      : actions.length === 2
        ? `${actions[0] ?? ""} or ${actions[1] ?? ""}`
        : `${actions.slice(0, -1).join(", ")}, or ${actions[actions.length - 1] ?? ""}`;

  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} to unlock fitting launch monitors.`;
}

export const RoomMonitorFitList = memo(function RoomMonitorFitList({
  room,
  selection,
  bundle,
  unitSystem,
  onPreviewMonitor,
}: RoomMonitorFitListProps) {
  const lmRouteSlug = useMemo(
    () => bundle.categories.find((cat) => cat.id === "launch-monitor")?.routeSlug ?? "launch-monitors",
    [bundle.categories],
  );

  const gsproProduct = useMemo(
    () => bundle.products.find((p) => p.category === "software" && p.slug === "gspro") ?? null,
    [bundle.products],
  );

  const activeMonitors = useMemo(
    () =>
      bundle.products.filter(
        (product) => product.category === "launch-monitor" && product.availability !== "discontinued",
      ),
    [bundle.products],
  );

  const tcoByMonitorSlug = useMemo(() => {
    const map = new Map<string, ThreeYearTcoResult>();
    for (const product of activeMonitors) {
      map.set(
        product.slug,
        calculateThreeYearTco({
          hardwareProducts: [product],
          softwareProduct: gsproProduct,
          softwareCompatibility: bundle.softwareCompatibility,
        }),
      );
    }
    return map;
  }, [activeMonitors, bundle.softwareCompatibility, gsproProduct]);

  const { compatible, eliminated } = useMemo(() => {
    const evaluated: { readonly product: CatalogProduct; readonly fit: ProductRoomFitResult }[] = activeMonitors.map(
      (product) => ({
        product,
        fit: checkProductRoomFit(product, room, null, unitSystem),
      }),
    );

    return {
      compatible: evaluated
        .filter((entry) => entry.fit.fits)
        .sort((a, b) => (a.product.msrpUsd ?? 999999) - (b.product.msrpUsd ?? 999999)),
      eliminated: evaluated
        .filter((entry) => !entry.fit.fits)
        .sort((a, b) => (a.product.msrpUsd ?? 999999) - (b.product.msrpUsd ?? 999999)),
    };
  }, [activeMonitors, room, unitSystem]);

  const emptyGuidance = useMemo(
    () => (compatible.length === 0 ? buildEmptyMonitorGuidance(eliminated, room, unitSystem) : null),
    [compatible.length, eliminated, room, unitSystem],
  );

  return (
    <section aria-labelledby="monitor-fit-heading" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="monitor-fit-heading" className="text-xl leading-7 font-semibold text-foreground">
          Launch Monitors Fitting Your Space
        </h2>
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <Badge variant="safe">
            <CheckCircle2 className="size-3" aria-hidden="true" />
            {compatible.length} Fit
          </Badge>
          {eliminated.length > 0 && (
            <Badge variant="muted">
              <XCircle className="size-3" aria-hidden="true" />
              {eliminated.length} Eliminated
            </Badge>
          )}
        </div>
      </div>

      {/* Fitting Launch Monitors */}
      {compatible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-center">
          <p className="text-sm font-medium text-foreground">0 launch monitors fit these exact room limits</p>
          {emptyGuidance !== null && <p className="mt-1 text-xs text-muted-foreground">{emptyGuidance}</p>}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {compatible.map(({ product, fit }) => {
            const minDepthMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm);
            const minCeilingMm = getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
            const placement = formatPlacementToken(
              getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.placement),
            );
            const tech = formatTechToken(getStringParam(product, STANDARD_PARAM_KEYS.launchMonitor.trackingTech));

            const tco = tcoByMonitorSlug.get(product.slug);
            const nonEstimateReasons = fit.reasons.filter((reason) => reason !== fit.depthEstimateNote);

            const firstImage = product.images[0];
            const detailHref = `/${lmRouteSlug}/${product.slug}/`;
            const isPreviewing = selection?.launchMonitorSlug === product.slug;
            const builderHref = `/builder/?${encodeShareState({
              room,
              selection: {
                ...selection,
                launchMonitorSlug: product.slug,
              },
            })}`;

            return (
              <div
                key={product.slug}
                className={cn(
                  "flex min-w-0 flex-col justify-between gap-3 rounded-xl border bg-card p-4 transition-colors",
                  isPreviewing ? "border-brand ring-1 ring-brand/30" : "border-border hover:border-foreground/30",
                )}
              >
                <div className="flex items-start gap-3">
                  <Link
                    href={detailHref}
                    className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-tile"
                    aria-label={formatProductDisplayName(product)}
                  >
                    {firstImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={firstImage.publicPath}
                        alt={firstImage.alt}
                        width={56}
                        height={56}
                        loading="lazy"
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Crosshair className="size-5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        href={detailHref}
                        className="line-clamp-2 min-w-0 text-[15px] leading-[22px] font-semibold text-foreground hover:underline"
                      >
                        {formatProductDisplayName(product)}
                      </Link>
                      <Badge variant={fit.status === "warn" ? "warn" : "safe"} className="shrink-0">
                        {fit.status === "warn" ? (
                          <>
                            <AlertTriangle className="size-3" aria-hidden="true" />
                            Note
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            Fits
                          </>
                        )}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span>
                        {placement} · {tech}
                      </span>
                      {minDepthMm !== null && (
                        <span>· Min Depth {formatBlueprintDimension(minDepthMm, unitSystem)}</span>
                      )}
                      {minCeilingMm !== null && (
                        <span>· Min Ceiling {formatBlueprintDimension(minCeilingMm, unitSystem)}</span>
                      )}
                    </div>

                    {nonEstimateReasons[0] !== undefined && (
                      <p className="text-xs leading-4 text-status-warn-fg">{nonEstimateReasons[0]}</p>
                    )}

                    {fit.isDepthEstimated && (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="inline-flex w-fit items-center gap-1 rounded-sm text-left text-xs leading-4 text-muted-foreground hover:text-foreground"
                          >
                            <Info className="size-3 shrink-0" aria-hidden="true" />
                            <span>Estimated via general guidelines</span>
                          </button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {fit.depthEstimateNote ??
                            "Estimated from general space guidelines (manufacturer minimum depth not published)."}
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 border-t border-border pt-2.5">
                  <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
                    <span className="text-sm font-bold text-foreground">
                      {product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "MSRP TBD"}
                    </span>
                    {tco !== undefined && (
                      <span className="text-xs whitespace-nowrap text-muted-foreground">
                        3-Yr TCO: {formatUsd(tco.threeYearTotalUsd)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {onPreviewMonitor !== undefined && (
                      <Button
                        type="button"
                        variant={isPreviewing ? "brand" : "secondary"}
                        size="xs"
                        aria-pressed={isPreviewing}
                        onClick={() => onPreviewMonitor(isPreviewing ? null : product.slug)}
                        className="shrink-0"
                      >
                        {isPreviewing ? (
                          <>
                            <Check className="size-3" aria-hidden="true" />
                            Previewing
                          </>
                        ) : (
                          <>
                            <Eye className="size-3" aria-hidden="true" />
                            Preview
                          </>
                        )}
                      </Button>
                    )}

                    <Button variant="outline" size="xs" asChild className="shrink-0">
                      <Link href={builderHref}>
                        Build With This
                        <ArrowRight className="size-3" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Eliminated Launch Monitors with Physical Reasons */}
      {eliminated.length > 0 && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-muted-foreground">
              Eliminated by Room Depth, Width, or Ceiling ({eliminated.length})
            </h3>
          </div>

          <div className="divide-y divide-border">
            {eliminated.map(({ product, fit }) => {
              const isPreviewing = selection?.launchMonitorSlug === product.slug;
              return (
                <div
                  key={product.slug}
                  className="flex flex-col justify-between gap-2 py-2.5 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 opacity-80">
                    <XCircle className="size-4 shrink-0 text-status-danger-fg" aria-hidden="true" />
                    <Link
                      href={`/${lmRouteSlug}/${product.slug}/`}
                      className="min-w-0 text-sm font-medium break-words text-foreground hover:underline"
                    >
                      {formatProductDisplayName(product)}
                    </Link>
                    {product.msrpUsd !== null && (
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        ({formatUsd(product.msrpUsd)})
                      </span>
                    )}
                  </div>

                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 sm:max-w-[60%] sm:justify-end">
                    <span className="min-w-0 text-xs leading-4 break-words text-status-danger-fg tabular-nums sm:text-right">
                      {fit.reasons[0] ?? "Exceeds current room clearance boundaries."}
                    </span>
                    {onPreviewMonitor !== undefined && (
                      <Button
                        type="button"
                        variant={isPreviewing ? "brand" : "outline"}
                        size="xs"
                        aria-pressed={isPreviewing}
                        onClick={() => onPreviewMonitor(isPreviewing ? null : product.slug)}
                        className="shrink-0"
                      >
                        {isPreviewing ? (
                          <>
                            <Check className="size-3" aria-hidden="true" />
                            Previewing
                          </>
                        ) : (
                          <>
                            <Eye className="size-3" aria-hidden="true" />
                            Preview
                          </>
                        )}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});
