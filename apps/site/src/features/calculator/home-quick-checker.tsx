"use client";

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Wrench, XCircle } from "lucide-react";
import type { CatalogBundle, UnitSystem } from "@golfsim/catalog";
import {
  DEFAULT_OVERHEAD_OPENER_DROP_MM,
  MIN_OFFSET_VIABLE_WIDTH_MM,
  ROOM_DIMENSION_BOUNDS,
  ROOM_PRESETS,
  checkProductRoomFit,
  encodeShareState,
  evaluateRoom,
  formatNonZeroOffsetByUnit,
  presetToRoomSpec,
  recommendThreeTierBuilds,
  type Handedness,
  type RoomPreset,
  type RoomPresetId,
  type RoomSpec,
} from "@golfsim/sim-core";
import { useUnitSystem } from "@/lib/unit-context";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { RoomBlueprintSvg, formatBlueprintDimension, formatSignedClearance } from "@/components/blueprint";
import { cn } from "@/lib/utils";
import { DimensionField } from "./dimension-field";
import { handleRovingGroupKeyDown } from "./keyboard-group-nav";

const PRESET_IDS: readonly RoomPresetId[] = ["single-garage", "double-garage", "basement", "spare-room"];
const HANDEDNESS_OPTIONS: readonly Handedness[] = ["right", "left", "both"];

function isPresetMatch(room: RoomSpec, preset: RoomPreset): boolean {
  return (
    Math.abs(room.widthMm - preset.widthMm) <= 15 &&
    Math.abs(room.depthMm - preset.depthMm) <= 15 &&
    Math.abs(room.ceilingMm - preset.ceilingMm) <= 15 &&
    room.obstacles.hasOverheadGarageOpener === preset.obstacles.hasOverheadGarageOpener
  );
}

const QuickCheckerMonitorCount = memo(function QuickCheckerMonitorCount({
  room,
  bundle,
  unitSystem,
}: {
  readonly room: RoomSpec;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
}) {
  const monitorStats = useMemo(() => {
    const activeMonitors = bundle.products.filter(
      (p) => p.category === "launch-monitor" && p.availability !== "discontinued",
    );
    const fitting = activeMonitors.filter((p) => checkProductRoomFit(p, room, null, unitSystem).fits);
    return {
      fittingCount: fitting.length,
      totalCount: activeMonitors.length,
    };
  }, [bundle.products, room, unitSystem]);

  return (
    <div className="flex flex-col gap-0.5 rounded-xl border border-border bg-background/70 p-3">
      <span className="text-xs font-semibold text-muted-foreground">Fitting Launch Monitors</span>
      <span className="text-sm font-bold text-foreground tabular-nums">
        {monitorStats.fittingCount} of {monitorStats.totalCount} {monitorStats.totalCount === 1 ? "Model" : "Models"}
      </span>
    </div>
  );
});

const QuickCheckerActionLinks = memo(function QuickCheckerActionLinks({
  room,
  bundle,
  unitSystem,
}: {
  readonly room: RoomSpec;
  readonly bundle: CatalogBundle;
  readonly unitSystem: UnitSystem;
}) {
  const plannerHref = useMemo(() => `/calculator/?${encodeShareState({ room })}`, [room]);

  const builderHref = useMemo(() => {
    const tiers = recommendThreeTierBuilds(room, bundle, unitSystem);
    const preferred = tiers.find((t) => t.tier === "mid" && t.available) ?? tiers.find((t) => t.available) ?? null;
    return `/builder/?${encodeShareState({
      room,
      ...(preferred !== null ? { selection: preferred.selection } : {}),
    })}`;
  }, [bundle, room, unitSystem]);

  return (
    <div className="flex flex-col gap-2.5 sm:flex-row">
      <Button variant="brand" size="lg" asChild className="flex-1">
        <Link href={plannerHref}>
          Open Full Space Planner
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Button>

      <Button variant="outline" size="lg" asChild className="flex-1">
        <Link href={builderHref}>
          <Wrench className="size-4" aria-hidden="true" />
          Build Compatible Setup
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
});

export interface HomeQuickCheckerProps {
  readonly bundle: CatalogBundle;
}

export function HomeQuickChecker({ bundle }: HomeQuickCheckerProps) {
  const { unitSystem } = useUnitSystem();
  const [room, setRoom] = useState<RoomSpec>(() => presetToRoomSpec(ROOM_PRESETS["single-garage"]));
  const deferredRoom = useDeferredValue(room);
  const handednessRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const evaluation = useMemo(() => evaluateRoom(room, { unitSystem }), [room, unitSystem]);
  const { swing } = evaluation;

  const ceilingVerdictText =
    swing.ceilingStatus === "safe"
      ? `Clear (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`
      : swing.ceilingStatus === "warn"
        ? `Tight (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`
        : swing.canSwingIrons
          ? `Irons Only (${formatSignedClearance(swing.driverMarginMm, unitSystem)})`
          : "Too Low for Full Swing";

  const offsetVerdictText =
    swing.lateralStatus === "danger"
      ? `Under ${formatBlueprintDimension(MIN_OFFSET_VIABLE_WIDTH_MM, unitSystem)} Minimum`
      : swing.recommendedOffsetMm === 0
        ? `Centered (${formatNonZeroOffsetByUnit(0, unitSystem)})`
        : room.handedness === "both"
          ? `Split ±${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)}`
          : `${formatNonZeroOffsetByUnit(swing.recommendedOffsetMm, unitSystem)} ${swing.offsetDirection === "left" ? "Left" : "Right"}`;

  // Debounce screen-reader live announcement while sliders are dragged
  const liveVerdictText = `Driver ceiling: ${ceilingVerdictText}. Hitting offset: ${offsetVerdictText}.`;
  const [announcedVerdict, setAnnouncedVerdict] = useState<string>("");
  const initialVerdictRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialVerdictRef.current === null) {
      initialVerdictRef.current = liveVerdictText;
      return;
    }
    const timerId = window.setTimeout(() => {
      setAnnouncedVerdict(liveVerdictText);
    }, 300);
    return () => window.clearTimeout(timerId);
  }, [liveVerdictText]);

  return (
    <section aria-labelledby="quick-checker-heading" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Left Controls */}
        <div className="flex flex-col gap-4">
          <h1 id="quick-checker-heading" className="text-[22px] leading-7 font-bold text-foreground">
            Quick Garage Fit &amp; Offset Checker
          </h1>

          {/* 4 Preset Pills */}
          <div className="grid grid-cols-2 gap-1.5">
            {PRESET_IDS.map((id) => {
              const preset = ROOM_PRESETS[id];
              const active = isPresetMatch(room, preset);
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setRoom(presetToRoomSpec(preset))}
                  className={cn(
                    "flex flex-col items-start rounded-xl border px-2.5 py-2 text-left transition-colors duration-150",
                    active
                      ? "border-foreground bg-foreground text-background shadow-pill"
                      : "border-input bg-card text-foreground hover:border-foreground",
                  )}
                >
                  <span className="text-xs leading-4 font-semibold">{preset.label}</span>
                  <span
                    className={cn(
                      "text-[11px] leading-[14px] tabular-nums",
                      active ? "text-background/80" : "text-muted-foreground",
                    )}
                  >
                    {formatBlueprintDimension(preset.widthMm, unitSystem)} ×{" "}
                    {formatBlueprintDimension(preset.depthMm, unitSystem)} ×{" "}
                    {formatBlueprintDimension(preset.ceilingMm, unitSystem)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Width / Depth / Ceiling Sliders */}
          <div className="flex flex-col gap-3">
            <DimensionField
              id="hero-width"
              label="Room Width"
              valueMm={room.widthMm}
              minMm={ROOM_DIMENSION_BOUNDS.widthMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.widthMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.widthMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(widthMm) => setRoom({ ...room, widthMm })}
            />
            <DimensionField
              id="hero-depth"
              label="Room Depth"
              valueMm={room.depthMm}
              minMm={ROOM_DIMENSION_BOUNDS.depthMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.depthMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.depthMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(depthMm) => setRoom({ ...room, depthMm })}
            />
            <DimensionField
              id="hero-ceiling"
              label="Ceiling Height"
              valueMm={room.ceilingMm}
              minMm={ROOM_DIMENSION_BOUNDS.ceilingMm.minMm}
              maxMm={ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm}
              stepMm={ROOM_DIMENSION_BOUNDS.ceilingMm.stepMm}
              unitSystem={unitSystem}
              onChangeMm={(ceilingMm) => setRoom({ ...room, ceilingMm })}
            />
          </div>

          {/* Handedness & Overhead Opener Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background/60 px-3 py-2.5">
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
                    onClick={() => setRoom({ ...room, handedness: hand })}
                    onKeyDown={(event) =>
                      handleRovingGroupKeyDown(event, HANDEDNESS_OPTIONS, index, handednessRefs.current, (nextHand) =>
                        setRoom({ ...room, handedness: nextHand }),
                      )
                    }
                    className={cn(
                      "rounded-full px-2.5 py-1 text-xs font-medium capitalize transition-colors",
                      selected
                        ? "bg-card font-semibold text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {hand === "both" ? "Both RH/LH" : `${hand} Hand`}
                  </button>
                );
              })}
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground select-none">
              <Switch
                size="sm"
                checked={room.obstacles.hasOverheadGarageOpener}
                onCheckedChange={(checked) =>
                  setRoom({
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
              <span>Ceiling Opener</span>
            </label>
          </div>
        </div>

        {/* Right Instant Blueprint & Verdict Cards */}
        <div className="flex min-w-0 flex-col gap-4">
          <RoomBlueprintSvg evaluation={evaluation} unitSystem={unitSystem} compact showLegend={false} />

          <p className="sr-only" aria-live="polite" aria-atomic="true">
            {announcedVerdict}
          </p>

          {/* 3 Verdict Metrics Row */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {/* 1. Driver Swing Verdict */}
            <div
              className={cn(
                "flex flex-col gap-0.5 rounded-xl border p-3",
                swing.ceilingStatus === "safe"
                  ? "border-status-safe-stroke/45 bg-status-safe-bg text-status-safe-fg"
                  : swing.ceilingStatus === "warn"
                    ? "border-dashed border-status-warn-stroke/65 bg-status-warn-bg text-status-warn-fg"
                    : "border-status-danger-stroke/55 bg-status-danger-bg text-status-danger-fg",
              )}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {swing.ceilingStatus === "safe" ? (
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                ) : swing.ceilingStatus === "warn" ? (
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>Driver Ceiling</span>
              </div>
              <span className="text-sm font-bold tabular-nums">{ceilingVerdictText}</span>
            </div>

            {/* 2. Lateral Offset Verdict */}
            <div
              className={cn(
                "flex flex-col gap-0.5 rounded-xl border p-3",
                swing.lateralStatus === "safe"
                  ? "border-status-safe-stroke/45 bg-status-safe-bg text-status-safe-fg"
                  : swing.lateralStatus === "warn"
                    ? "border-dashed border-status-warn-stroke/65 bg-status-warn-bg text-status-warn-fg"
                    : "border-status-danger-stroke/55 bg-status-danger-bg text-status-danger-fg",
              )}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                {swing.lateralStatus === "safe" ? (
                  <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                ) : swing.lateralStatus === "warn" ? (
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="size-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>Hitting Offset</span>
              </div>
              <span className="text-sm font-bold tabular-nums">{offsetVerdictText}</span>
            </div>

            {/* 3. Compatible Launch Monitors Count (deferred during drag) */}
            <QuickCheckerMonitorCount room={deferredRoom} bundle={bundle} unitSystem={unitSystem} />
          </div>

          {/* Primary CTAs (deferred during drag) */}
          <QuickCheckerActionLinks room={deferredRoom} bundle={bundle} unitSystem={unitSystem} />
        </div>
      </div>
    </section>
  );
}
