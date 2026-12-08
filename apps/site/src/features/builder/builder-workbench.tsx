"use client";

import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, X, XCircle } from "lucide-react";
import { formatUsd } from "@golfsim/catalog";
import { evaluateSimBuild, formatRedditMarkdown, type SimBuildSelection } from "@golfsim/sim-core";
import { getCatalogBundle } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { useSyncedShareState } from "@/lib/use-synced-share-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { copyTextToClipboard, exportBlueprintShareCard } from "@/components/blueprint";
import { BuilderSlotList } from "./builder-slot-list";
import { BuilderSummarySidebar } from "./builder-summary-sidebar";
import { SlotPickerDialog } from "./slot-picker-dialog";
import type { BuilderSlotDefinition, BuilderSlotKey } from "./slot-metadata";

export function BuilderWorkbench() {
  const { unitSystem } = useUnitSystem();
  const bundle = useMemo(() => getCatalogBundle(), []);

  const {
    room,
    selection,
    shareQuery: encodedQuery,
    showRecoveryBanner,
    setRoom,
    setSelection,
    dismissRecoveryBanner,
  } = useSyncedShareState();

  const [activePickerSlot, setActivePickerSlot] = useState<BuilderSlotDefinition | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pickerSession, setPickerSession] = useState<number>(0);

  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copiedReddit, setCopiedReddit] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const report = useMemo(
    () => evaluateSimBuild(room, selection, bundle, unitSystem),
    [bundle, room, selection, unitSystem],
  );

  const handleOpenPicker = useCallback((slot: BuilderSlotDefinition) => {
    setActivePickerSlot(slot);
    setPickerSession((n) => n + 1);
    setPickerOpen(true);
  }, []);

  const handleSelectProduct = useCallback(
    (slot: BuilderSlotDefinition, slug: string) => {
      setSelection((prev) => {
        if (slot.slotKey === "projectorSlug") {
          const rest: Record<string, string | number | null | undefined> = { ...prev };
          delete rest.customThrowRatio;
          return {
            ...(rest as SimBuildSelection),
            projectorSlug: slug,
          };
        }
        return {
          ...prev,
          [slot.slotKey]: slug,
        };
      });
    },
    [setSelection],
  );

  const handleRemoveSlot = useCallback(
    (slotKey: BuilderSlotKey) => {
      setSelection((prev) => {
        const next: Record<string, string | number | null | undefined> = { ...prev };
        delete next[slotKey];
        return next as SimBuildSelection;
      });
    },
    [setSelection],
  );

  const handleClearAll = useCallback(() => {
    setSelection({});
  }, [setSelection]);

  const handleExportPng = useCallback(async () => {
    setIsExportingPng(true);
    setExportError(null);
    try {
      await exportBlueprintShareCard({
        report,
        unitSystem,
      });
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : "Unable to export PNG share card in this browser. Try Copy Reddit Markdown instead.",
      );
    } finally {
      setIsExportingPng(false);
    }
  }, [report, unitSystem]);

  const handleCopyReddit = useCallback(async () => {
    if (typeof window === "undefined") {
      return;
    }
    const shareUrl = `${window.location.origin}/builder/?${encodedQuery}`;
    const markdown = formatRedditMarkdown({
      room: report.effectiveRoom,
      selection,
      report,
      bundle,
      shareUrl,
      unitSystem,
    });
    const ok = await copyTextToClipboard(markdown);
    if (ok) {
      setCopyError(null);
      setCopiedReddit(true);
      window.setTimeout(() => setCopiedReddit(false), 2200);
    } else {
      setCopiedReddit(false);
      setCopyError("Clipboard access was blocked by your browser. Copy the build link from the address bar instead.");
    }
  }, [bundle, encodedQuery, report, selection, unitSystem]);

  const handleCopyLink = useCallback(async () => {
    if (typeof window === "undefined") {
      return;
    }
    const shareUrl = `${window.location.origin}/builder/?${encodedQuery}`;
    const ok = await copyTextToClipboard(shareUrl);
    if (ok) {
      setCopyError(null);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } else {
      setCopiedLink(false);
      setCopyError("Clipboard access was blocked by your browser. Copy the build URL directly from the address bar.");
    }
  }, [encodedQuery]);

  const activeCurrentSlug = activePickerSlot !== null ? selection[activePickerSlot.slotKey] : undefined;

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-4 pb-24 sm:px-6 lg:py-5 lg:pb-8">
      {/* Gentle Recovery Notice when partial/corrupted shared URL parameters were restored */}
      {showRecoveryBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg px-4 py-3 text-sm text-status-warn-fg"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>Some build link parameters were missing or invalid and have been restored to safe defaults.</span>
          </div>
          <button
            type="button"
            onClick={dismissRecoveryBanner}
            aria-label="Dismiss notice"
            className="rounded-md p-1 hover:bg-status-warn-fg/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main 2-Column Layout: Left 6-Slot List + Right 380px Sticky Compatibility & TCO Sidebar */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <BuilderSlotList
          report={report}
          bundle={bundle}
          unitSystem={unitSystem}
          onOpenPicker={handleOpenPicker}
          onRemoveSlot={handleRemoveSlot}
          onLoadSelection={setSelection}
          onClearAll={handleClearAll}
        />

        <BuilderSummarySidebar
          room={room}
          report={report}
          bundle={bundle}
          unitSystem={unitSystem}
          isExportingPng={isExportingPng}
          exportError={exportError}
          copyError={copyError}
          copiedReddit={copiedReddit}
          copiedLink={copiedLink}
          onChangeRoom={setRoom}
          onExportPng={handleExportPng}
          onCopyReddit={handleCopyReddit}
          onCopyLink={handleCopyLink}
        />
      </div>

      {/* Mobile Fixed Bottom Summary Strip (<1024px) */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-3 shadow-float backdrop-blur-xs lg:hidden">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <Badge variant={report.overallStatus}>
              {report.overallStatus === "safe" ? (
                <CheckCircle2 className="size-3" aria-hidden="true" />
              ) : report.overallStatus === "warn" ? (
                <AlertTriangle className="size-3" aria-hidden="true" />
              ) : (
                <XCircle className="size-3" aria-hidden="true" />
              )}
              {report.overallStatus === "safe" ? "Compatible" : report.overallStatus === "warn" ? "Notes" : "Conflict"}
            </Badge>
            <span className="text-xs text-muted-foreground tabular-nums">
              Yr-1 {formatUsd(report.tco.year1TotalUsd)}
            </span>
          </div>
          <span className="text-base font-bold text-foreground tabular-nums">
            3-Yr: {formatUsd(report.tco.threeYearTotalUsd)}
          </span>
        </div>

        <Button
          variant="brand"
          size="sm"
          onClick={() => {
            document.getElementById("builder-audit-sidebar")?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          Audit &amp; Buy
        </Button>
      </div>

      {/* Category Slot Picker Modal */}
      <SlotPickerDialog
        key={`${activePickerSlot?.slotKey ?? "none"}-${String(pickerSession)}`}
        open={pickerOpen}
        slot={activePickerSlot}
        currentSlug={activeCurrentSlug}
        room={report.effectiveRoom}
        referenceEnclosure={report.resolvedProducts.enclosure}
        bundle={bundle}
        unitSystem={unitSystem}
        onOpenChange={setPickerOpen}
        onSelectProduct={handleSelectProduct}
      />
    </div>
  );
}
