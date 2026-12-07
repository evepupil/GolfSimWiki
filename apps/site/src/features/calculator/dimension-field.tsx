"use client";

import { useState, type KeyboardEvent } from "react";
import type { UnitSystem } from "@golfsim/catalog";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { formatBlueprintDimension, formatBlueprintSmallLength } from "@/components/blueprint/blueprint-helpers";
import { cn } from "@/lib/utils";

const MM_PER_INCH = 25.4;

export interface DimensionFieldProps {
  readonly id: string;
  readonly label: string;
  readonly valueMm: number;
  readonly minMm: number;
  readonly maxMm: number;
  readonly stepMm?: number | undefined;
  readonly unitSystem: UnitSystem;
  readonly scale?: "major" | "small" | undefined;
  readonly showSlider?: boolean | undefined;
  readonly disabled?: boolean | undefined;
  readonly onChangeMm: (nextMm: number) => void;
  readonly className?: string | undefined;
}

function mmToFeetAndInches(mm: number): { readonly feet: number; readonly inches: number } {
  const totalInches = Math.round(mm / MM_PER_INCH);
  return {
    feet: Math.floor(totalInches / 12),
    inches: totalInches % 12,
  };
}

function formatPrimaryDisplay(mm: number, scale: "major" | "small", unitSystem: UnitSystem): string {
  if (scale === "major") {
    if (unitSystem === "imperial") {
      return String(mmToFeetAndInches(mm).feet);
    }
    return String(Number((mm / 1000).toFixed(2)));
  }
  if (unitSystem === "imperial") {
    return String(Number((mm / MM_PER_INCH).toFixed(1)));
  }
  return String(Number((mm / 10).toFixed(1)));
}

function formatInchesDisplay(mm: number): string {
  return String(mmToFeetAndInches(mm).inches);
}

function parseLooseNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "-" || trimmed === "+" || trimmed === "." || trimmed === "-.") {
    return null;
  }
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number(trimmed);
}

/**
 * Unit-aware dimension slider + exact numeric input with focused draft editing
 * and physical bounds validation (preserving out-of-range drafts with red border until blur/Enter).
 */
export function DimensionField({
  id,
  label,
  valueMm,
  minMm,
  maxMm,
  stepMm = 25,
  unitSystem,
  scale = "major",
  showSlider = true,
  disabled = false,
  onChangeMm,
  className,
}: DimensionFieldProps) {
  const [focusedField, setFocusedField] = useState<"primary" | "inches" | null>(null);
  const [draftPrimary, setDraftPrimary] = useState<string>(() => formatPrimaryDisplay(valueMm, scale, unitSystem));
  const [draftInches, setDraftInches] = useState<string>(() => formatInchesDisplay(valueMm));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [lastEmittedMm, setLastEmittedMm] = useState<number>(valueMm);
  const [draftUnit, setDraftUnit] = useState<UnitSystem>(unitSystem);

  // Sync draft immediately if unitSystem toggled or an external preset/slider changed valueMm
  if (unitSystem !== draftUnit || valueMm !== lastEmittedMm) {
    setDraftUnit(unitSystem);
    setLastEmittedMm(valueMm);
    setDraftPrimary(formatPrimaryDisplay(valueMm, scale, unitSystem));
    setDraftInches(formatInchesDisplay(valueMm));
    if (unitSystem !== draftUnit) {
      setFocusedField(null);
    }
    setRangeError(null);
  }

  const rangeHint =
    scale === "major"
      ? `${formatBlueprintDimension(minMm, unitSystem)} – ${formatBlueprintDimension(maxMm, unitSystem)}`
      : `${formatBlueprintSmallLength(minMm, unitSystem, 1)} – ${formatBlueprintSmallLength(maxMm, unitSystem, 1)}`;

  const derivedPrimary = formatPrimaryDisplay(valueMm, scale, unitSystem);
  const derivedInches = formatInchesDisplay(valueMm);

  const displayedPrimary = focusedField === "primary" ? draftPrimary : derivedPrimary;
  const displayedInches = focusedField === "inches" ? draftInches : derivedInches;

  const evaluateSingleDraft = (raw: string, unitMultiplierMm: number) => {
    setDraftPrimary(raw);
    const parsed = parseLooseNumber(raw);
    if (parsed === null) {
      // Transitional empty or "." input: let user continue typing without locking
      setRangeError(null);
      return;
    }
    if (Number.isNaN(parsed)) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    const candidateMm = Math.round(parsed * unitMultiplierMm);
    if (candidateMm < minMm || candidateMm > maxMm) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    setRangeError(null);
    setLastEmittedMm(candidateMm);
    onChangeMm(candidateMm);
  };

  const commitSingleDraftOnFinish = (unitMultiplierMm: number, keepFocus: boolean) => {
    const parsed = parseLooseNumber(draftPrimary);
    if (parsed === null || Number.isNaN(parsed)) {
      setDraftPrimary(formatPrimaryDisplay(valueMm, scale, unitSystem));
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }
    const candidateMm = Math.round(parsed * unitMultiplierMm);
    const clampedMm = Math.min(maxMm, Math.max(minMm, candidateMm));
    setLastEmittedMm(clampedMm);
    onChangeMm(clampedMm);
    setDraftPrimary(formatPrimaryDisplay(clampedMm, scale, unitSystem));
    setRangeError(null);
    if (!keepFocus) {
      setFocusedField(null);
    }
  };

  const evaluateImperialFeetInches = (nextFeetRaw: string, nextInchesRaw: string) => {
    const parsedFt = parseLooseNumber(nextFeetRaw);
    const parsedIn = parseLooseNumber(nextInchesRaw);
    if (parsedFt === null || parsedIn === null) {
      setRangeError(null);
      return;
    }
    if (Number.isNaN(parsedFt) || Number.isNaN(parsedIn)) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    if (parsedIn < 0 || parsedIn >= 12) {
      setRangeError(`Inches must be 0–11 (Valid range: ${rangeHint})`);
      return;
    }
    const candidateMm = Math.round((parsedFt * 12 + parsedIn) * MM_PER_INCH);
    if (candidateMm < minMm || candidateMm > maxMm) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    setRangeError(null);
    setLastEmittedMm(candidateMm);
    onChangeMm(candidateMm);
  };

  const commitImperialFeetInchesOnFinish = (keepFocus: boolean) => {
    const fallback = mmToFeetAndInches(valueMm);
    const parsedFt = parseLooseNumber(draftPrimary);
    const parsedIn = parseLooseNumber(draftInches);

    if (
      (focusedField === "primary" && (parsedFt === null || Number.isNaN(parsedFt))) ||
      (focusedField === "inches" && (parsedIn === null || Number.isNaN(parsedIn)))
    ) {
      setDraftPrimary(String(fallback.feet));
      setDraftInches(String(fallback.inches));
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }

    const safeFt = parsedFt !== null && !Number.isNaN(parsedFt) ? parsedFt : fallback.feet;
    const rawIn = parsedIn !== null && !Number.isNaN(parsedIn) ? parsedIn : fallback.inches;
    const clampedIn = Math.min(11, Math.max(0, rawIn));
    const candidateMm = Math.round((safeFt * 12 + clampedIn) * MM_PER_INCH);
    const clampedMm = Math.min(maxMm, Math.max(minMm, candidateMm));
    const finalParts = mmToFeetAndInches(clampedMm);

    setLastEmittedMm(clampedMm);
    onChangeMm(clampedMm);
    setDraftPrimary(String(finalParts.feet));
    setDraftInches(String(finalParts.inches));
    setRangeError(null);
    if (!keepFocus) {
      setFocusedField(null);
    }
  };

  const handleEnterKey = (e: KeyboardEvent<HTMLInputElement>, commitFn: (keepFocus: boolean) => void) => {
    if (e.key === "Enter") {
      e.preventDefault();
      commitFn(true);
    }
  };

  return (
    <div className={cn("flex flex-col gap-1.5", disabled && "opacity-45", className)}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm leading-5 font-medium text-foreground">
          {label}
        </label>

        {/* Unit-aware precise numeric inputs with draft editing */}
        {scale === "major" && unitSystem === "imperial" ? (
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-1">
              <Input
                id={id}
                type="text"
                inputMode="numeric"
                disabled={disabled}
                aria-label={`${label} feet`}
                aria-invalid={rangeError !== null || undefined}
                value={displayedPrimary}
                onFocus={() => {
                  setFocusedField("primary");
                  setDraftPrimary(derivedPrimary);
                  setDraftInches(derivedInches);
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDraftPrimary(raw);
                  evaluateImperialFeetInches(raw, derivedInches);
                }}
                onBlur={() => commitImperialFeetInchesOnFinish(false)}
                onKeyDown={(e) => handleEnterKey(e, commitImperialFeetInchesOnFinish)}
                className="h-7 w-13 px-1.5 text-right text-xs tabular-nums"
              />
              <span className="text-xs text-muted-foreground">ft</span>
            </div>
            <div className="flex items-center gap-1">
              <Input
                id={`${id}-in`}
                type="text"
                inputMode="numeric"
                disabled={disabled}
                aria-label={`${label} inches`}
                aria-invalid={rangeError !== null || undefined}
                value={displayedInches}
                onFocus={() => {
                  setFocusedField("inches");
                  setDraftPrimary(derivedPrimary);
                  setDraftInches(derivedInches);
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDraftInches(raw);
                  evaluateImperialFeetInches(derivedPrimary, raw);
                }}
                onBlur={() => commitImperialFeetInchesOnFinish(false)}
                onKeyDown={(e) => handleEnterKey(e, commitImperialFeetInchesOnFinish)}
                className="h-7 w-13 px-1.5 text-right text-xs tabular-nums"
              />
              <span className="text-xs text-muted-foreground">in</span>
            </div>
          </div>
        ) : scale === "major" && unitSystem === "metric" ? (
          <div className="flex items-center gap-1">
            <Input
              id={id}
              type="text"
              inputMode="decimal"
              disabled={disabled}
              aria-label={`${label} meters`}
              aria-invalid={rangeError !== null || undefined}
              value={displayedPrimary}
              onFocus={() => {
                setFocusedField("primary");
                setDraftPrimary(derivedPrimary);
              }}
              onChange={(e) => evaluateSingleDraft(e.target.value, 1000)}
              onBlur={() => commitSingleDraftOnFinish(1000, false)}
              onKeyDown={(e) => handleEnterKey(e, (keep) => commitSingleDraftOnFinish(1000, keep))}
              className="h-7 w-18 px-2 text-right text-xs tabular-nums"
            />
            <span className="text-xs text-muted-foreground">m</span>
          </div>
        ) : unitSystem === "imperial" ? (
          <div className="flex items-center gap-1">
            <Input
              id={id}
              type="text"
              inputMode="decimal"
              disabled={disabled}
              aria-label={`${label} inches`}
              aria-invalid={rangeError !== null || undefined}
              value={displayedPrimary}
              onFocus={() => {
                setFocusedField("primary");
                setDraftPrimary(derivedPrimary);
              }}
              onChange={(e) => evaluateSingleDraft(e.target.value, MM_PER_INCH)}
              onBlur={() => commitSingleDraftOnFinish(MM_PER_INCH, false)}
              onKeyDown={(e) => handleEnterKey(e, (keep) => commitSingleDraftOnFinish(MM_PER_INCH, keep))}
              className="h-7 w-17 px-2 text-right text-xs tabular-nums"
            />
            <span className="text-xs text-muted-foreground">in</span>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <Input
              id={id}
              type="text"
              inputMode="decimal"
              disabled={disabled}
              aria-label={`${label} centimeters`}
              aria-invalid={rangeError !== null || undefined}
              value={displayedPrimary}
              onFocus={() => {
                setFocusedField("primary");
                setDraftPrimary(derivedPrimary);
              }}
              onChange={(e) => evaluateSingleDraft(e.target.value, 10)}
              onBlur={() => commitSingleDraftOnFinish(10, false)}
              onKeyDown={(e) => handleEnterKey(e, (keep) => commitSingleDraftOnFinish(10, keep))}
              className="h-7 w-18 px-2 text-right text-xs tabular-nums"
            />
            <span className="text-xs text-muted-foreground">cm</span>
          </div>
        )}
      </div>

      {showSlider && (
        <Slider
          aria-label={label}
          disabled={disabled}
          min={minMm}
          max={maxMm}
          step={stepMm}
          value={[Math.min(maxMm, Math.max(minMm, valueMm))]}
          onValueChange={(vals) => {
            const first = vals[0];
            if (first !== undefined) {
              const nextMm = Math.round(first);
              setFocusedField(null);
              setRangeError(null);
              setLastEmittedMm(nextMm);
              setDraftPrimary(formatPrimaryDisplay(nextMm, scale, unitSystem));
              setDraftInches(formatInchesDisplay(nextMm));
              onChangeMm(nextMm);
            }
          }}
        />
      )}

      {rangeError !== null && (
        <p role="alert" className="text-xs leading-4 text-status-danger-fg tabular-nums">
          {rangeError}
        </p>
      )}
    </div>
  );
}
