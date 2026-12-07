"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, HomeIcon, RotateCcwIcon } from "lucide-react";
import { formatLength } from "@golfsim/catalog";
import { ROOM_PRESETS, encodeShareState, type Handedness, type RoomPresetId } from "@golfsim/sim-core";
import { useUnitSystem } from "@/lib/unit-context";
import { useMyRoomFilter } from "@/features/filter-list/room-filter-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

const PRESET_ORDER: readonly RoomPresetId[] = ["single-garage", "double-garage", "basement", "spare-room"];
const MM_PER_FOOT = 304.8;

function mmToUnitInput(mm: number, isImperial: boolean): string {
  if (isImperial) {
    return (Math.round((mm / MM_PER_FOOT) * 10) / 10).toString();
  }
  return (Math.round((mm / 1000) * 100) / 100).toString();
}

export interface MyRoomFilterPopoverProps {
  readonly fittingCount: number;
  readonly totalCount: number;
}

export function MyRoomFilterPopover({ fittingCount, totalCount }: MyRoomFilterPopoverProps) {
  const { unitSystem, isImperial } = useUnitSystem();
  const { state, roomSpec, updateRoomFilter, applyPreset, resetRoomFilter } = useMyRoomFilter();

  const externalKey = `${String(state.widthMm)}:${String(state.depthMm)}:${String(state.ceilingMm)}:${String(isImperial)}`;
  const [draftState, setDraftState] = React.useState<{
    readonly key: string;
    readonly width?: string | undefined;
    readonly depth?: string | undefined;
    readonly ceiling?: string | undefined;
  }>({ key: externalKey });

  const activeDrafts = draftState.key === externalKey ? draftState : { key: externalKey };
  const widthDraft = activeDrafts.width ?? mmToUnitInput(state.widthMm, isImperial);
  const depthDraft = activeDrafts.depth ?? mmToUnitInput(state.depthMm, isImperial);
  const ceilingDraft = activeDrafts.ceiling ?? mmToUnitInput(state.ceilingMm, isImperial);

  const minUnit = isImperial ? 6 : 1.8;
  const maxUnit = isImperial ? 45 : 14;
  const minCeilingUnit = isImperial ? 6.5 : 2.0;
  const maxCeilingUnit = isImperial ? 20 : 6.0;

  const parseDimension = (raw: string, minVal: number, maxVal: number): number | null => {
    const num = Number(raw);
    if (!Number.isFinite(num) || num < minVal || num > maxVal) {
      return null;
    }
    return Math.round(isImperial ? num * MM_PER_FOOT : num * 1000);
  };

  const widthInvalid = parseDimension(widthDraft, minUnit, maxUnit) === null;
  const depthInvalid = parseDimension(depthDraft, minUnit, maxUnit) === null;
  const ceilingInvalid = parseDimension(ceilingDraft, minCeilingUnit, maxCeilingUnit) === null;

  const calculatorHref = `/calculator/?${encodeShareState({ room: roomSpec })}`;
  const unitSuffix = isImperial ? "ft" : "m";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-9 items-center gap-2 rounded-full border px-3.5 text-sm font-medium transition-all duration-150",
            state.enabled
              ? "border-brand bg-status-safe-bg text-status-safe-fg shadow-pill"
              : "border-input bg-card text-foreground shadow-pill hover:border-foreground",
          )}
        >
          <HomeIcon className="size-4 shrink-0" aria-hidden="true" />
          {state.enabled ? (
            <span className="tabular-nums">
              My Room: {formatLength(state.widthMm, unitSystem)} × {formatLength(state.depthMm, unitSystem)} ×{" "}
              {formatLength(state.ceilingMm, unitSystem)}
              {totalCount > 0 ? ` (${String(fittingCount)}/${String(totalCount)} fit)` : ""}
            </span>
          ) : (
            <span>My Room Filter</span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-84 gap-3.5 p-4 sm:w-92">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-heading text-sm font-semibold text-foreground">My Room Dimensions</span>
            {state.enabled && (
              <span className="rounded-full bg-status-safe-bg px-2 py-0.5 text-[11px] font-semibold text-status-safe-fg tabular-nums">
                Active
              </span>
            )}
          </div>
          {state.enabled && (
            <button
              type="button"
              onClick={resetRoomFilter}
              className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <RotateCcwIcon className="size-3" />
              Clear
            </button>
          )}
        </div>

        {/* 4 Garage Presets */}
        <div className="flex flex-wrap gap-1.5">
          {PRESET_ORDER.map((presetId) => {
            const preset = ROOM_PRESETS[presetId];
            const isMatched =
              state.enabled &&
              Math.abs(state.widthMm - preset.widthMm) <= 15 &&
              Math.abs(state.depthMm - preset.depthMm) <= 15 &&
              Math.abs(state.ceilingMm - preset.ceilingMm) <= 15;

            return (
              <button
                key={presetId}
                type="button"
                onClick={() => applyPreset(presetId)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                  isMatched
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-input bg-card text-foreground hover:border-foreground",
                )}
              >
                {isMatched && <CheckIcon className="size-3" />}
                <span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {/* W x D x H Numeric Inputs */}
        <div className="grid grid-cols-3 gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="room-filter-width" className="text-xs font-medium text-muted-foreground">
              Width ({unitSuffix})
            </label>
            <Input
              id="room-filter-width"
              type="number"
              step={isImperial ? "0.5" : "0.1"}
              value={widthDraft}
              aria-invalid={widthInvalid}
              onChange={(e) => {
                const raw = e.target.value;
                const parsedMm = parseDimension(raw, minUnit, maxUnit);
                if (parsedMm !== null) {
                  const nextKey = `${String(parsedMm)}:${String(state.depthMm)}:${String(state.ceilingMm)}:${String(isImperial)}`;
                  setDraftState({ ...activeDrafts, key: nextKey, width: raw });
                  updateRoomFilter({ enabled: true, widthMm: parsedMm });
                } else {
                  setDraftState({ ...activeDrafts, key: externalKey, width: raw });
                }
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="room-filter-depth" className="text-xs font-medium text-muted-foreground">
              Depth ({unitSuffix})
            </label>
            <Input
              id="room-filter-depth"
              type="number"
              step={isImperial ? "0.5" : "0.1"}
              value={depthDraft}
              aria-invalid={depthInvalid}
              onChange={(e) => {
                const raw = e.target.value;
                const parsedMm = parseDimension(raw, minUnit, maxUnit);
                if (parsedMm !== null) {
                  const nextKey = `${String(state.widthMm)}:${String(parsedMm)}:${String(state.ceilingMm)}:${String(isImperial)}`;
                  setDraftState({ ...activeDrafts, key: nextKey, depth: raw });
                  updateRoomFilter({ enabled: true, depthMm: parsedMm });
                } else {
                  setDraftState({ ...activeDrafts, key: externalKey, depth: raw });
                }
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="room-filter-ceiling" className="text-xs font-medium text-muted-foreground">
              Ceiling ({unitSuffix})
            </label>
            <Input
              id="room-filter-ceiling"
              type="number"
              step={isImperial ? "0.25" : "0.05"}
              value={ceilingDraft}
              aria-invalid={ceilingInvalid}
              onChange={(e) => {
                const raw = e.target.value;
                const parsedMm = parseDimension(raw, minCeilingUnit, maxCeilingUnit);
                if (parsedMm !== null) {
                  const nextKey = `${String(state.widthMm)}:${String(state.depthMm)}:${String(parsedMm)}:${String(isImperial)}`;
                  setDraftState({ ...activeDrafts, key: nextKey, ceiling: raw });
                  updateRoomFilter({ enabled: true, ceilingMm: parsedMm });
                } else {
                  setDraftState({ ...activeDrafts, key: externalKey, ceiling: raw });
                }
              }}
            />
          </div>
        </div>

        {(widthInvalid || depthInvalid || ceilingInvalid) && (
          <p className="text-xs text-status-danger-fg">
            Enter realistic room dimensions ({String(minUnit)}–{String(maxUnit)} {unitSuffix} W/D,{" "}
            {String(minCeilingUnit)}–{String(maxCeilingUnit)} {unitSuffix} ceiling).
          </p>
        )}

        {/* Handedness */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-muted-foreground">Golfer Handedness</span>
          <div className="inline-flex rounded-full border border-input bg-secondary p-0.5 text-xs">
            {(["right", "left", "both"] as readonly Handedness[]).map((hand) => (
              <button
                key={hand}
                type="button"
                onClick={() => updateRoomFilter({ enabled: true, handedness: hand })}
                className={cn(
                  "rounded-full px-2.5 py-0.5 capitalize transition-colors",
                  state.handedness === hand
                    ? "bg-card font-semibold text-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {hand}
              </button>
            ))}
          </div>
        </div>

        {/* Hide Non-Fitting Switch */}
        <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-secondary/35 px-3 py-2">
          <label htmlFor="hide-non-fitting-switch" className="text-xs font-medium text-foreground">
            Hide models that don&apos;t fit
          </label>
          <Switch
            id="hide-non-fitting-switch"
            size="sm"
            checked={state.enabled && state.hideNonFitting}
            onCheckedChange={(checked) =>
              updateRoomFilter({
                enabled: true,
                hideNonFitting: Boolean(checked),
              })
            }
          />
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
          <Button
            type="button"
            variant={state.enabled ? "outline" : "brand"}
            size="sm"
            onClick={() => updateRoomFilter({ enabled: !state.enabled })}
          >
            {state.enabled ? "Pause Filter" : "Apply Room Filter"}
          </Button>

          <Link
            href={calculatorHref}
            className="inline-flex items-center gap-1 text-xs font-medium text-foreground underline-offset-3 hover:underline"
          >
            <span>2D Blueprint</span>
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
