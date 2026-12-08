"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Share2,
  SlidersHorizontal,
  X,
  XCircle,
} from "lucide-react";
import { STANDARD_PARAM_KEYS, type CatalogProduct, type CategoryId } from "@golfsim/catalog";
import {
  ROOM_DIMENSION_BOUNDS,
  accessorySolvesOverheadOpener,
  evaluateRoom,
  evaluateSimBuild,
  getNumberParam,
  getStringParam,
  isAspectRatioId,
  normalizeCustomThrowRatio,
  recommendRoomRescues,
  type RoomRescueSuggestion,
  type RoomSpec,
  type SafetyStatus,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { getCatalogBundle } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { useSyncedShareState } from "@/lib/use-synced-share-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type BuilderSlotDefinition, type BuilderSlotKey } from "@/components/gear/slot-metadata";
import { SlotPickerDialog } from "@/components/gear/slot-picker-dialog";
import {
  RoomBlueprintSvg,
  copyTextToClipboard,
  exportBlueprintShareCard,
  formatBlueprintDimension,
  formatHandednessLabel,
  formatUnitAwareSummaryPill,
} from "@/components/blueprint";
import { PreviewHardwarePanel } from "./preview-hardware-panel";
import { RoomControlsPanel } from "./room-controls-panel";
import { RoomRescuePanel } from "./room-rescue-panel";
import { TierRecommendationsSection } from "./tier-recommendations-section";
import { RoomMonitorFitList } from "./room-monitor-fit-list";

function SummaryStatusIcon({ status }: { readonly status: SafetyStatus }) {
  switch (status) {
    case "safe":
      return <CheckCircle2 className="size-3.5 text-status-safe-fg" aria-hidden="true" />;
    case "warn":
      return <AlertTriangle className="size-3.5 text-status-warn-fg" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3.5 text-status-danger-fg" aria-hidden="true" />;
  }
}

export function CalculatorWorkbench() {
  const { unitSystem } = useUnitSystem();
  const bundle = useMemo(() => getCatalogBundle(), []);

  const {
    room,
    selection,
    shareQuery: roomQuery,
    showRecoveryBanner,
    setRoom,
    setSelection,
    dismissRecoveryBanner,
  } = useSyncedShareState();

  const deferredRoom = useDeferredValue(room);

  const [mobileControlsOpen, setMobileControlsOpen] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);
  const [activePickerSlot, setActivePickerSlot] = useState<BuilderSlotDefinition | null>(null);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [pickerSession, setPickerSession] = useState<number>(0);

  // Resolve selected hardware and filter out enclosure/mat overrides whose specs no longer match the user's controls,
  // sharing the exact same filtered selection between screen blueprint rendering and PNG share card export.
  const {
    evaluation,
    filteredSelection,
    selectedMonitor,
    selectedProjector,
    selectedEnclosure,
    selectedMat,
    selectedAccessory,
    openerSolvedByAccessory,
    effectiveCustomThrowRatio,
  } = useMemo(() => {
    const findItem = (category: CategoryId, slug: string | null | undefined): CatalogProduct | null => {
      if (!slug) {
        return null;
      }
      return bundle.products.find((p) => p.category === category && p.slug === slug) ?? null;
    };

    const resolvedMonitor = findItem("launch-monitor", selection.launchMonitorSlug);
    const resolvedProjector = findItem("projector", selection.projectorSlug);
    const resolvedEnclosure = findItem("enclosure", selection.enclosureSlug);
    const resolvedMat = findItem("mat", selection.matSlug);
    const resolvedAccessory = findItem("accessory", selection.accessorySlug);
    const solvesOpener = room.obstacles.hasOverheadGarageOpener && accessorySolvesOverheadOpener(resolvedAccessory);

    const enclosureAspect = getStringParam(resolvedEnclosure, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
    const enclosureForEval =
      resolvedEnclosure !== null && (enclosureAspect === null || enclosureAspect === room.targetAspectRatio)
        ? resolvedEnclosure
        : null;

    const matThickness = getNumberParam(resolvedMat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    const matForEval =
      resolvedMat !== null && (matThickness === null || Math.round(matThickness) === room.matThicknessMm)
        ? resolvedMat
        : null;

    const activeCustomThrow = resolvedProjector === null ? normalizeCustomThrowRatio(selection.customThrowRatio) : null;

    const restSelection: Record<string, string | number | null | undefined> = { ...selection };
    delete restSelection.enclosureSlug;
    delete restSelection.matSlug;
    delete restSelection.customThrowRatio;
    const nextFilteredSelection: SimBuildSelection = {
      ...(restSelection as SimBuildSelection),
      ...(enclosureForEval !== null && selection.enclosureSlug !== undefined
        ? { enclosureSlug: selection.enclosureSlug }
        : {}),
      ...(matForEval !== null && selection.matSlug !== undefined ? { matSlug: selection.matSlug } : {}),
      ...(activeCustomThrow !== null ? { customThrowRatio: activeCustomThrow } : {}),
    };

    const roomForEval = solvesOpener
      ? {
          ...room,
          obstacles: {
            ...room.obstacles,
            hasOverheadGarageOpener: false,
          },
        }
      : room;

    const nextEvaluation = evaluateRoom(roomForEval, {
      launchMonitor: resolvedMonitor,
      projector: resolvedProjector,
      enclosure: enclosureForEval,
      mat: matForEval,
      customThrowRatio: activeCustomThrow,
      unitSystem,
    });

    return {
      evaluation: nextEvaluation,
      filteredSelection: nextFilteredSelection,
      selectedMonitor: resolvedMonitor,
      selectedProjector: resolvedProjector,
      selectedEnclosure: enclosureForEval,
      selectedMat: matForEval,
      selectedAccessory: resolvedAccessory,
      openerSolvedByAccessory: solvesOpener,
      effectiveCustomThrowRatio: activeCustomThrow,
    };
  }, [bundle.products, room, selection, unitSystem]);

  const rescues = useMemo(
    () => recommendRoomRescues(room, bundle, { selection, unitSystem }),
    [bundle, room, selection, unitSystem],
  );

  // Any remaining obstacle not already represented in the rescue panel stays visible as a compact strip
  const uncoveredObstacles = useMemo(
    () =>
      evaluation.obstacles.filter((conflict) => {
        if (conflict.kind === "overhead_garage_opener") {
          return !rescues.some((r) => r.id === "jackshaft_opener");
        }
        if (conflict.kind === "low_beam_or_duct") {
          return !rescues.some((r) => r.id === "low_beam_baffle");
        }
        if (conflict.kind === "side_clearance_squeeze") {
          return !rescues.some((r) => r.id === "narrow_offset" || r.id === "reclaim_side_clearance");
        }
        return true;
      }),
    [evaluation.obstacles, rescues],
  );

  // Debounce screen-reader live announcement of conclusion pills while sliders are dragged
  const liveSummaryText = useMemo(
    () => evaluation.summaryPills.map((pill) => formatUnitAwareSummaryPill(pill, evaluation, unitSystem)).join(". "),
    [evaluation, unitSystem],
  );
  const [announcedSummary, setAnnouncedSummary] = useState<string>("");
  const initialSummaryRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialSummaryRef.current === null) {
      initialSummaryRef.current = liveSummaryText;
      return;
    }
    const timerId = window.setTimeout(() => {
      setAnnouncedSummary(liveSummaryText);
    }, 300);
    return () => window.clearTimeout(timerId);
  }, [liveSummaryText]);

  const handleApplyRescue = useCallback(
    (rescue: RoomRescueSuggestion) => {
      const roomPatch = rescue.roomPatch;
      if (roomPatch !== undefined) {
        setRoom((prev) => ({
          ...prev,
          ...(roomPatch.widthMm !== undefined ? { widthMm: roomPatch.widthMm } : {}),
          ...(roomPatch.depthMm !== undefined ? { depthMm: roomPatch.depthMm } : {}),
          ...(roomPatch.ceilingMm !== undefined ? { ceilingMm: roomPatch.ceilingMm } : {}),
          ...(roomPatch.matThicknessMm !== undefined ? { matThicknessMm: roomPatch.matThicknessMm } : {}),
          ...(roomPatch.handedness !== undefined ? { handedness: roomPatch.handedness } : {}),
          ...(roomPatch.targetAspectRatio !== undefined ? { targetAspectRatio: roomPatch.targetAspectRatio } : {}),
          ...(roomPatch.obstacles !== undefined
            ? {
                obstacles: {
                  ...prev.obstacles,
                  ...roomPatch.obstacles,
                },
              }
            : {}),
        }));
      }

      const selPatch = rescue.selectionPatch;
      if (selPatch !== undefined) {
        setSelection((prev) => ({
          ...prev,
          ...(selPatch.matSlug !== undefined ? { matSlug: selPatch.matSlug } : {}),
          ...(selPatch.accessorySlug !== undefined ? { accessorySlug: selPatch.accessorySlug } : {}),
        }));
      }
    },
    [setRoom, setSelection],
  );

  const handleClearAccessory = useCallback(() => {
    setSelection((prev) => {
      const next: Record<string, string | number | null | undefined> = { ...prev };
      delete next.accessorySlug;
      return next as SimBuildSelection;
    });
  }, [setSelection]);

  const handleRoomControlChange = useCallback(
    (nextRoom: RoomSpec) => {
      setRoom(nextRoom);
      setSelection((prev) => {
        let changed = false;
        const nextSel: Record<string, string | number | null | undefined> = { ...prev };
        if (nextRoom.targetAspectRatio !== room.targetAspectRatio && prev.enclosureSlug) {
          const currentEnc = bundle.products.find((p) => p.category === "enclosure" && p.slug === prev.enclosureSlug);
          const encAspect = getStringParam(currentEnc, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
          if (encAspect !== null && encAspect !== nextRoom.targetAspectRatio) {
            delete nextSel.enclosureSlug;
            changed = true;
          }
        }
        if (nextRoom.matThicknessMm !== room.matThicknessMm && prev.matSlug) {
          const currentMat = bundle.products.find((p) => p.category === "mat" && p.slug === prev.matSlug);
          const matThick = getNumberParam(currentMat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
          if (matThick !== null && Math.round(matThick) !== nextRoom.matThicknessMm) {
            delete nextSel.matSlug;
            changed = true;
          }
        }
        return changed ? (nextSel as SimBuildSelection) : prev;
      });
    },
    [bundle.products, room.matThicknessMm, room.targetAspectRatio, setRoom, setSelection],
  );

  const handleOpenPreviewPicker = useCallback((slot: BuilderSlotDefinition) => {
    setActivePickerSlot(slot);
    setPickerSession((n) => n + 1);
    setPickerOpen(true);
  }, []);

  const handleSelectPreviewProduct = useCallback(
    (slot: BuilderSlotDefinition, slug: string) => {
      const chosen = bundle.products.find((p) => p.category === slot.categoryId && p.slug === slug) ?? null;

      if (slot.slotKey === "enclosureSlug" && chosen !== null) {
        const aspect = getStringParam(chosen, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
        if (aspect !== null && isAspectRatioId(aspect)) {
          setRoom((prev) => ({ ...prev, targetAspectRatio: aspect }));
        }
      } else if (slot.slotKey === "matSlug" && chosen !== null) {
        const thickness = getNumberParam(chosen, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
        if (thickness !== null) {
          const clampedThickness = Math.min(
            ROOM_DIMENSION_BOUNDS.matThicknessMm.maxMm,
            Math.max(ROOM_DIMENSION_BOUNDS.matThicknessMm.minMm, Math.round(thickness)),
          );
          setRoom((prev) => ({ ...prev, matThicknessMm: clampedThickness }));
        }
      }

      setSelection((prev) => {
        if (slot.slotKey === "projectorSlug") {
          const next: Record<string, string | number | null | undefined> = { ...prev };
          delete next.customThrowRatio;
          return {
            ...(next as SimBuildSelection),
            projectorSlug: slug,
          };
        }
        return {
          ...prev,
          [slot.slotKey]: slug,
        };
      });
    },
    [bundle.products, setRoom, setSelection],
  );

  const handleClearPreviewSlot = useCallback(
    (slotKey: BuilderSlotKey) => {
      setSelection((prev) => {
        const next: Record<string, string | number | null | undefined> = { ...prev };
        delete next[slotKey];
        return next as SimBuildSelection;
      });
    },
    [setSelection],
  );

  const handleChangeCustomThrowRatio = useCallback(
    (nextRatio: number | null) => {
      setSelection((prev) => {
        const next: Record<string, string | number | null | undefined> = { ...prev };
        if (nextRatio === null) {
          delete next.customThrowRatio;
        } else {
          next.customThrowRatio = nextRatio;
        }
        return next as SimBuildSelection;
      });
    },
    [setSelection],
  );

  const handleClearAllPreview = useCallback(() => {
    setSelection((prev) => {
      const next: Record<string, string | number | null | undefined> = { ...prev };
      delete next.launchMonitorSlug;
      delete next.projectorSlug;
      delete next.enclosureSlug;
      delete next.matSlug;
      delete next.customThrowRatio;
      return next as SimBuildSelection;
    });
  }, [setSelection]);

  const handlePreviewMonitorFromList = useCallback(
    (slug: string | null) => {
      setSelection((prev) => {
        const next: Record<string, string | number | null | undefined> = { ...prev };
        if (slug === null) {
          delete next.launchMonitorSlug;
        } else {
          next.launchMonitorSlug = slug;
        }
        return next as SimBuildSelection;
      });
      if (slug !== null && typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          document.getElementById("blueprint-preview-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
    },
    [setSelection],
  );

  const handleToggleMobileSummaryBar = useCallback(() => {
    setMobileControlsOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== "undefined") {
        window.requestAnimationFrame(() => {
          document.getElementById("room-controls-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
      return next;
    });
  }, []);

  const handleCopyShareLink = useCallback(async () => {
    if (typeof window === "undefined") {
      return;
    }
    const fullUrl = `${window.location.origin}/calculator/?${roomQuery}`;
    const ok = await copyTextToClipboard(fullUrl);
    if (ok) {
      setCopyError(null);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } else {
      setCopiedLink(false);
      setCopyError("Clipboard access was blocked by your browser. Copy the room link directly from the address bar.");
    }
  }, [roomQuery]);

  const handleExportBlueprintPng = useCallback(async () => {
    setIsExportingPng(true);
    setCopyError(null);
    try {
      const buildReport = evaluateSimBuild(room, filteredSelection, bundle, unitSystem);
      await exportBlueprintShareCard({
        report: buildReport,
        unitSystem,
      });
    } catch (err) {
      setCopyError(err instanceof Error ? err.message : "Unable to export PNG blueprint in this browser.");
    } finally {
      setIsExportingPng(false);
    }
  }, [bundle, filteredSelection, room, unitSystem]);

  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-5 pt-2.5 pb-4 sm:px-6 lg:gap-6 lg:py-5">
      {/* Gentle Recovery Notice when partial/corrupted shared URL parameters were restored */}
      {showRecoveryBanner && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg px-4 py-3 text-sm text-status-warn-fg"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Some link parameters could not be recognized and were restored to default single-car garage dimensions.
            </span>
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

      {/* Top Action Toolbar Row (Desktop >=1024px; on <1024px compact actions sit in the Blueprint card header to save above-the-fold space) */}
      <div className="hidden flex-wrap items-center justify-end gap-2 lg:flex">
        <Button variant="outline" size="sm" onClick={handleCopyShareLink}>
          {copiedLink ? (
            <>
              <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />
              Blueprint Link Copied
            </>
          ) : (
            <>
              <Share2 className="size-3.5" aria-hidden="true" />
              Share Build URL
            </>
          )}
        </Button>

        <Button variant="brand" size="sm" asChild>
          <Link href={`/builder/?${roomQuery}`}>
            Open in Sim Builder
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {copyError !== null && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-status-warn-stroke/60 bg-status-warn-bg px-4 py-2.5 text-xs text-status-warn-fg"
        >
          <span>{copyError}</span>
          <button
            type="button"
            onClick={() => setCopyError(null)}
            aria-label="Dismiss copy notice"
            className="rounded-md p-0.5 hover:bg-status-warn-fg/10"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Workbench:
          - Desktop (>=1024px): 360px Sticky Left Controls + Right Adaptive Blueprint -> Pills & Rescues -> 3-Tier Builds -> Monitor Fit
          - Mobile/Tablet (<1024px): Room Summary Bar -> Conclusion Pills & 1st Rescue -> Dual-View Blueprint -> Collapsible Controls -> Tiers -> Monitors */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-x-6 lg:gap-y-8">
        {/* Mobile Room Summary Bar (<1024px) */}
        <button
          type="button"
          aria-expanded={mobileControlsOpen}
          aria-controls="room-controls-panel"
          onClick={handleToggleMobileSummaryBar}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-2.5 text-left transition-colors hover:border-foreground/40 lg:hidden"
        >
          <span className="truncate text-xs leading-4 font-semibold text-foreground tabular-nums">
            {formatBlueprintDimension(room.widthMm, unitSystem)} × {formatBlueprintDimension(room.depthMm, unitSystem)}{" "}
            × {formatBlueprintDimension(room.ceilingMm, unitSystem)} ·{" "}
            {formatBlueprintDimension(room.golferHeightMm, unitSystem)} · {formatHandednessLabel(room.handedness)}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-brand">
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            {mobileControlsOpen ? "Hide" : "Edit"}
            {mobileControlsOpen ? (
              <ChevronUp className="size-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3.5" aria-hidden="true" />
            )}
          </span>
        </button>

        {/* Dual-View 2D Engineering Blueprint + Preview Hardware + Conclusion Pills + Room Rescues
            Mobile (<1024px): Conclusion Pills & 1st Rescue appear ABOVE the blueprint right after the Room Summary Bar.
            Desktop (>=1024px): Blueprint Header & Preview Hardware -> Blueprint -> Conclusion Pills & Rescues. */}
        <section
          id="blueprint-preview-section"
          aria-label="2D Engineering Blueprint and Clearance Verdict"
          className="flex min-w-0 flex-col gap-3.5 rounded-2xl border border-border bg-card p-3.5 sm:p-5 lg:col-start-2 lg:row-start-1 lg:gap-4"
        >
          <div className="order-4 flex flex-wrap items-center justify-between gap-2 lg:order-1">
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-base leading-6 font-semibold text-foreground">
                Dual-View 2D Room &amp; Light-Cone Blueprint
              </h2>
              <span className="text-xs text-muted-foreground tabular-nums">
                ({formatBlueprintDimension(evaluation.optics.screenViewableWidthMm, unitSystem)} ×{" "}
                {formatBlueprintDimension(evaluation.optics.screenViewableHeightMm, unitSystem)} viewable{" "}
                {evaluation.optics.aspectRatio})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <Button
                variant={copiedLink ? "outline" : "brand"}
                size="xs"
                onClick={handleCopyShareLink}
                aria-label="Copy shareable room and blueprint URL"
              >
                {copiedLink ? (
                  <>
                    <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />
                    Link Copied!
                  </>
                ) : (
                  <>
                    <Share2 className="size-3.5" aria-hidden="true" />
                    <span className="lg:hidden">Share</span>
                    <span className="hidden lg:inline">Copy Shareable URL</span>
                  </>
                )}
              </Button>

              <Button
                variant="outline"
                size="xs"
                loading={isExportingPng}
                onClick={handleExportBlueprintPng}
                aria-label="Download 1600x1000 PNG blueprint share card"
                className="justify-center tabular-nums lg:min-w-[104px]"
              >
                {!isExportingPng && <Download className="size-3.5" aria-hidden="true" />}
                <span>Export PNG</span>
              </Button>

              <Button variant="outline" size="xs" asChild className="lg:hidden">
                <Link href={`/builder/?${roomQuery}`}>
                  Sim Builder
                  <ArrowRight className="size-3" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>

          <div className="order-5 lg:order-2">
            <PreviewHardwarePanel
              room={room}
              evaluation={evaluation}
              selectedMonitor={selectedMonitor}
              selectedProjector={selectedProjector}
              selectedEnclosure={selectedEnclosure}
              selectedMat={selectedMat}
              customThrowRatio={effectiveCustomThrowRatio}
              unitSystem={unitSystem}
              onOpenPicker={handleOpenPreviewPicker}
              onClearSlot={handleClearPreviewSlot}
              onChangeCustomThrowRatio={handleChangeCustomThrowRatio}
              onClearAll={handleClearAllPreview}
            />
          </div>

          <div className="order-6 lg:order-3">
            <RoomBlueprintSvg evaluation={evaluation} unitSystem={unitSystem} />
          </div>

          {/* Conclusion Summary Pills Row + Debounced Screen-Reader Live Region */}
          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {announcedSummary}
          </p>
          <div className="order-1 flex flex-wrap items-center gap-1.5 lg:order-4 lg:gap-2 lg:pt-1">
            {evaluation.summaryPills.map((pill) => (
              <Badge key={pill.id} variant={pill.status} className="px-2.5 py-0.5 text-xs tabular-nums lg:px-3 lg:py-1">
                <SummaryStatusIcon status={pill.status} />
                {formatUnitAwareSummaryPill(pill, evaluation, unitSystem)}
              </Badge>
            ))}
          </div>

          {/* 1-Click Room Rescue Suggestions & Applied Accessory Banner */}
          <RoomRescuePanel
            rescues={rescues}
            appliedAccessory={selectedAccessory}
            openerSolvedByAccessory={openerSolvedByAccessory}
            bundle={bundle}
            unitSystem={unitSystem}
            onApplyRescue={handleApplyRescue}
            onClearAccessory={handleClearAccessory}
            className="order-2 lg:order-5 lg:pt-1"
          />

          {/* Any Remaining Uncovered Obstacle Warnings */}
          {uncoveredObstacles.length > 0 && (
            <div className="order-3 flex flex-col gap-2.5 lg:order-6 lg:pt-1">
              {uncoveredObstacles.map((conflict) => {
                const isDanger = conflict.severity === "danger";
                return (
                  <div
                    key={conflict.kind}
                    className={
                      isDanger
                        ? "flex items-start gap-2.5 rounded-xl border border-status-danger-stroke/55 bg-status-danger-bg p-3.5 text-status-danger-fg"
                        : "flex items-start gap-2.5 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg p-3.5 text-status-warn-fg"
                    }
                  >
                    {isDanger ? (
                      <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    )}
                    <div className="flex flex-col gap-0.5">
                      <span className="text-xs leading-4 font-semibold">{conflict.title}</span>
                      <p className="text-xs leading-4 opacity-90">{conflict.detail}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Controls Panel: Sticky Left Column on Desktop, Collapsible (Default Closed) Below Blueprint on Mobile */}
        <RoomControlsPanel
          room={room}
          unitSystem={unitSystem}
          onChangeRoom={handleRoomControlChange}
          mobileOpen={mobileControlsOpen}
          onMobileOpenChange={setMobileControlsOpen}
          className="lg:col-start-1 lg:row-start-1 lg:row-span-3 lg:self-start"
        />

        {/* 3-Tier Room-Matched Full Builds (deferred during slider drag) */}
        <div className="min-w-0 lg:col-start-2 lg:row-start-2">
          <TierRecommendationsSection
            room={deferredRoom}
            selection={selection}
            bundle={bundle}
            unitSystem={unitSystem}
          />
        </div>

        {/* Compatible vs Eliminated Launch Monitors (deferred during slider drag) */}
        <div className="min-w-0 lg:col-start-2 lg:row-start-3">
          <RoomMonitorFitList
            room={deferredRoom}
            selection={selection}
            bundle={bundle}
            unitSystem={unitSystem}
            onPreviewMonitor={handlePreviewMonitorFromList}
          />
        </div>
      </div>

      {/* Shared Gear Picker Dialog for Preview Hardware Slots */}
      <SlotPickerDialog
        key={`${activePickerSlot?.slotKey ?? "none"}-${String(pickerSession)}`}
        open={pickerOpen}
        slot={activePickerSlot}
        currentSlug={activePickerSlot !== null ? selection[activePickerSlot.slotKey] : undefined}
        room={evaluation.room}
        referenceEnclosure={selectedEnclosure}
        bundle={bundle}
        unitSystem={unitSystem}
        onOpenChange={setPickerOpen}
        onSelectProduct={handleSelectPreviewProduct}
      />
    </div>
  );
}
