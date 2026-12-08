"use client";

import { memo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, SlidersHorizontal } from "lucide-react";
import type { AspectRatioId, UnitSystem } from "@golfsim/catalog";
import {
  DEFAULT_OVERHEAD_OPENER_DROP_MM,
  ROOM_DIMENSION_BOUNDS,
  ROOM_PRESETS,
  getLowBeamHeightBounds,
  getSideClearanceBounds,
  presetToRoomSpec,
  type Handedness,
  type RoomPreset,
  type RoomPresetId,
  type RoomSpec,
} from "@golfsim/sim-core";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";
import { cn } from "@/lib/utils";
import { DimensionField } from "./dimension-field";
import { handleRovingGroupKeyDown } from "./keyboard-group-nav";

const PRESET_ORDER: readonly RoomPresetId[] = ["single-garage", "double-garage", "basement", "spare-room"];

const HANDEDNESS_OPTIONS: readonly { readonly value: Handedness; readonly label: string }[] = [
  { value: "right", label: "Right" },
  { value: "left", label: "Left" },
  { value: "both", label: "Both" },
];

const ASPECT_RATIO_OPTIONS: readonly AspectRatioId[] = ["4:3", "16:9", "16:10", "1:1"];

function matchesPreset(room: RoomSpec, preset: RoomPreset): boolean {
  return (
    Math.abs(room.widthMm - preset.widthMm) <= 15 &&
    Math.abs(room.depthMm - preset.depthMm) <= 15 &&
    Math.abs(room.ceilingMm - preset.ceilingMm) <= 15 &&
    room.obstacles.hasOverheadGarageOpener === preset.obstacles.hasOverheadGarageOpener
  );
}

export interface RoomControlsPanelProps {
  readonly room: RoomSpec;
  readonly unitSystem: UnitSystem;
  readonly onChangeRoom: (next: RoomSpec) => void;
  readonly mobileOpen?: boolean | undefined;
  readonly onMobileOpenChange?: ((open: boolean) => void) | undefined;
  readonly className?: string | undefined;
}

export const RoomControlsPanel = memo(function RoomControlsPanel({
  room,
  unitSystem,
  onChangeRoom,
  mobileOpen = true,
  onMobileOpenChange,
  className,
}: RoomControlsPanelProps) {
  const hasNonZeroSideClearance = room.obstacles.sideClearanceLeftMm > 0 || room.obstacles.sideClearanceRightMm > 0;
  const [sideClearanceToggle, setSideClearanceToggle] = useState<boolean>(hasNonZeroSideClearance);

  const handednessRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const aspectRatioRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // If external URL or preset introduces non-zero side clearance, ensure panel opens
  if (hasNonZeroSideClearance && !sideClearanceToggle) {
    setSideClearanceToggle(true);
  }

  const hasBeam = room.obstacles.lowBeamHeightMm !== null;
  const beamBounds = getLowBeamHeightBounds(room.ceilingMm);
  const sideBounds = getSideClearanceBounds(room.widthMm);

  return (
    <aside
      id="room-controls-panel"
      aria-label="Room dimensions and obstacles controls"
      className={cn(
        "flex flex-col gap-5 rounded-2xl border border-border bg-card p-4 sm:p-5 lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto lg:overscroll-contain",
        className,
      )}
    >
      {/* Mobile Collapsible Header (<1024px) */}
      <button
        type="button"
        aria-expanded={mobileOpen}
        aria-controls="room-controls-body"
        onClick={() => onMobileOpenChange?.(!mobileOpen)}
        className="flex w-full items-center justify-between gap-3 text-left lg:hidden"
      >
        <span className="flex items-center gap-2 text-sm leading-5 font-semibold text-foreground">
          <SlidersHorizontal className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          Room Dimensions &amp; Obstacles
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
          {mobileOpen ? "Hide" : "Edit"}
          {mobileOpen ? (
            <ChevronUp className="size-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-4" aria-hidden="true" />
          )}
        </span>
      </button>

      <div
        id="room-controls-body"
        className={cn(mobileOpen ? "flex flex-col gap-5" : "hidden lg:flex lg:flex-col lg:gap-5")}
      >
        {/* 1. Room Presets */}
        <div className="flex flex-col gap-2">
          <span className="text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
            Quick Garage Presets
          </span>
          <div className="grid grid-cols-2 gap-2">
            {PRESET_ORDER.map((presetId) => {
              const preset = ROOM_PRESETS[presetId];
              const isActive = matchesPreset(room, preset);
              const dimLabel = `${formatBlueprintDimension(preset.widthMm, unitSystem)} × ${formatBlueprintDimension(preset.depthMm, unitSystem)} × ${formatBlueprintDimension(preset.ceilingMm, unitSystem)}`;

              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    const nextSpec = presetToRoomSpec(preset);
                    setSideClearanceToggle(
                      nextSpec.obstacles.sideClearanceLeftMm > 0 || nextSpec.obstacles.sideClearanceRightMm > 0,
                    );
                    onChangeRoom(nextSpec);
                  }}
                  className={cn(
                    "flex flex-col items-start rounded-xl border px-3 py-2 text-left transition-colors duration-150",
                    isActive
                      ? "border-foreground bg-foreground text-background shadow-pill"
                      : "border-input bg-card text-foreground hover:border-foreground",
                  )}
                >
                  <span className="text-xs leading-4 font-semibold">{preset.label}</span>
                  <span
                    className={cn(
                      "text-[11px] leading-[14px] tabular-nums",
                      isActive ? "text-background/80" : "text-muted-foreground",
                    )}
                  >
                    {dimLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <Separator />

        {/* 2. Interior Dimensions & Golfer */}
        <div className="flex flex-col gap-4">
          <span className="text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
            Interior Dimensions &amp; Golfer
          </span>

          <DimensionField
            id="calc-width"
            label="Room Width"
            valueMm={room.widthMm}
            minMm={ROOM_DIMENSION_BOUNDS.widthMm.minMm}
            maxMm={ROOM_DIMENSION_BOUNDS.widthMm.maxMm}
            stepMm={ROOM_DIMENSION_BOUNDS.widthMm.stepMm}
            unitSystem={unitSystem}
            onChangeMm={(widthMm) => onChangeRoom({ ...room, widthMm })}
          />

          <DimensionField
            id="calc-depth"
            label="Room Depth"
            valueMm={room.depthMm}
            minMm={ROOM_DIMENSION_BOUNDS.depthMm.minMm}
            maxMm={ROOM_DIMENSION_BOUNDS.depthMm.maxMm}
            stepMm={ROOM_DIMENSION_BOUNDS.depthMm.stepMm}
            unitSystem={unitSystem}
            onChangeMm={(depthMm) => onChangeRoom({ ...room, depthMm })}
          />

          <DimensionField
            id="calc-ceiling"
            label="Ceiling Height"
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

          <DimensionField
            id="calc-golfer"
            label="Golfer Height"
            valueMm={room.golferHeightMm}
            minMm={ROOM_DIMENSION_BOUNDS.golferHeightMm.minMm}
            maxMm={ROOM_DIMENSION_BOUNDS.golferHeightMm.maxMm}
            stepMm={ROOM_DIMENSION_BOUNDS.golferHeightMm.stepMm}
            unitSystem={unitSystem}
            onChangeMm={(golferHeightMm) => onChangeRoom({ ...room, golferHeightMm })}
          />

          {/* Handedness Segmented Capsules */}
          <div className="flex flex-col gap-1.5">
            <span className="text-sm leading-5 font-medium text-foreground">Golfer Handedness</span>
            <div
              role="radiogroup"
              aria-label="Golfer Handedness"
              className="grid grid-cols-3 rounded-full border border-input bg-secondary p-1"
            >
              {HANDEDNESS_OPTIONS.map((opt, index) => {
                const selected = room.handedness === opt.value;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      handednessRefs.current[index] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onChangeRoom({ ...room, handedness: opt.value })}
                    onKeyDown={(event) =>
                      handleRovingGroupKeyDown(event, HANDEDNESS_OPTIONS, index, handednessRefs.current, (next) =>
                        onChangeRoom({ ...room, handedness: next.value }),
                      )
                    }
                    className={cn(
                      "h-7 rounded-full text-xs font-medium transition-all duration-150",
                      selected
                        ? "bg-card font-semibold text-foreground shadow-pill"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <Separator />

        {/* 3. Screen Aspect Ratio & Mat Thickness */}
        <div className="flex flex-col gap-4">
          <span className="text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
            Screen &amp; Mat Profile
          </span>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm leading-5 font-medium text-foreground">Screen Aspect Ratio</span>
            <div
              role="radiogroup"
              aria-label="Screen Aspect Ratio"
              className="grid grid-cols-4 rounded-full border border-input bg-secondary p-1"
            >
              {ASPECT_RATIO_OPTIONS.map((ratio, index) => {
                const selected = room.targetAspectRatio === ratio;
                return (
                  <button
                    key={ratio}
                    ref={(el) => {
                      aspectRatioRefs.current[index] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onChangeRoom({ ...room, targetAspectRatio: ratio })}
                    onKeyDown={(event) =>
                      handleRovingGroupKeyDown(
                        event,
                        ASPECT_RATIO_OPTIONS,
                        index,
                        aspectRatioRefs.current,
                        (nextRatio) => onChangeRoom({ ...room, targetAspectRatio: nextRatio }),
                      )
                    }
                    className={cn(
                      "h-7 rounded-full text-xs font-medium tabular-nums transition-all duration-150",
                      selected
                        ? "bg-card font-semibold text-foreground shadow-pill"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {ratio}
                  </button>
                );
              })}
            </div>
          </div>

          <DimensionField
            id="calc-mat"
            label="Hitting Mat Thickness"
            valueMm={room.matThicknessMm}
            minMm={ROOM_DIMENSION_BOUNDS.matThicknessMm.minMm}
            maxMm={ROOM_DIMENSION_BOUNDS.matThicknessMm.maxMm}
            stepMm={ROOM_DIMENSION_BOUNDS.matThicknessMm.stepMm}
            scale="small"
            unitSystem={unitSystem}
            onChangeMm={(matThicknessMm) => onChangeRoom({ ...room, matThicknessMm })}
          />
        </div>

        <Separator />

        {/* 4. Real Garage & Basement Obstacles */}
        <div className="flex flex-col gap-3.5">
          <span className="text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
            Garage &amp; Ceiling Obstacles
          </span>

          {/* Overhead Garage Door Opener */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="obs-opener" className="text-sm leading-5 font-medium text-foreground">
                Overhead Garage Opener
              </label>
              <Switch
                id="obs-opener"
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
            {room.obstacles.hasOverheadGarageOpener && (
              <DimensionField
                id="obs-opener-drop"
                label="Motor / Rail Drop"
                valueMm={room.obstacles.openerDropMm ?? DEFAULT_OVERHEAD_OPENER_DROP_MM}
                minMm={ROOM_DIMENSION_BOUNDS.openerDropMm.minMm}
                maxMm={ROOM_DIMENSION_BOUNDS.openerDropMm.maxMm}
                stepMm={ROOM_DIMENSION_BOUNDS.openerDropMm.stepMm}
                scale="small"
                showSlider={false}
                unitSystem={unitSystem}
                onChangeMm={(openerDropMm) =>
                  onChangeRoom({
                    ...room,
                    obstacles: {
                      ...room.obstacles,
                      openerDropMm,
                    },
                  })
                }
              />
            )}
          </div>

          {/* Low Beam / HVAC Duct */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="obs-beam" className="text-sm leading-5 font-medium text-foreground">
                Low Beam / HVAC Duct
              </label>
              <Switch
                id="obs-beam"
                checked={hasBeam}
                onCheckedChange={(checked) =>
                  onChangeRoom({
                    ...room,
                    obstacles: {
                      ...room.obstacles,
                      lowBeamHeightMm: checked
                        ? Math.min(beamBounds.maxMm, Math.max(beamBounds.minMm, room.ceilingMm - 254))
                        : null,
                    },
                  })
                }
              />
            </div>
            {hasBeam && room.obstacles.lowBeamHeightMm !== null && (
              <DimensionField
                id="obs-beam-height"
                label="Floor-to-Beam Height"
                valueMm={Math.min(beamBounds.maxMm, Math.max(beamBounds.minMm, room.obstacles.lowBeamHeightMm))}
                minMm={beamBounds.minMm}
                maxMm={beamBounds.maxMm}
                stepMm={beamBounds.stepMm}
                scale="major"
                showSlider={false}
                unitSystem={unitSystem}
                onChangeMm={(lowBeamHeightMm) =>
                  onChangeRoom({
                    ...room,
                    obstacles: {
                      ...room.obstacles,
                      lowBeamHeightMm: Math.min(beamBounds.maxMm, Math.max(beamBounds.minMm, lowBeamHeightMm)),
                    },
                  })
                }
              />
            )}
          </div>

          {/* Side Door / Wall Clearance (independent toggle state so setting left wall to 0 does not collapse panel) */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-background/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="obs-side" className="text-sm leading-5 font-medium text-foreground">
                Side Door Clearance
              </label>
              <Switch
                id="obs-side"
                checked={sideClearanceToggle}
                onCheckedChange={(checked) => {
                  setSideClearanceToggle(checked);
                  onChangeRoom({
                    ...room,
                    obstacles: {
                      ...room.obstacles,
                      sideClearanceLeftMm: checked ? 457 : 0,
                      sideClearanceRightMm: 0,
                    },
                  });
                }}
              />
            </div>
            {sideClearanceToggle && (
              <div className="flex flex-col gap-2">
                <DimensionField
                  id="obs-side-left"
                  label="Left Wall Clearance"
                  valueMm={room.obstacles.sideClearanceLeftMm}
                  minMm={sideBounds.minMm}
                  maxMm={sideBounds.maxMm}
                  stepMm={sideBounds.stepMm}
                  scale="small"
                  showSlider={false}
                  unitSystem={unitSystem}
                  onChangeMm={(sideClearanceLeftMm) =>
                    onChangeRoom({
                      ...room,
                      obstacles: {
                        ...room.obstacles,
                        sideClearanceLeftMm,
                      },
                    })
                  }
                />
                <DimensionField
                  id="obs-side-right"
                  label="Right Wall Clearance"
                  valueMm={room.obstacles.sideClearanceRightMm}
                  minMm={sideBounds.minMm}
                  maxMm={sideBounds.maxMm}
                  stepMm={sideBounds.stepMm}
                  scale="small"
                  showSlider={false}
                  unitSystem={unitSystem}
                  onChangeMm={(sideClearanceRightMm) =>
                    onChangeRoom({
                      ...room,
                      obstacles: {
                        ...room.obstacles,
                        sideClearanceRightMm,
                      },
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
});
