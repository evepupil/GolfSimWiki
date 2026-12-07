"use client";

import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Crosshair, XCircle } from "lucide-react";
import {
  STANDARD_PARAM_KEYS,
  formatUsd,
  type CatalogBundle,
  type CatalogProduct,
  type UnitSystem,
} from "@golfsim/catalog";
import {
  calculateThreeYearTco,
  checkProductRoomFit,
  encodeShareState,
  formatProductDisplayName,
  getNumberParam,
  getStringParam,
  type ProductRoomFitResult,
  type RoomSpec,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";

export interface RoomMonitorFitListProps {
  readonly room: RoomSpec;
  readonly selection?: SimBuildSelection | undefined;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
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

export function RoomMonitorFitList({ room, selection, bundle, unitSystem }: RoomMonitorFitListProps) {
  const lmCategory = bundle.categories.find((cat) => cat.id === "launch-monitor");
  const lmRouteSlug = lmCategory?.routeSlug ?? "launch-monitors";
  const gsproProduct = bundle.products.find((p) => p.category === "software" && p.slug === "gspro") ?? null;

  const activeMonitors = bundle.products.filter(
    (product) => product.category === "launch-monitor" && product.availability !== "discontinued",
  );

  const evaluated: readonly { readonly product: CatalogProduct; readonly fit: ProductRoomFitResult }[] =
    activeMonitors.map((product) => ({
      product,
      fit: checkProductRoomFit(product, room, null, unitSystem),
    }));

  const compatible = evaluated
    .filter((entry) => entry.fit.fits)
    .sort((a, b) => (a.product.msrpUsd ?? 999999) - (b.product.msrpUsd ?? 999999));

  const eliminated = evaluated
    .filter((entry) => !entry.fit.fits)
    .sort((a, b) => (a.product.msrpUsd ?? 999999) - (b.product.msrpUsd ?? 999999));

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
          <p className="mt-1 text-xs text-muted-foreground">
            Increase room depth to at least {formatBlueprintDimension(4267, unitSystem)} or ceiling height to{" "}
            {formatBlueprintDimension(2591, unitSystem)} to unlock side-mounted photometric units.
          </p>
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

            const tco = calculateThreeYearTco({
              hardwareProducts: [product],
              softwareProduct: gsproProduct,
              softwareCompatibility: bundle.softwareCompatibility,
            });

            const firstImage = product.images[0];
            const detailHref = `/${lmRouteSlug}/${product.slug}/`;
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
                className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-foreground/30"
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
                        className="line-clamp-2 text-[15px] leading-[22px] font-semibold text-foreground hover:underline"
                      >
                        {formatProductDisplayName(product)}
                      </Link>
                      <Badge variant={fit.status === "warn" ? "warn" : "safe"}>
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

                    {fit.reasons[0] !== undefined && (
                      <p className="text-xs leading-4 text-status-warn-fg">{fit.reasons[0]}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                  <div className="flex items-baseline gap-2 tabular-nums">
                    <span className="text-sm font-bold text-foreground">
                      {product.msrpUsd !== null ? formatUsd(product.msrpUsd) : "MSRP TBD"}
                    </span>
                    <span className="text-xs text-muted-foreground">3-Yr TCO: {formatUsd(tco.threeYearTotalUsd)}</span>
                  </div>

                  <Button variant="outline" size="xs" asChild>
                    <Link href={builderHref}>
                      Build With This
                      <ArrowRight className="size-3" aria-hidden="true" />
                    </Link>
                  </Button>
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
            {eliminated.map(({ product, fit }) => (
              <div
                key={product.slug}
                className="flex flex-col justify-between gap-1.5 py-2.5 opacity-75 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-2">
                  <XCircle className="size-4 shrink-0 text-status-danger-fg" aria-hidden="true" />
                  <Link
                    href={`/${lmRouteSlug}/${product.slug}/`}
                    className="text-sm font-medium text-foreground hover:underline"
                  >
                    {formatProductDisplayName(product)}
                  </Link>
                  {product.msrpUsd !== null && (
                    <span className="text-xs text-muted-foreground tabular-nums">({formatUsd(product.msrpUsd)})</span>
                  )}
                </div>

                <span className="text-xs leading-4 text-status-danger-fg tabular-nums">
                  {fit.reasons[0] ?? "Exceeds current room clearance boundaries."}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
