"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileText,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";
import {
  buildRetailerOutboundLink,
  formatUsd,
  type CatalogBundle,
  type CatalogProduct,
  type UnitSystem,
} from "@golfsim/catalog";
import {
  DEFAULT_OVERHEAD_OPENER_DROP_MM,
  ROOM_DIMENSION_BOUNDS,
  encodeShareState,
  formatProductDisplayName,
  type BuildCompatibilityReport,
  type Handedness,
  type RoomSpec,
  type SafetyStatus,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { formatBlueprintDimension, formatHandednessLabel } from "@/components/blueprint/blueprint-helpers";
import { DimensionField } from "@/features/calculator/dimension-field";
import { handleRovingGroupKeyDown } from "@/features/calculator/keyboard-group-nav";
import { cn } from "@/lib/utils";
import { BUILDER_SLOTS } from "./slot-metadata";

const HANDEDNESS_OPTIONS: readonly Handedness[] = ["right", "left", "both"];

export interface BuilderSummarySidebarProps {
  readonly room: RoomSpec;
  readonly report: BuildCompatibilityReport;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
  readonly isExportingPng: boolean;
  readonly exportError: string | null;
  readonly copyError: string | null;
  readonly copiedReddit: boolean;
  readonly copiedLink: boolean;
  readonly onChangeRoom: (next: RoomSpec) => void;
  readonly onExportPng: () => void;
  readonly onCopyReddit: () => void;
  readonly onCopyLink: () => void;
}

function AuditStatusIcon({ status }: { readonly status: SafetyStatus }) {
  switch (status) {
    case "safe":
      return <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-status-safe-fg" aria-hidden="true" />;
    case "warn":
      return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-status-warn-fg" aria-hidden="true" />;
    case "danger":
      return <XCircle className="mt-0.5 size-4 shrink-0 text-status-danger-fg" aria-hidden="true" />;
  }
}

export function BuilderSummarySidebar({
  room,
  report,
  bundle,
  unitSystem,
  isExportingPng,
  exportError,
  copyError,
  copiedReddit,
  copiedLink,
  onChangeRoom,
  onExportPng,
  onCopyReddit,
  onCopyLink,
}: BuilderSummarySidebarProps) {
  const [quickRoomOpen, setQuickRoomOpen] = useState<boolean>(false);
  const [expandedChecks, setExpandedChecks] = useState<Record<string, boolean>>({});
  const [ledgerOpen, setLedgerOpen] = useState<boolean>(false);
  const handednessRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const { effectiveRoom, checks, tco, resolvedProducts } = report;

  // Pass effectiveRoom (including mat-adjusted thickness) + all 6-slot selections to /calculator/
  const calculatorHref = `/calculator/?${encodeShareState({
    room: effectiveRoom,
    selection: report.selection,
  })}`;

  const selectedProducts: readonly { readonly slotLabel: string; readonly product: CatalogProduct }[] =
    BUILDER_SLOTS.flatMap((slot) => {
      const product =
        slot.slotKey === "launchMonitorSlug"
          ? resolvedProducts.launchMonitor
          : slot.slotKey === "enclosureSlug"
            ? resolvedProducts.enclosure
            : slot.slotKey === "projectorSlug"
              ? resolvedProducts.projector
              : slot.slotKey === "matSlug"
                ? resolvedProducts.mat
                : slot.slotKey === "softwareSlug"
                  ? resolvedProducts.software
                  : resolvedProducts.accessory;
      return product !== null ? [{ slotLabel: slot.label, product }] : [];
    });

  const sortedRetailers = [...bundle.retailers].sort((a, b) => a.priority - b.priority);

  return (
    <aside
      id="builder-audit-sidebar"
      aria-label="Compatibility audit, 3-year ownership cost, and purchase links"
      className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-5 lg:sticky lg:top-24"
    >
      {/* 1. Top 3 Share & Export Actions */}
      <div className="flex flex-col gap-2">
        <Button variant="brand" className="w-full" loading={isExportingPng} onClick={onExportPng}>
          <Download className="size-4" aria-hidden="true" />
          Export Blueprint PNG
        </Button>

        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" onClick={onCopyReddit}>
            {copiedReddit ? (
              <>
                <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />
                Copied Reddit!
              </>
            ) : (
              <>
                <FileText className="size-3.5" aria-hidden="true" />
                Copy Reddit Markdown
              </>
            )}
          </Button>

          <Button variant="outline" size="sm" onClick={onCopyLink}>
            {copiedLink ? (
              <>
                <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />
                Link Copied!
              </>
            ) : (
              <>
                <Copy className="size-3.5" aria-hidden="true" />
                Copy Build Link
              </>
            )}
          </Button>
        </div>

        {exportError !== null && (
          <p
            role="alert"
            className="rounded-lg border border-status-danger-stroke/50 bg-status-danger-bg px-3 py-2 text-xs text-status-danger-fg"
          >
            {exportError}
          </p>
        )}

        {copyError !== null && (
          <p
            role="alert"
            className="rounded-lg border border-status-warn-stroke/60 bg-status-warn-bg px-3 py-2 text-xs text-status-warn-fg"
          >
            {copyError}
          </p>
        )}
      </div>

      <Separator />

      {/* 2. Bound Room Dimensions Strip (Quick Adjust + Jump to Full Planner) */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/60 p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] leading-[14px] font-semibold tracking-wide text-muted-foreground uppercase">
              Bound Room Dimensions
            </span>
            <span className="text-xs leading-4 font-semibold text-foreground tabular-nums">
              {formatBlueprintDimension(effectiveRoom.widthMm, unitSystem)} W ×{" "}
              {formatBlueprintDimension(effectiveRoom.depthMm, unitSystem)} D ×{" "}
              {formatBlueprintDimension(effectiveRoom.ceilingMm, unitSystem)} H ·{" "}
              {formatHandednessLabel(effectiveRoom.handedness)}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button variant="ghost" size="xs" onClick={() => setQuickRoomOpen((prev) => !prev)}>
              <SlidersHorizontal className="size-3" aria-hidden="true" />
              {quickRoomOpen ? "Done" : "Edit"}
            </Button>
            <Button variant="ghost" size="xs" asChild>
              <Link href={calculatorHref} aria-label="Open full space planner">
                Planner
                <ArrowUpRight className="size-3" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>

        {quickRoomOpen && (
          <div className="flex flex-col gap-3 border-t border-border pt-3">
            <DimensionField
              id="builder-room-w"
              label="Width"
              valueMm={room.widthMm}
              minMm={ROOM_DIMENSION_BOUNDS.widthMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.widthMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.widthMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(widthMm) => onChangeRoom({ ...room, widthMm })}
            />
            <DimensionField
              id="builder-room-d"
              label="Depth"
              valueMm={room.depthMm}
              minMm={ROOM_DIMENSION_BOUNDS.depthMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.depthMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.depthMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(depthMm) => onChangeRoom({ ...room, depthMm })}
            />
            <DimensionField
              id="builder-room-h"
              label="Ceiling"
              valueMm={room.ceilingMm}
              minMm={ROOM_DIMENSION_BOUNDS.ceilingMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.ceilingMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(ceilingMm) =>
                onChangeRoom({
                  ...room,
                  ceilingMm,
                  obstacles: {
                    ...room.obstacles,
                    lowBeamHeightMm:
                      room.obstacles.lowBeamHeightMm !== null
                        ? Math.min(room.obstacles.lowBeamHeightMm, ceilingMm)
                        : null,
                  },
                })
              }
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-foreground">Handedness</span>
              <div
                role="radiogroup"
                aria-label="Golfer Handedness"
                className="inline-flex rounded-full border border-input bg-secondary p-0.5"
              >
                {HANDEDNESS_OPTIONS.map((hand, index) => {
                  const selected = room.handedness === hand;
                  return (
                    <button
                      key={hand}
                      ref={(el) => {
                        handednessRefs.current[index] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      tabIndex={selected ? 0 : -1}
                      onClick={() => onChangeRoom({ ...room, handedness: hand })}
                      onKeyDown={(event) =>
                        handleRovingGroupKeyDown(event, HANDEDNESS_OPTIONS, index, handednessRefs.current, (nextHand) =>
                          onChangeRoom({ ...room, handedness: nextHand }),
                        )
                      }
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-medium capitalize",
                        selected
                          ? "bg-card font-semibold text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {hand}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <label htmlFor="builder-opener-toggle" className="text-xs font-medium text-foreground">
                Overhead Garage Opener
              </label>
              <Switch
                id="builder-opener-toggle"
                size="sm"
                checked={room.obstacles.hasOverheadGarageOpener}
                onCheckedChange={(checked) =>
                  onChangeRoom({
                    ...room,
                    obstacles: {
                      ...room.obstacles,
                      hasOverheadGarageOpener: checked,
                      ...(checked && room.obstacles.openerDropMm === undefined
                        ? { openerDropMm: DEFAULT_OVERHEAD_OPENER_DROP_MM }
                        : {}),
                    },
                  })
                }
              />
            </div>
          </div>
        )}
      </div>

      {/* 3. 5-Point Compatibility Live Check List */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">5-Point Compatibility Audit</h3>
          <Badge variant={report.overallStatus}>
            {report.overallStatus === "safe"
              ? "✓ All Clear"
              : report.overallStatus === "warn"
                ? "⚠ Review Notes"
                : "✕ Conflict"}
          </Badge>
        </div>

        <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background/40">
          {checks.map((check) => {
            const isOpen = expandedChecks[check.id] === true;
            return (
              <Collapsible
                key={check.id}
                open={isOpen}
                onOpenChange={(open) => setExpandedChecks((prev) => ({ ...prev, [check.id]: open }))}
              >
                <CollapsibleTrigger className="flex w-full items-start justify-between gap-2.5 p-3 text-left transition-colors hover:bg-muted/40">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <AuditStatusIcon status={check.status} />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-xs leading-4 font-semibold text-foreground">{check.title}</span>
                      <span className="text-xs leading-4 text-muted-foreground tabular-nums">{check.summary}</span>
                    </div>
                  </div>

                  {check.details.length > 0 && (
                    <span className="mt-0.5 shrink-0 text-muted-foreground">
                      {isOpen ? (
                        <ChevronUp className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      )}
                    </span>
                  )}
                </CollapsibleTrigger>

                {check.details.length > 0 && (
                  <CollapsibleContent className="border-t border-border/60 bg-card/60 px-3 py-2.5">
                    <ul className="flex list-disc flex-col gap-1 pl-4 text-xs leading-4 text-muted-foreground tabular-nums">
                      {check.details.map((detail, idx) => (
                        <li key={`${check.id}-d-${String(idx)}`}>{detail}</li>
                      ))}
                    </ul>
                  </CollapsibleContent>
                )}
              </Collapsible>
            );
          })}
        </div>
      </div>

      <Separator />

      {/* 4. Year-1 Upfront vs. 3-Year True Cost Dual Ledger */}
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-foreground">Ownership Cost Breakdown</h3>

        <div className="grid grid-cols-2 gap-2.5">
          <div className="flex flex-col gap-1 rounded-xl border border-border bg-background/60 p-3">
            <span className="text-[11px] leading-[14px] font-semibold text-muted-foreground uppercase">
              Year-1 Upfront
            </span>
            <span className="text-[26px] leading-[32px] font-bold text-foreground tabular-nums">
              {formatUsd(tco.year1TotalUsd)}
            </span>
            <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
              {formatUsd(tco.upfrontHardwareUsd)} gear + {formatUsd(tco.year1SubscriptionsUsd)} Yr-1 subs
            </span>
          </div>

          <div className="flex flex-col gap-1 rounded-xl border border-status-safe-stroke/50 bg-status-safe-bg p-3">
            <span className="text-[11px] leading-[14px] font-semibold text-status-safe-fg uppercase">
              3-Year True Cost
            </span>
            <span className="text-[26px] leading-[32px] font-bold text-status-safe-fg tabular-nums">
              {formatUsd(tco.threeYearTotalUsd)}
            </span>
            <span className="text-[11px] leading-[14px] text-status-safe-fg/90 tabular-nums">
              +{formatUsd(tco.years2To3SubscriptionsUsd)} Yrs 2–3 renewals
            </span>
          </div>
        </div>

        {/* Expandable Itemized Annual Ledger */}
        <Collapsible open={ledgerOpen} onOpenChange={setLedgerOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" size="xs" className="w-full justify-between">
              <span>
                {ledgerOpen
                  ? "Hide Itemized 3-Year Ledger"
                  : `View Itemized 3-Year Ledger (${tco.lineItems.length} lines)`}
              </span>
              {ledgerOpen ? (
                <ChevronUp className="size-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="size-3.5" aria-hidden="true" />
              )}
            </Button>
          </CollapsibleTrigger>

          <CollapsibleContent className="pt-2">
            {tco.lineItems.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                Select hardware or software slots on the left to itemize upfront MSRP and 3-year subscriptions.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background/40 px-3">
                {tco.lineItems.map((line, idx) => (
                  <div
                    key={`${line.label}-${String(idx)}`}
                    className="flex items-start justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-medium text-foreground">{line.label}</span>
                      <span className="text-[11px] leading-[14px] text-muted-foreground">{line.billingNote}</span>
                    </div>
                    <div className="flex shrink-0 flex-col items-end tabular-nums">
                      <span className="font-semibold text-foreground">
                        {line.missingMsrp ? "TBD" : formatUsd(line.threeYearTotalUsd)}
                      </span>
                      {(line.year1SubscriptionUsd > 0 || line.years2To3SubscriptionUsd > 0) && (
                        <span className="text-[11px] leading-[14px] text-muted-foreground">
                          Yr1 {formatUsd(line.year1SubscriptionUsd)} · Yrs2-3 {formatUsd(line.years2To3SubscriptionUsd)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>

      {/* 5. Multi-Retailer Compliant Outbound Purchase Buttons */}
      {selectedProducts.length > 0 && (
        <>
          <Separator />
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-foreground">Where to Buy Selected Gear</h3>

            <div className="flex flex-col gap-3">
              {selectedProducts.map(({ slotLabel, product }) => {
                const orderedListings = [...product.retailerListings].sort((a, b) => {
                  const prioA = sortedRetailers.find((r) => r.id === a.retailerId)?.priority ?? 999;
                  const prioB = sortedRetailers.find((r) => r.id === b.retailerId)?.priority ?? 999;
                  return prioA - prioB;
                });

                const categoryRouteSlug =
                  bundle.categories.find((c) => c.id === product.category)?.routeSlug ?? product.category;

                return (
                  <div
                    key={`${slotLabel}-${product.slug}`}
                    className="flex flex-col gap-2 rounded-xl border border-border bg-background/50 p-3"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {formatProductDisplayName(product)}
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">{slotLabel}</span>
                    </div>

                    {orderedListings.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        {orderedListings.map((listing, idx) => {
                          const outbound = buildRetailerOutboundLink(listing, bundle.retailers);
                          return (
                            <Button
                              key={`${listing.retailerId}-${String(idx)}`}
                              variant={idx === 0 ? "brand" : "outline"}
                              size="sm"
                              asChild
                              className="w-full justify-between"
                            >
                              <a href={outbound.url} target="_blank" rel={outbound.rel}>
                                <span className="truncate">{outbound.label}</span>
                                <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                              </a>
                            </Button>
                          );
                        })}
                      </div>
                    ) : (
                      <Button variant="outline" size="xs" asChild className="w-full justify-between">
                        <Link href={`/${categoryRouteSlug}/${product.slug}/`}>
                          <span>View Verified Specs &amp; Sources</span>
                          <ArrowUpRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
