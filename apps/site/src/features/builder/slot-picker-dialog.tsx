"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Box, Check, CheckCircle2, Search, XCircle } from "lucide-react";
import type { CatalogBundle, CatalogProduct, UnitSystem } from "@golfsim/catalog";
import {
  checkProductRoomFit,
  formatProductDisplayName,
  type ProductRoomFitResult,
  type RoomSpec,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";
import { extractProductSpaceSpecs, formatProductPriceSummary, type BuilderSlotDefinition } from "./slot-metadata";

export interface SlotPickerDialogProps {
  readonly open: boolean;
  readonly slot: BuilderSlotDefinition | null;
  readonly currentSlug: string | null | undefined;
  readonly room: RoomSpec;
  readonly referenceEnclosure: CatalogProduct | null;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelectProduct: (slot: BuilderSlotDefinition, slug: string) => void;
}

export function SlotPickerDialog({
  open,
  slot,
  currentSlug,
  room,
  referenceEnclosure,
  bundle,
  unitSystem,
  onOpenChange,
  onSelectProduct,
}: SlotPickerDialogProps) {
  const scopeIdentity = `${String(open)}:${slot?.slotKey ?? "none"}`;
  const [prevScopeIdentity, setPrevScopeIdentity] = useState<string>(scopeIdentity);
  const [query, setQuery] = useState<string>("");
  const [fitsRoomOnly, setFitsRoomOnly] = useState<boolean>(true);

  // Reset keyword filter and re-enable "Fits My Room Only" whenever switching slots or reopening
  if (scopeIdentity !== prevScopeIdentity) {
    setPrevScopeIdentity(scopeIdentity);
    if (open) {
      setQuery("");
      setFitsRoomOnly(true);
    }
  }

  const candidates = useMemo(() => {
    if (slot === null) {
      return [];
    }
    const pool = bundle.products.filter(
      (item) => item.category === slot.categoryId && item.availability !== "discontinued",
    );

    return pool
      .map((product): { readonly product: CatalogProduct; readonly fit: ProductRoomFitResult } => ({
        product,
        fit: checkProductRoomFit(
          product,
          room,
          slot.categoryId === "enclosure" ? null : referenceEnclosure,
          unitSystem,
        ),
      }))
      .sort((a, b) => {
        if (a.fit.fits !== b.fit.fits) {
          return a.fit.fits ? -1 : 1;
        }
        return (a.product.msrpUsd ?? 999999) - (b.product.msrpUsd ?? 999999);
      });
  }, [bundle.products, referenceEnclosure, room, slot, unitSystem]);

  const fittingCount = useMemo(() => candidates.filter((item) => item.fit.fits).length, [candidates]);

  const filtered = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return candidates.filter(({ product, fit }) => {
      if (fitsRoomOnly && !fit.fits) {
        return false;
      }
      if (normalizedQuery.length === 0) {
        return true;
      }
      const haystack = `${product.brandName} ${product.modelName} ${product.slug}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [candidates, fitsRoomOnly, query]);

  if (slot === null) {
    return null;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Select {slot.label}</DialogTitle>
          <DialogDescription className="tabular-nums">
            Bound room: {formatBlueprintDimension(room.widthMm, unitSystem)} W ×{" "}
            {formatBlueprintDimension(room.depthMm, unitSystem)} D ×{" "}
            {formatBlueprintDimension(room.ceilingMm, unitSystem)} H ({fittingCount} of {candidates.length} models fit)
          </DialogDescription>
        </DialogHeader>

        {/* Search & "Fits My Room Only" Toggle Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              placeholder={`Search ${slot.label.toLowerCase()} brand or model...`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
            />
          </div>

          <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-full border border-input bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground select-none">
            <Switch size="sm" checked={fitsRoomOnly} onCheckedChange={setFitsRoomOnly} />
            <span>Fits My Room Only</span>
          </label>
        </div>

        {/* Scrollable Candidate List */}
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-background/50 p-8 text-center">
              <p className="text-sm font-semibold text-foreground">0 matches for your filters</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {fitsRoomOnly && candidates.length > fittingCount && (
                  <Button variant="outline" size="pill" onClick={() => setFitsRoomOnly(false)}>
                    Show All {candidates.length} Models (Include Non-Fitting)
                  </Button>
                )}
                {query.trim().length > 0 && (
                  <Button variant="outline" size="pill" onClick={() => setQuery("")}>
                    Clear Keyword &ldquo;{query.trim()}&rdquo;
                  </Button>
                )}
              </div>
            </div>
          ) : (
            filtered.map(({ product, fit }) => {
              const isSelected = currentSlug === product.slug;
              const specs = extractProductSpaceSpecs(product, unitSystem);
              const priceInfo = formatProductPriceSummary(product);
              const firstImage = product.images[0];

              return (
                <div
                  key={product.slug}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-foreground/35 sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-tile">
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
                    </div>

                    <div className="flex min-w-0 flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="line-clamp-2 text-sm font-semibold text-foreground">
                          {formatProductDisplayName(product)}
                        </span>
                        {fit.status === "safe" ? (
                          <Badge variant="safe">
                            <CheckCircle2 className="size-3" aria-hidden="true" />
                            Fits Room
                          </Badge>
                        ) : fit.status === "warn" ? (
                          <Badge variant="warn">
                            <AlertTriangle className="size-3" aria-hidden="true" />
                            Caution
                          </Badge>
                        ) : (
                          <Badge variant="danger">
                            <XCircle className="size-3" aria-hidden="true" />
                            Room Conflict
                          </Badge>
                        )}
                      </div>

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

                      {fit.reasons[0] !== undefined && (
                        <p
                          className={
                            fit.fits
                              ? "text-xs leading-4 text-status-warn-fg"
                              : "text-xs leading-4 text-status-danger-fg"
                          }
                        >
                          {fit.reasons[0]}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                    <div className="flex flex-col items-start sm:items-end">
                      <span className="text-sm font-bold text-foreground tabular-nums">{priceInfo.primaryPrice}</span>
                      {priceInfo.subNote !== null && (
                        <span className="text-[11px] leading-[14px] text-muted-foreground tabular-nums">
                          {priceInfo.subNote}
                        </span>
                      )}
                    </div>

                    <Button
                      variant={isSelected ? "secondary" : "brand"}
                      size="sm"
                      onClick={() => {
                        onSelectProduct(slot, product.slug);
                        onOpenChange(false);
                      }}
                    >
                      {isSelected ? (
                        <>
                          <Check className="size-3.5" aria-hidden="true" />
                          Selected
                        </>
                      ) : (
                        "Select"
                      )}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
