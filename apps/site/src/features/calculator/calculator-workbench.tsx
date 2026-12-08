"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, CheckCircle2, Download, Share2, Wrench, X, XCircle } from "lucide-react";
import { STANDARD_PARAM_KEYS, type CatalogProduct, type CategoryId } from "@golfsim/catalog";
import {
  encodeShareState,
  evaluateRoom,
  evaluateSimBuild,
  getNumberParam,
  getStringParam,
  type SafetyStatus,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { getCatalogBundle } from "@/lib/catalog-data";
import { useUnitSystem } from "@/lib/unit-context";
import { useSyncedShareState } from "@/lib/use-synced-share-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  RoomBlueprintSvg,
  copyTextToClipboard,
  exportBlueprintShareCard,
  formatBlueprintDimension,
  formatUnitAwareSummaryPill,
} from "@/components/blueprint";
import { RoomControlsPanel } from "./room-controls-panel";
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
    dismissRecoveryBanner,
  } = useSyncedShareState();

  const deferredRoom = useDeferredValue(room);

  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState<boolean>(false);

  // Resolve selected hardware and filter out enclosure/mat overrides whose specs no longer match the user's controls,
  // sharing the exact same filtered selection between screen blueprint rendering and PNG share card export.
  const { evaluation, filteredSelection } = useMemo(() => {
    const findItem = (category: CategoryId, slug: string | null | undefined): CatalogProduct | null => {
      if (!slug) {
        return null;
      }
      return bundle.products.find((p) => p.category === category && p.slug === slug) ?? null;
    };

    const selectedMonitor = findItem("launch-monitor", selection.launchMonitorSlug);
    const selectedProjector = findItem("projector", selection.projectorSlug);
    const selectedEnclosure = findItem("enclosure", selection.enclosureSlug);
    const selectedMat = findItem("mat", selection.matSlug);

    const enclosureAspect = getStringParam(selectedEnclosure, STANDARD_PARAM_KEYS.enclosure.aspectRatio);
    const enclosureForEval =
      selectedEnclosure !== null && (enclosureAspect === null || enclosureAspect === room.targetAspectRatio)
        ? selectedEnclosure
        : null;

    const matThickness = getNumberParam(selectedMat, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
    const matForEval =
      selectedMat !== null && (matThickness === null || Math.round(matThickness) === room.matThicknessMm)
        ? selectedMat
        : null;

    const { enclosureSlug, matSlug, ...restSelection } = selection;
    const nextFilteredSelection: SimBuildSelection = {
      ...restSelection,
      ...(enclosureForEval !== null && enclosureSlug !== undefined ? { enclosureSlug } : {}),
      ...(matForEval !== null && matSlug !== undefined ? { matSlug } : {}),
    };

    const nextEvaluation = evaluateRoom(room, {
      launchMonitor: selectedMonitor,
      projector: selectedProjector,
      enclosure: enclosureForEval,
      mat: matForEval,
      unitSystem,
    });

    return {
      evaluation: nextEvaluation,
      filteredSelection: nextFilteredSelection,
    };
  }, [bundle.products, room, selection, unitSystem]);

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

  // Find a wall-mounted jackshaft opener in the catalog if present for quick jump
  const jackshaftProduct = useMemo(
    () =>
      bundle.products.find(
        (item) =>
          item.category === "accessory" &&
          (item.slug.includes("jackshaft") || item.modelName.toLowerCase().includes("jackshaft")),
      ) ?? null,
    [bundle.products],
  );

  const accessoryRouteSlug = useMemo(
    () => bundle.categories.find((cat) => cat.id === "accessory")?.routeSlug ?? "accessories",
    [bundle.categories],
  );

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
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-4 sm:px-6 lg:py-5">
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

      {/* Top Action Toolbar Row */}
      <div className="flex flex-wrap items-center justify-end gap-2">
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

      {/* Main 2-Column Workbench: 360px Left Sticky Controls + Right Adaptive Blueprint & Recommendations */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <RoomControlsPanel room={room} unitSystem={unitSystem} onChangeRoom={setRoom} />

        <div className="flex min-w-0 flex-col gap-8">
          {/* Upper Right: Dual-View 2D Engineering Blueprint + Summary Pills + Obstacle Warnings */}
          <section
            aria-label="2D Engineering Blueprint and Clearance Verdict"
            className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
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

              <div className="flex flex-wrap items-center gap-2">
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
                      Copy Shareable URL
                    </>
                  )}
                </Button>

                <Button
                  variant="outline"
                  size="xs"
                  loading={isExportingPng}
                  onClick={handleExportBlueprintPng}
                  aria-label="Download 1600x1000 PNG blueprint share card"
                  className="min-w-[104px] justify-center tabular-nums"
                >
                  {!isExportingPng && <Download className="size-3.5" aria-hidden="true" />}
                  <span>Export PNG</span>
                </Button>
              </div>
            </div>

            <RoomBlueprintSvg evaluation={evaluation} unitSystem={unitSystem} />

            {/* Conclusion Summary Pills Row + Debounced Screen-Reader Live Region */}
            <p className="sr-only" aria-live="polite" aria-atomic="true">
              {announcedSummary}
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {evaluation.summaryPills.map((pill) => (
                <Badge key={pill.id} variant={pill.status} className="px-3 py-1 text-xs tabular-nums">
                  <SummaryStatusIcon status={pill.status} />
                  {formatUnitAwareSummaryPill(pill, evaluation, unitSystem)}
                </Badge>
              ))}
            </div>

            {/* Obstacle Conflict Alert Strips with Direct Jackshaft Opener Action */}
            {evaluation.obstacles.length > 0 && (
              <div className="flex flex-col gap-2.5 pt-1">
                {evaluation.obstacles.map((conflict) => {
                  const isDanger = conflict.severity === "danger";
                  const isOpener = conflict.kind === "overhead_garage_opener";

                  return (
                    <div
                      key={conflict.kind}
                      className={
                        isDanger
                          ? "flex flex-col justify-between gap-3 rounded-xl border border-status-danger-stroke/55 bg-status-danger-bg p-3.5 text-status-danger-fg sm:flex-row sm:items-center"
                          : "flex flex-col justify-between gap-3 rounded-xl border border-dashed border-status-warn-stroke/65 bg-status-warn-bg p-3.5 text-status-warn-fg sm:flex-row sm:items-center"
                      }
                    >
                      <div className="flex items-start gap-2.5">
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

                      {isOpener && (
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          {jackshaftProduct !== null ? (
                            <Button variant="outline" size="xs" asChild className="bg-card text-foreground">
                              <Link
                                href={`/builder/?${encodeShareState({
                                  room,
                                  selection: {
                                    ...selection,
                                    accessorySlug: jackshaftProduct.slug,
                                  },
                                })}`}
                              >
                                <Wrench className="size-3" aria-hidden="true" />
                                Add Jackshaft Opener
                              </Link>
                            </Button>
                          ) : null}
                          <Button variant="outline" size="xs" asChild className="bg-card text-foreground">
                            <Link href={`/${accessoryRouteSlug}/`}>
                              <Wrench className="size-3" aria-hidden="true" />
                              View Side-Mount Openers
                            </Link>
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Lower Right Part A: 3-Tier Room-Matched Full Builds (deferred during slider drag) */}
          <TierRecommendationsSection
            room={deferredRoom}
            selection={selection}
            bundle={bundle}
            unitSystem={unitSystem}
          />

          {/* Lower Right Part B: Compatible vs Eliminated Launch Monitors (deferred during slider drag) */}
          <RoomMonitorFitList room={deferredRoom} selection={selection} bundle={bundle} unitSystem={unitSystem} />
        </div>
      </div>
    </div>
  );
}
