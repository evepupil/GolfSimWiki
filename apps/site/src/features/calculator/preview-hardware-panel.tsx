"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Plus, RefreshCw, X, XCircle } from "lucide-react";
import type { CatalogProduct, UnitSystem } from "@golfsim/catalog";
import {
  CUSTOM_THROW_RATIO_BOUNDS,
  checkProductRoomFit,
  formatProductDisplayName,
  normalizeCustomThrowRatio,
  worstSafetyStatus,
  type ProductRoomFitResult,
  type RoomEvaluationResult,
  type RoomSpec,
  type SafetyStatus,
} from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  BUILDER_SLOTS,
  extractProductSpaceSpecs,
  type BuilderSlotDefinition,
  type BuilderSlotKey,
} from "@/components/gear/slot-metadata";
import { formatBlueprintDimension } from "@/components/blueprint/blueprint-helpers";
import { cn } from "@/lib/utils";

export interface PreviewHardwarePanelProps {
  readonly room: RoomSpec;
  readonly evaluation: RoomEvaluationResult;
  readonly selectedMonitor: CatalogProduct | null;
  readonly selectedProjector: CatalogProduct | null;
  readonly selectedEnclosure: CatalogProduct | null;
  readonly selectedMat: CatalogProduct | null;
  readonly customThrowRatio: number | null;
  readonly unitSystem: UnitSystem;
  readonly onOpenPicker: (slot: BuilderSlotDefinition) => void;
  readonly onClearSlot: (slotKey: BuilderSlotKey) => void;
  readonly onChangeCustomThrowRatio: (next: number | null) => void;
  readonly onClearAll: () => void;
  readonly className?: string | undefined;
}

interface PreviewIssue {
  readonly id: string;
  readonly title: string;
  readonly status: "warn" | "danger";
  readonly detail: string;
}

function getSlotDefinition(slotKey: BuilderSlotKey): BuilderSlotDefinition {
  const found = BUILDER_SLOTS.find((slot) => slot.slotKey === slotKey);
  if (!found) {
    throw new Error(`Missing slot definition for ${slotKey}`);
  }
  return found;
}

function StatusMiniIcon({ status }: { readonly status: SafetyStatus }) {
  switch (status) {
    case "safe":
      return <CheckCircle2 className="size-3" aria-hidden="true" />;
    case "warn":
      return <AlertTriangle className="size-3" aria-hidden="true" />;
    case "danger":
      return <XCircle className="size-3" aria-hidden="true" />;
  }
}

function formatSlotBadgeLabel(status: SafetyStatus): string {
  switch (status) {
    case "safe":
      return "Fits";
    case "warn":
      return "Note";
    case "danger":
      return "Conflict";
  }
}

function parseThrowRatioInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "." || trimmed === "0.") {
    return null;
  }
  if (!/^\d+(?:\.\d*)?$/.test(trimmed)) {
    return Number.NaN;
  }
  return Number(trimmed);
}

function CustomThrowRatioInput({
  value,
  onChange,
}: {
  readonly value: number | null;
  readonly onChange: (next: number | null) => void;
}) {
  const formattedProp = value !== null ? String(value) : "";
  const [focused, setFocused] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>(formattedProp);
  const [lastProp, setLastProp] = useState<number | null>(value);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const isDirtyRef = useRef<boolean>(false);

  if (value !== lastProp) {
    setLastProp(value);
    if (!focused) {
      setDraft(formattedProp);
      setRangeError(null);
    }
  }

  const displayed = focused ? draft : formattedProp;

  const handleChange = (raw: string) => {
    isDirtyRef.current = true;
    setDraft(raw);

    if (raw.trim() === "") {
      setRangeError(null);
      setLastProp(null);
      onChange(null);
      return;
    }

    const parsed = parseThrowRatioInput(raw);
    if (parsed === null) {
      setRangeError(null);
      return;
    }
    if (Number.isNaN(parsed) || parsed < CUSTOM_THROW_RATIO_BOUNDS.min || parsed > CUSTOM_THROW_RATIO_BOUNDS.max) {
      setRangeError(
        `Valid range: ${CUSTOM_THROW_RATIO_BOUNDS.min.toFixed(2)}–${CUSTOM_THROW_RATIO_BOUNDS.max.toFixed(2)}`,
      );
      return;
    }

    const normalized = normalizeCustomThrowRatio(parsed);
    setRangeError(null);
    setLastProp(normalized);
    onChange(normalized);
  };

  const commitOnFinish = (keepFocus: boolean) => {
    if (!isDirtyRef.current) {
      setRangeError(null);
      if (!keepFocus) {
        setFocused(false);
      }
      return;
    }

    const trimmed = draft.trim();
    if (trimmed === "") {
      setDraft("");
      setRangeError(null);
      setLastProp(null);
      onChange(null);
      isDirtyRef.current = false;
      if (!keepFocus) {
        setFocused(false);
      }
      return;
    }

    const parsed = parseThrowRatioInput(draft);
    if (
      parsed === null ||
      Number.isNaN(parsed) ||
      parsed < CUSTOM_THROW_RATIO_BOUNDS.min ||
      parsed > CUSTOM_THROW_RATIO_BOUNDS.max
    ) {
      setDraft(formattedProp);
      setRangeError(null);
      isDirtyRef.current = false;
      if (!keepFocus) {
        setFocused(false);
      }
      return;
    }

    const normalized = normalizeCustomThrowRatio(parsed);
    const nextStr = normalized !== null ? String(normalized) : "";
    setDraft(nextStr);
    setLastProp(normalized);
    onChange(normalized);
    setRangeError(null);
    isDirtyRef.current = false;
    if (!keepFocus) {
      setFocused(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitOnFinish(true);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="calc-custom-throw-ratio" className="text-xs font-medium text-muted-foreground">
          Custom Throw Ratio
        </label>
        <div className="flex items-center gap-1">
          <Input
            id="calc-custom-throw-ratio"
            type="text"
            inputMode="decimal"
            placeholder="0.50–0.75"
            aria-label="Custom projector throw ratio"
            aria-invalid={rangeError !== null || undefined}
            value={displayed}
            onFocus={() => {
              isDirtyRef.current = false;
              setFocused(true);
              setDraft(formattedProp);
              setRangeError(null);
            }}
            onChange={(e) => handleChange(e.target.value)}
            onBlur={() => commitOnFinish(false)}
            onKeyDown={handleKeyDown}
            className="h-7 w-22 px-2 text-right text-xs tabular-nums"
          />
          <span className="text-xs text-muted-foreground tabular-nums">:1</span>
          {value !== null && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear custom throw ratio"
              onClick={() => {
                setDraft("");
                setRangeError(null);
                setLastProp(null);
                isDirtyRef.current = false;
                onChange(null);
              }}
            >
              <X className="size-3" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {rangeError !== null && (
        <p role="alert" className="text-right text-[11px] leading-[14px] text-status-danger-fg tabular-nums">
          {rangeError}
        </p>
      )}
    </div>
  );
}

interface PreviewSlotCardProps {
  readonly slot: BuilderSlotDefinition;
  readonly product: CatalogProduct | null;
  readonly statusOverride?: SafetyStatus | undefined;
  readonly metaLine?: string | null | undefined;
  readonly onOpenPicker: (slot: BuilderSlotDefinition) => void;
  readonly onClearSlot: (slotKey: BuilderSlotKey) => void;
}

function PreviewSlotCard({ slot, product, statusOverride, metaLine, onOpenPicker, onClearSlot }: PreviewSlotCardProps) {
  if (product === null) {
    return (
      <button
        type="button"
        onClick={() => onOpenPicker(slot)}
        className="flex min-h-13 w-full items-center justify-between gap-2 rounded-xl border border-dashed border-input bg-background/60 px-3 py-2 text-left transition-colors hover:border-foreground hover:bg-muted/40"
      >
        <span className="text-xs font-medium text-muted-foreground">{slot.label}</span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
          <Plus className="size-3.5" aria-hidden="true" />
          Choose
        </span>
      </button>
    );
  }

  const effectiveStatus = statusOverride ?? "safe";
  const borderTone =
    effectiveStatus === "danger"
      ? "border-status-danger-stroke/65"
      : effectiveStatus === "warn"
        ? "border-dashed border-status-warn-stroke/70"
        : "border-border";

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col justify-between gap-1.5 rounded-xl border bg-background/60 p-2.5",
        borderTone,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] leading-[14px] font-semibold tracking-wide text-muted-foreground uppercase">
              {slot.label}
            </span>
            <Badge variant={effectiveStatus} className="px-1.5 py-0 text-[11px] leading-[14px]">
              <StatusMiniIcon status={effectiveStatus} />
              {formatSlotBadgeLabel(effectiveStatus)}
            </Badge>
          </div>
          <span className="line-clamp-1 text-xs leading-4 font-semibold text-foreground">
            {formatProductDisplayName(product)}
          </span>
          {metaLine !== null && metaLine !== undefined && (
            <span className="truncate text-[11px] leading-[14px] text-muted-foreground tabular-nums">{metaLine}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => onOpenPicker(slot)}
            aria-label={`Change ${slot.label}`}
          >
            <RefreshCw className="size-3" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => onClearSlot(slot.slotKey)}
            aria-label={`Clear ${slot.label}`}
            className="text-muted-foreground hover:text-status-danger-fg"
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function collectNonEstimateReasons(fit: ProductRoomFitResult): readonly string[] {
  return fit.reasons.filter((reason) => reason !== fit.depthEstimateNote);
}

export function PreviewHardwarePanel({
  room,
  evaluation,
  selectedMonitor,
  selectedProjector,
  selectedEnclosure,
  selectedMat,
  customThrowRatio,
  unitSystem,
  onOpenPicker,
  onClearSlot,
  onChangeCustomThrowRatio,
  onClearAll,
  className,
}: PreviewHardwarePanelProps) {
  const hasSecondarySelected = selectedEnclosure !== null || selectedMat !== null;
  const [secondaryExpanded, setSecondaryExpanded] = useState<boolean>(hasSecondarySelected);
  const showSecondary = secondaryExpanded || hasSecondarySelected;

  const lmSlot = getSlotDefinition("launchMonitorSlug");
  const pjSlot = getSlotDefinition("projectorSlug");
  const encSlot = getSlotDefinition("enclosureSlug");
  const matSlot = getSlotDefinition("matSlug");

  const effectiveRoom = evaluation.room;
  const lmFit =
    selectedMonitor !== null
      ? checkProductRoomFit(selectedMonitor, effectiveRoom, selectedEnclosure, unitSystem)
      : null;
  const pjFit =
    selectedProjector !== null
      ? checkProductRoomFit(selectedProjector, effectiveRoom, selectedEnclosure, unitSystem)
      : null;
  const encFit =
    selectedEnclosure !== null ? checkProductRoomFit(selectedEnclosure, effectiveRoom, null, unitSystem) : null;
  const matFit = selectedMat !== null ? checkProductRoomFit(selectedMat, room, selectedEnclosure, unitSystem) : null;

  const collision = evaluation.optics.overheadMonitorCollision;
  const collisionStatus: SafetyStatus = collision?.status ?? "safe";

  const lmStatus: SafetyStatus | undefined =
    lmFit !== null ? worstSafetyStatus([lmFit.status, collisionStatus]) : undefined;
  const pjStatus: SafetyStatus | undefined =
    pjFit !== null ? worstSafetyStatus([pjFit.status, collisionStatus]) : undefined;

  const lmPlacementMeta = evaluation.blueprint.topView.launchMonitorPlacement.distanceLabel;
  const pjSpecMeta =
    selectedProjector !== null
      ? extractProductSpaceSpecs(selectedProjector, unitSystem).slice(0, 2).join(" · ") || null
      : null;
  const encSpecMeta =
    selectedEnclosure !== null
      ? extractProductSpaceSpecs(selectedEnclosure, unitSystem).slice(0, 2).join(" · ") || null
      : null;
  const matSpecMeta =
    selectedMat !== null ? extractProductSpaceSpecs(selectedMat, unitSystem).slice(0, 2).join(" · ") || null : null;

  const issues: PreviewIssue[] = [];
  if (selectedMonitor !== null && lmFit !== null) {
    const lmReasons = collectNonEstimateReasons(lmFit);
    if (lmFit.status !== "safe" && lmReasons.length > 0) {
      issues.push({
        id: "lm-fit",
        title: formatProductDisplayName(selectedMonitor),
        status: lmFit.status,
        detail: lmReasons.join(" "),
      });
    }
  }
  if (selectedProjector !== null && pjFit !== null) {
    const pjReasons = collectNonEstimateReasons(pjFit);
    if (pjFit.status !== "safe" && pjReasons.length > 0) {
      issues.push({
        id: "pj-fit",
        title: formatProductDisplayName(selectedProjector),
        status: pjFit.status,
        detail: pjReasons.join(" "),
      });
    }
  } else if (customThrowRatio !== null) {
    if (!evaluation.optics.throwFitsRoomDepth) {
      issues.push({
        id: "custom-tr-depth",
        title: `Custom Throw (${customThrowRatio.toFixed(2)}:1)`,
        status: "danger",
        detail: `Minimum throw (${formatBlueprintDimension(evaluation.optics.throwMinMm, unitSystem)}) exceeds available room depth.`,
      });
    } else if (evaluation.optics.shadowStatus !== "safe") {
      issues.push({
        id: "custom-tr-shadow",
        title: `Custom Throw (${customThrowRatio.toFixed(2)}:1)`,
        status: evaluation.optics.shadowStatus,
        detail: "Rear mount crosses golfer shoulder line and casts a screen shadow.",
      });
    }
  }
  if (collision !== null && collision.status !== "safe") {
    issues.push({
      id: "overhead-collision",
      title: "Overhead Mount Clearance",
      status: collision.status,
      detail: collision.detail,
    });
  }
  if (selectedEnclosure !== null && encFit !== null && encFit.status !== "safe" && encFit.reasons.length > 0) {
    issues.push({
      id: "enc-fit",
      title: formatProductDisplayName(selectedEnclosure),
      status: encFit.status,
      detail: encFit.reasons.join(" "),
    });
  }
  if (selectedMat !== null && matFit !== null && matFit.status !== "safe" && matFit.reasons.length > 0) {
    issues.push({
      id: "mat-fit",
      title: formatProductDisplayName(selectedMat),
      status: matFit.status,
      detail: matFit.reasons.join(" "),
    });
  }

  const hasAnyPreview =
    selectedMonitor !== null ||
    selectedProjector !== null ||
    selectedEnclosure !== null ||
    selectedMat !== null ||
    customThrowRatio !== null;

  const secondaryCount = Number(selectedEnclosure !== null) + Number(selectedMat !== null);

  return (
    <div className={cn("flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs leading-4 font-semibold tracking-wide text-muted-foreground uppercase">
          Preview Hardware
        </span>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            aria-expanded={showSecondary}
            onClick={() => setSecondaryExpanded((prev) => !prev)}
          >
            <span>{secondaryCount > 0 ? `Enclosure / Mat (${String(secondaryCount)})` : "Enclosure / Mat"}</span>
            {showSecondary ? (
              <ChevronUp className="size-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-3" aria-hidden="true" />
            )}
          </Button>

          {hasAnyPreview && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onClearAll}
              className="text-muted-foreground hover:text-status-danger-fg"
            >
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Primary Preview Row: Launch Monitor + Projector / Custom Throw Ratio */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <PreviewSlotCard
          slot={lmSlot}
          product={selectedMonitor}
          statusOverride={lmStatus}
          metaLine={lmPlacementMeta}
          onOpenPicker={onOpenPicker}
          onClearSlot={onClearSlot}
        />

        {selectedProjector !== null ? (
          <PreviewSlotCard
            slot={pjSlot}
            product={selectedProjector}
            statusOverride={pjStatus}
            metaLine={pjSpecMeta}
            onOpenPicker={onOpenPicker}
            onClearSlot={onClearSlot}
          />
        ) : (
          <div
            className={cn(
              "flex flex-col justify-between gap-1.5 rounded-xl border px-3 py-2",
              customThrowRatio !== null
                ? collisionStatus === "danger" ||
                  !evaluation.optics.throwFitsRoomDepth ||
                  evaluation.optics.shadowStatus === "danger"
                  ? "border-status-danger-stroke/65 bg-background/60"
                  : collisionStatus === "warn" || evaluation.optics.shadowStatus === "warn"
                    ? "border-dashed border-status-warn-stroke/70 bg-background/60"
                    : "border-border bg-background/60"
                : "border-dashed border-input bg-background/60",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">{pjSlot.label}</span>
              <button
                type="button"
                onClick={() => onOpenPicker(pjSlot)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-foreground hover:underline"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Choose
              </button>
            </div>

            <CustomThrowRatioInput value={customThrowRatio} onChange={onChangeCustomThrowRatio} />
          </div>
        )}
      </div>

      {/* Secondary Preview Row: Enclosure & Hitting Mat */}
      {showSecondary && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <PreviewSlotCard
            slot={encSlot}
            product={selectedEnclosure}
            statusOverride={encFit?.status}
            metaLine={encSpecMeta}
            onOpenPicker={onOpenPicker}
            onClearSlot={onClearSlot}
          />
          <PreviewSlotCard
            slot={matSlot}
            product={selectedMat}
            statusOverride={matFit?.status}
            metaLine={matSpecMeta}
            onOpenPicker={onOpenPicker}
            onClearSlot={onClearSlot}
          />
        </div>
      )}

      {/* Explicit Room / Collision Warnings for Incompatible Preview Hardware */}
      {issues.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {issues.map((issue) => {
            const isDanger = issue.status === "danger";
            return (
              <div
                key={issue.id}
                role="status"
                className={cn(
                  "flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs leading-4 tabular-nums",
                  isDanger
                    ? "border-status-danger-stroke/55 bg-status-danger-bg text-status-danger-fg"
                    : "border-dashed border-status-warn-stroke/65 bg-status-warn-bg text-status-warn-fg",
                )}
              >
                {isDanger ? (
                  <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                )}
                <p className="min-w-0">
                  <span className="font-semibold">{issue.title}:</span> {issue.detail}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
