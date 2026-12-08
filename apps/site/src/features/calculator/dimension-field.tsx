"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { UnitSystem } from "@golfsim/catalog";
import { mmToInches } from "@golfsim/sim-core";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";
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

function formatRangeHint(minMm: number, maxMm: number, scale: "major" | "small", unitSystem: UnitSystem): string {
  if (scale === "major") {
    return `${formatBlueprintDimension(minMm, unitSystem)} – ${formatBlueprintDimension(maxMm, unitSystem)}`;
  }
  if (unitSystem === "imperial") {
    return `${mmToInches(minMm, 1).toFixed(1)}" – ${mmToInches(maxMm, 1).toFixed(1)}"`;
  }
  return `${(minMm / 10).toFixed(1)} cm – ${(maxMm / 10).toFixed(1)} cm`;
}

function getHalfStepToleranceMm(scale: "major" | "small", unitSystem: UnitSystem): number {
  if (scale === "major") {
    return unitSystem === "imperial" ? MM_PER_INCH * 0.5 : 5;
  }
  return unitSystem === "imperial" ? MM_PER_INCH * 0.05 : 0.5;
}

function snapCandidateWithinBounds(
  rawMm: number,
  minMm: number,
  maxMm: number,
  halfStepToleranceMm: number,
): number | null {
  if (rawMm < minMm - halfStepToleranceMm || rawMm > maxMm + halfStepToleranceMm) {
    return null;
  }
  return Math.min(maxMm, Math.max(minMm, Math.round(rawMm)));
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
 * Unit-aware dimension slider + exact numeric input with focused draft editing,
 * half-step boundary snapping, untouched-blur preservation, and shared ft/in drafts.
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
  const safeMinMm = Math.min(minMm, maxMm);
  const safeMaxMm = Math.max(minMm, maxMm);
  const halfStepToleranceMm = getHalfStepToleranceMm(scale, unitSystem);

  const [focusedField, setFocusedField] = useState<"primary" | "inches" | null>(null);
  const [draftPrimary, setDraftPrimary] = useState<string>(() => formatPrimaryDisplay(valueMm, scale, unitSystem));
  const [draftInches, setDraftInches] = useState<string>(() => formatInchesDisplay(valueMm));
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [lastEmittedMm, setLastEmittedMm] = useState<number>(valueMm);
  const [draftUnit, setDraftUnit] = useState<UnitSystem>(unitSystem);

  // Track edits in current focus session so untouched Tab navigation never mutates valueMm,
  // and keep same-tick ft<->in blur->focus transitions synchronized.
  const isDirtyRef = useRef<boolean>(false);
  const pendingCommitPartsRef = useRef<{ readonly primary: string; readonly inches: string } | null>(null);

  // Sync draft immediately when unitSystem changes or an external preset/slider updates valueMm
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

  const rangeHint = formatRangeHint(safeMinMm, safeMaxMm, scale, unitSystem);

  const derivedPrimary = formatPrimaryDisplay(valueMm, scale, unitSystem);
  const derivedInches = formatInchesDisplay(valueMm);

  const isImperialDualFocused = scale === "major" && unitSystem === "imperial" && focusedField !== null;
  const displayedPrimary = focusedField === "primary" || isImperialDualFocused ? draftPrimary : derivedPrimary;
  const displayedInches = isImperialDualFocused ? draftInches : derivedInches;

  const evaluateSingleDraft = (raw: string, unitMultiplierMm: number) => {
    isDirtyRef.current = true;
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
    const snappedMm = snapCandidateWithinBounds(parsed * unitMultiplierMm, safeMinMm, safeMaxMm, halfStepToleranceMm);
    if (snappedMm === null) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    setRangeError(null);
    setLastEmittedMm(snappedMm);
    onChangeMm(snappedMm);
  };

  const commitSingleDraftOnFinish = (unitMultiplierMm: number, keepFocus: boolean) => {
    if (!isDirtyRef.current) {
      setDraftPrimary(derivedPrimary);
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }

    const parsed = parseLooseNumber(draftPrimary);
    if (parsed === null || Number.isNaN(parsed)) {
      setDraftPrimary(derivedPrimary);
      isDirtyRef.current = false;
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }

    const rawMm = parsed * unitMultiplierMm;
    const snappedMm = snapCandidateWithinBounds(rawMm, safeMinMm, safeMaxMm, halfStepToleranceMm);
    const committedMm = snappedMm ?? Math.min(safeMaxMm, Math.max(safeMinMm, Math.round(rawMm)));
    setLastEmittedMm(committedMm);
    onChangeMm(committedMm);
    setDraftPrimary(formatPrimaryDisplay(committedMm, scale, unitSystem));
    isDirtyRef.current = false;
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
    if (!Number.isInteger(parsedFt)) {
      setRangeError("Enter whole feet (use inches box for 0–11 in)");
      return;
    }
    if (parsedIn < 0 || parsedIn >= 12) {
      setRangeError(`Inches must be 0–11 (Valid range: ${rangeHint})`);
      return;
    }
    const rawMm = (parsedFt * 12 + parsedIn) * MM_PER_INCH;
    const snappedMm = snapCandidateWithinBounds(rawMm, safeMinMm, safeMaxMm, halfStepToleranceMm);
    if (snappedMm === null) {
      setRangeError(`Valid range: ${rangeHint}`);
      return;
    }
    setRangeError(null);
    setLastEmittedMm(snappedMm);
    onChangeMm(snappedMm);
  };

  const commitImperialFeetInchesOnFinish = (keepFocus: boolean) => {
    if (!isDirtyRef.current) {
      setDraftPrimary(derivedPrimary);
      setDraftInches(derivedInches);
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }

    const fallback = mmToFeetAndInches(valueMm);
    const parsedFt = parseLooseNumber(draftPrimary);
    const parsedIn = parseLooseNumber(draftInches);

    const feetInvalid = parsedFt === null || Number.isNaN(parsedFt) || !Number.isInteger(parsedFt);
    const inchesInvalid = parsedIn === null || Number.isNaN(parsedIn);

    if ((focusedField === "primary" && feetInvalid) || (focusedField === "inches" && inchesInvalid) || feetInvalid) {
      const primaryStr = String(fallback.feet);
      const inchesStr = String(fallback.inches);
      pendingCommitPartsRef.current = { primary: primaryStr, inches: inchesStr };
      setDraftPrimary(primaryStr);
      setDraftInches(inchesStr);
      isDirtyRef.current = false;
      setRangeError(null);
      if (!keepFocus) {
        setFocusedField(null);
      }
      return;
    }

    const safeFt = parsedFt;
    const rawIn = !inchesInvalid ? parsedIn : fallback.inches;
    const clampedIn = Math.min(11, Math.max(0, rawIn));
    const rawMm = (safeFt * 12 + clampedIn) * MM_PER_INCH;
    const snappedMm = snapCandidateWithinBounds(rawMm, safeMinMm, safeMaxMm, halfStepToleranceMm);
    const committedMm = snappedMm ?? Math.min(safeMaxMm, Math.max(safeMinMm, Math.round(rawMm)));
    const finalParts = mmToFeetAndInches(committedMm);
    const primaryStr = String(finalParts.feet);
    const inchesStr = String(finalParts.inches);

    pendingCommitPartsRef.current = { primary: primaryStr, inches: inchesStr };
    setLastEmittedMm(committedMm);
    onChangeMm(committedMm);
    setDraftPrimary(primaryStr);
    setDraftInches(inchesStr);
    isDirtyRef.current = false;
    setRangeError(null);
    if (!keepFocus) {
      setFocusedField(null);
    }
  };

  const handleImperialFocus = (field: "primary" | "inches") => {
    const pending = pendingCommitPartsRef.current;
    pendingCommitPartsRef.current = null;
    isDirtyRef.current = false;
    setFocusedField(field);
    setDraftPrimary(pending ? pending.primary : derivedPrimary);
    setDraftInches(pending ? pending.inches : derivedInches);
    setRangeError(null);
  };

  const handleSingleFocus = () => {
    pendingCommitPartsRef.current = null;
    isDirtyRef.current = false;
    setFocusedField("primary");
    setDraftPrimary(derivedPrimary);
    setRangeError(null);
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
                onFocus={() => handleImperialFocus("primary")}
                onChange={(e) => {
                  const raw = e.target.value;
                  isDirtyRef.current = true;
                  setDraftPrimary(raw);
                  evaluateImperialFeetInches(raw, draftInches);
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
                onFocus={() => handleImperialFocus("inches")}
                onChange={(e) => {
                  const raw = e.target.value;
                  isDirtyRef.current = true;
                  setDraftInches(raw);
                  evaluateImperialFeetInches(draftPrimary, raw);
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
              onFocus={handleSingleFocus}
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
              onFocus={handleSingleFocus}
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
              onFocus={handleSingleFocus}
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
          min={safeMinMm}
          max={safeMaxMm}
          step={stepMm}
          value={[Math.min(safeMaxMm, Math.max(safeMinMm, valueMm))]}
          onValueChange={(vals) => {
            const first = vals[0];
            if (first !== undefined) {
              const nextMm = Math.round(first);
              pendingCommitPartsRef.current = null;
              isDirtyRef.current = false;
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
