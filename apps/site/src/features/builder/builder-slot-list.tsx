"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { formatUsd, type CatalogBundle, type CatalogProduct, type UnitSystem } from "@golfsim/catalog";
import {
  checkProductRoomFit,
  formatProductDisplayName,
  recommendThreeTierBuilds,
  type BuildCompatibilityReport,
  type ResolvedBuildProducts,
  type SafetyStatus,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  RoomBlueprintSvg,
  formatBlueprintDimension,
  formatUnitAwareSummaryPill,
  resolveBuildDisplayRoomEvaluation,
} from "@/components/blueprint";
import {
  BUILDER_SLOTS,
  extractProductSpaceSpecs,
  formatProductPriceSummary,
  type BuilderSlotDefinition,
  type BuilderSlotKey,
} from "./slot-metadata";

export interface BuilderSlotListProps {
  readonly report: BuildCompatibilityReport;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
  readonly onOpenPicker: (slot: BuilderSlotDefinition) => void;
  readonly onRemoveSlot: (slotKey: BuilderSlotKey) => void;
  readonly onLoadSelection: (next: SimBuildSelection) => void;
  readonly onClearAll: () => void;
}

function getResolvedProductForSlot(resolved: ResolvedBuildProducts, slotKey: BuilderSlotKey): CatalogProduct | null {
  switch (slotKey) {
    case "launchMonitorSlug":
      return resolved.launchMonitor;
    case "enclosureSlug":
      return resolved.enclosure;
    case "projectorSlug":
      return resolved.projector;
    case "matSlug":
      return resolved.mat;
    case "softwareSlug":
      return resolved.software;
    case "accessorySlug":
      return resolved.accessory;
  }
}

function PillIcon({ status }: { readonly status: SafetyStatus }) {
  switch (status) {
    case "safe":
      return <CheckCircle2 className="size-3 text-status-safe-fg" aria-hidden="true" />;
    case "warn":
      return <AlertTriangle className="size-3 text-status-warn-fg" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3 text-status-danger-fg" aria-hidden="true" />;
  }
}

export function BuilderSlotList({
  report,
  bundle,
  unitSystem,
  onOpenPicker,
  onRemoveSlot,
  onLoadSelection,
  onClearAll,
}: BuilderSlotListProps) {
  const [blueprintOpen, setBlueprintOpen] = useState<boolean>(false);
  const { effectiveRoom, resolvedProducts } = report;

  // Reflect jackshaft opener conflict resolution in the 2D blueprint preview & pills
  const displayEvaluation = useMemo(() => resolveBuildDisplayRoomEvaluation(report, unitSystem), [report, unitSystem]);

  const selectedCount = BUILDER_SLOTS.filter(
    (slot) => getResolvedProductForSlot(resolvedProducts, slot.slotKey) !== null,
  ).length;

  const starterTiers =
    selectedCount === 0
      ? recommendThreeTierBuilds(effectiveRoom, bundle, unitSystem).filter((tier) => tier.available)
      : [];

  return (
    <div className="flex flex-col gap-4">
      {/* Compact Collapsible Current Room Blueprint Preview Bar */}
      <Collapsible
        open={blueprintOpen}
        onOpenChange={setBlueprintOpen}
        className="rounded-2xl border border-border bg-card p-4"
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-xs font-semibold tracking-wide text-foreground uppercase">2D Room Preview:</span>
            {displayEvaluation.summaryPills.slice(0, 3).map((pill) => (
              <Badge key={pill.id} variant={pill.status} className="tabular-nums">
                <PillIcon status={pill.status} />
                {formatUnitAwareSummaryPill(pill, displayEvaluation, unitSystem)}
              </Badge>
            ))}
          </div>

          <CollapsibleTrigger asChild>
            <Button variant="outline" size="xs" className="shrink-0 self-start sm:self-auto">
              {blueprintOpen ? (
                <>
                  Hide Blueprint
                  <ChevronUp className="size-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  Show 2D Blueprint
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                </>
              )}
            </Button>
          </CollapsibleTrigger>
        </div>

        <CollapsibleContent className="pt-4">
          <RoomBlueprintSvg evaluation={displayEvaluation} unitSystem={unitSystem} compact />
        </CollapsibleContent>
      </Collapsible>

      {/* Empty State Quick-Starter Strip */}
      {selectedCount === 0 && starterTiers.length > 0 && (
        <div className="flex flex-col gap-2.5 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Sparkles className="size-3.5 text-brand" aria-hidden="true" />
            <span>
              Quick-Load a Compatible Rig for Your {formatBlueprintDimension(effectiveRoom.widthMm, unitSystem)} ×{" "}
              {formatBlueprintDimension(effectiveRoom.depthMm, unitSystem)} Room
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {starterTiers.map((tier) => (
              <Button
                key={tier.tier}
                variant="outline"
                size="sm"
                onClick={() => onLoadSelection(tier.selection)}
                className="tabular-nums"
              >
                {tier.label} ({formatUsd(tier.report.tco.threeYearTotalUsd)} 3-Yr)
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* 6 Category Slots Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-base leading-6 font-semibold text-foreground">
          6-Category Simulator Slots ({selectedCount}/6 Selected)
        </h2>
        {selectedCount > 0 && (
          <Button variant="ghost" size="xs" onClick={onClearAll}>
            Clear All Slots
          </Button>
        )}
      </div>

      {/* 6 Slot Rows */}
      <div className="flex flex-col gap-3">
        {BUILDER_SLOTS.map((slot) => {
          const product = getResolvedProductForSlot(resolvedProducts, slot.slotKey);
          const categoryDef = bundle.categories.find((cat) => cat.id === slot.categoryId);
          const routeSlug = categoryDef?.routeSlug ?? slot.categoryId;

          if (product === null) {
            // Empty Slot: 64px dashed row
            return (
              <button
                key={slot.slotKey}
                type="button"
                onClick={() => onOpenPicker(slot)}
                className="group flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border border-dashed border-input bg-card px-4 py-3 text-left transition-colors duration-150 hover:border-foreground hover:bg-muted/35"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-dashed border-input bg-background text-muted-foreground transition-colors group-hover:border-foreground group-hover:text-foreground">
                    <Plus className="size-4" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col">
                    <span className="text-sm font-semibold text-foreground">
                      {slot.label}
                      {slot.optional ? (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">(Optional)</span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Filter compatible models for your room dimensions
                    </span>
                  </div>
                </div>

                <span className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-card px-3 text-xs font-medium text-foreground transition-colors group-hover:border-foreground">
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{slot.chooseLabel}</span>
                  <span className="sm:hidden">Choose</span>
                </span>
              </button>
            );
          }

          // Selected Slot: 72px solid white card row
          const specs = extractProductSpaceSpecs(product, unitSystem);
          const priceInfo = formatProductPriceSummary(product);
          const fit = checkProductRoomFit(
            product,
            effectiveRoom,
            slot.categoryId === "enclosure" ? null : resolvedProducts.enclosure,
            unitSystem,
          );
          const firstImage = product.images[0];
          const detailHref = `/${routeSlug}/${product.slug}/`;

          return (
            <div
              key={slot.slotKey}
              className="flex min-h-[72px] flex-col justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <Link
                  href={detailHref}
                  className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-tile"
                  aria-label={formatProductDisplayName(product)}
                >
                  {firstImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={firstImage.publicPath}
                      alt={firstImage.alt}
                      width={48}
                      height={48}
                      loading="lazy"
                      className="h-full w-full object-contain p-1"
                    />
                  ) : (
                    <Box className="size-5 text-muted-foreground" aria-hidden="true" />
                  )}
                </Link>

                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] leading-[14px] font-semibold tracking-wide text-muted-foreground uppercase">
                      {slot.label}
                    </span>
                    {!fit.fits ? (
                      <Badge variant="danger">
                        <XCircle className="size-3" aria-hidden="true" />
                        Room Conflict
                      </Badge>
                    ) : fit.status === "warn" ? (
                      <Badge variant="warn">
                        <AlertTriangle className="size-3" aria-hidden="true" />
                        Note
                      </Badge>
                    ) : null}
                  </div>

                  <Link
                    href={detailHref}
                    className="line-clamp-2 text-[15px] leading-[22px] font-semibold text-foreground hover:underline"
                  >
                    {formatProductDisplayName(product)}
                  </Link>

                  {specs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                      {specs.map((spec, idx) => (
                        <span key={spec}>
                          {idx > 0 ? "· " : ""}
                          {spec}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Price + Replace / Remove Buttons */}
              <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border pt-2 sm:justify-end sm:border-t-0 sm:pt-0">
                <div className="flex flex-col items-start sm:items-end">
                  <span className="text-sm font-bold text-foreground tabular-nums">{priceInfo.primaryPrice}</span>
                  {priceInfo.subNote !== null && (
                    <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
                      {priceInfo.subNote}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => onOpenPicker(slot)}
                    aria-label={`Replace ${slot.label}`}
                  >
                    <RefreshCw className="size-3" aria-hidden="true" />
                    Replace
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => onRemoveSlot(slot.slotKey)}
                    aria-label={`Remove ${slot.label}`}
                    className="text-muted-foreground hover:text-status-danger-fg"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
