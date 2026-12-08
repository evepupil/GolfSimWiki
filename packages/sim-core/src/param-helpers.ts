import { formatFullProductName, formatLength } from "@golfsim/catalog";
import type { AspectRatioId, CatalogProduct, MissingReason, ParameterValueRecord, UnitSystem } from "@golfsim/catalog";
import { ROOM_PRESETS, type RoomObstaclesSpec, type RoomPreset, type RoomSpec, type SafetyStatus } from "./types";

const MM_PER_INCH = 25.4;

export const MIN_ROOM_WIDTH_MM = 600;
export const MAX_ROOM_WIDTH_MM = 30000;
export const MIN_ROOM_DEPTH_MM = 600;
export const MAX_ROOM_DEPTH_MM = 30000;
export const MIN_ROOM_CEILING_MM = 300;
export const MAX_ROOM_CEILING_MM = 12000;
export const MIN_GOLFER_HEIGHT_MM = 1200;
export const MAX_GOLFER_HEIGHT_MM = 2500;
export const MIN_MAT_THICKNESS_MM = 0;
export const MAX_MAT_THICKNESS_MM = 600;
export const MIN_OPENER_DROP_MM = 50;
export const MAX_OPENER_DROP_MM = 1500;

function sanitizeFiniteInt(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * Sanitizes and clamps a `RoomSpec` so every geometry module operates on finite,
 * physically bounded integer millimeters regardless of untrusted UI or test inputs.
 */
export function normalizeRoomSpec(room: RoomSpec): RoomSpec {
  const defaults = ROOM_PRESETS["single-garage"];
  const widthMm = sanitizeFiniteInt(room.widthMm, defaults.widthMm, MIN_ROOM_WIDTH_MM, MAX_ROOM_WIDTH_MM);
  const depthMm = sanitizeFiniteInt(room.depthMm, defaults.depthMm, MIN_ROOM_DEPTH_MM, MAX_ROOM_DEPTH_MM);
  const ceilingMm = sanitizeFiniteInt(room.ceilingMm, defaults.ceilingMm, MIN_ROOM_CEILING_MM, MAX_ROOM_CEILING_MM);
  const golferHeightMm = sanitizeFiniteInt(
    room.golferHeightMm,
    defaults.golferHeightMm,
    MIN_GOLFER_HEIGHT_MM,
    MAX_GOLFER_HEIGHT_MM,
  );
  const matThicknessMm = sanitizeFiniteInt(
    room.matThicknessMm,
    defaults.matThicknessMm,
    MIN_MAT_THICKNESS_MM,
    MAX_MAT_THICKNESS_MM,
  );

  const openerDropMm =
    room.obstacles.openerDropMm !== undefined
      ? sanitizeFiniteInt(
          room.obstacles.openerDropMm,
          defaults.obstacles.openerDropMm ?? 305,
          MIN_OPENER_DROP_MM,
          MAX_OPENER_DROP_MM,
        )
      : undefined;

  const lowBeamHeightMm =
    room.obstacles.lowBeamHeightMm !== null && Number.isFinite(room.obstacles.lowBeamHeightMm)
      ? Math.min(MAX_ROOM_CEILING_MM, Math.max(0, Math.round(room.obstacles.lowBeamHeightMm)))
      : null;

  const sideClearanceLeftMm = sanitizeFiniteInt(room.obstacles.sideClearanceLeftMm, 0, 0, MAX_ROOM_WIDTH_MM);
  const sideClearanceRightMm = sanitizeFiniteInt(room.obstacles.sideClearanceRightMm, 0, 0, MAX_ROOM_WIDTH_MM);

  const obstacles: RoomObstaclesSpec =
    openerDropMm !== undefined
      ? {
          hasOverheadGarageOpener: room.obstacles.hasOverheadGarageOpener,
          openerDropMm,
          lowBeamHeightMm,
          sideClearanceLeftMm,
          sideClearanceRightMm,
        }
      : {
          hasOverheadGarageOpener: room.obstacles.hasOverheadGarageOpener,
          lowBeamHeightMm,
          sideClearanceLeftMm,
          sideClearanceRightMm,
        };

  return {
    widthMm,
    depthMm,
    ceilingMm,
    golferHeightMm,
    handedness: room.handedness,
    matThicknessMm,
    targetAspectRatio: room.targetAspectRatio,
    obstacles,
  };
}

const STATUS_RANK: Readonly<Record<SafetyStatus, number>> = {
  safe: 0,
  warn: 1,
  danger: 2,
};

export function worstSafetyStatus(statuses: readonly SafetyStatus[]): SafetyStatus {
  let worst: SafetyStatus = "safe";
  for (const status of statuses) {
    if (STATUS_RANK[status] > STATUS_RANK[worst]) {
      worst = status;
    }
  }
  return worst;
}

export function presetToRoomSpec(preset: RoomPreset): RoomSpec {
  const obstacles =
    preset.obstacles.openerDropMm !== undefined
      ? {
          hasOverheadGarageOpener: preset.obstacles.hasOverheadGarageOpener,
          openerDropMm: preset.obstacles.openerDropMm,
          lowBeamHeightMm: preset.obstacles.lowBeamHeightMm,
          sideClearanceLeftMm: preset.obstacles.sideClearanceLeftMm,
          sideClearanceRightMm: preset.obstacles.sideClearanceRightMm,
        }
      : {
          hasOverheadGarageOpener: preset.obstacles.hasOverheadGarageOpener,
          lowBeamHeightMm: preset.obstacles.lowBeamHeightMm,
          sideClearanceLeftMm: preset.obstacles.sideClearanceLeftMm,
          sideClearanceRightMm: preset.obstacles.sideClearanceRightMm,
        };

  return {
    widthMm: preset.widthMm,
    depthMm: preset.depthMm,
    ceilingMm: preset.ceilingMm,
    golferHeightMm: preset.golferHeightMm,
    handedness: preset.handedness,
    matThicknessMm: preset.matThicknessMm,
    targetAspectRatio: preset.targetAspectRatio,
    obstacles,
  };
}

export function aspectRatioToNumber(ratio: AspectRatioId): number {
  switch (ratio) {
    case "4:3":
      return 4 / 3;
    case "16:9":
      return 16 / 9;
    case "16:10":
      return 16 / 10;
    case "1:1":
      return 1;
  }
}

export function isAspectRatioId(value: string): value is AspectRatioId {
  return value === "4:3" || value === "16:9" || value === "16:10" || value === "1:1";
}

export function getParamRecord(product: CatalogProduct | null | undefined, key: string): ParameterValueRecord | null {
  if (!product) {
    return null;
  }
  return product.parameters[key] ?? null;
}

export function getNumberParam(product: CatalogProduct | null | undefined, key: string): number | null {
  const record = getParamRecord(product, key);
  if (record?.status === "present" && typeof record.value === "number" && Number.isFinite(record.value)) {
    return record.value;
  }
  return null;
}

export function getBooleanParam(product: CatalogProduct | null | undefined, key: string): boolean | null {
  const record = getParamRecord(product, key);
  if (record?.status === "present" && typeof record.value === "boolean") {
    return record.value;
  }
  return null;
}

export function getStringParam(product: CatalogProduct | null | undefined, key: string): string | null {
  const record = getParamRecord(product, key);
  if (record?.status === "present" && typeof record.value === "string") {
    return record.value;
  }
  return null;
}

export function getStringListParam(product: CatalogProduct | null | undefined, key: string): readonly string[] {
  const record = getParamRecord(product, key);
  if (record?.status !== "present") {
    return [];
  }
  if (Array.isArray(record.value)) {
    return record.value.filter((item): item is string => typeof item === "string");
  }
  if (typeof record.value === "string") {
    return [record.value];
  }
  return [];
}

export function getMissingParamReason(product: CatalogProduct | null | undefined, key: string): MissingReason | null {
  const record = getParamRecord(product, key);
  if (record?.status === "missing") {
    return record.reason;
  }
  return null;
}

export function mmToInches(mm: number, decimals = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round((mm / MM_PER_INCH) * factor) / factor;
}

export function formatInchesSigned(mm: number, decimals = 1): string {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  const sign = safeMm < 0 ? "-" : "+";
  const absInches = Math.abs(mmToInches(safeMm, decimals));
  return `${sign}${absInches.toFixed(decimals)} in`;
}

export function formatInchesUnsigned(mm: number, decimals = 0): string {
  const inches = Math.abs(mmToInches(mm, decimals));
  return `${inches.toFixed(decimals)} in`;
}

/**
 * Formats a strictly positive lateral offset in inches, guaranteeing at least "1 in"
 * when 0 < mm < 12.7 so narrow-boundary labels never display "0 in Offset Needed".
 */
export function formatNonZeroOffsetInches(mm: number): string {
  const absMm = Math.abs(mm);
  if (absMm <= 0) {
    return "0 in";
  }
  const wholeInches = Math.max(1, Math.round(absMm / MM_PER_INCH));
  return `${String(wholeInches)} in`;
}

export function formatFeetInches(mm: number): string {
  const totalInches = Math.round(Math.abs(mm) / MM_PER_INCH);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  const prefix = mm < 0 ? "-" : "";
  return `${prefix}${String(feet)}'${String(inches)}"`;
}

export function formatMeters(mm: number): string {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  const roundedMeters = Math.round((safeMm / 1000) * 100) / 100;
  return `${roundedMeters.toFixed(2)} m`;
}

export function formatDimensionByUnit(mm: number, unitSystem: UnitSystem = "imperial"): string {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  if (unitSystem === "metric") {
    const sign = safeMm < 0 ? "-" : "";
    return `${sign}${formatLength(Math.abs(safeMm), "metric")}`;
  }
  return formatFeetInches(safeMm);
}

export function formatSmallLengthByUnit(mm: number, decimals = 0, unitSystem: UnitSystem = "imperial"): string {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  if (unitSystem === "metric") {
    const absMm = Math.abs(safeMm);
    if (absMm === 0) {
      return decimals === 0 ? "0 cm" : "0.0 cm";
    }
    return formatLength(absMm, "metric", { metricDecimals: decimals === 0 ? 0 : 1 });
  }
  return formatInchesUnsigned(safeMm, decimals);
}

export function formatSignedMarginByUnit(mm: number, decimals = 1, unitSystem: UnitSystem = "imperial"): string {
  const safeMm = Number.isFinite(mm) ? mm : 0;
  if (unitSystem === "metric") {
    const sign = safeMm < 0 ? "-" : "+";
    const cm = Math.abs(safeMm) / 10;
    return `${sign}${cm.toFixed(decimals)} cm`;
  }
  return formatInchesSigned(safeMm, decimals);
}

export function formatNonZeroOffsetByUnit(mm: number, unitSystem: UnitSystem = "imperial"): string {
  if (unitSystem === "metric") {
    const absMm = Math.abs(mm);
    if (absMm <= 0) {
      return "0 cm";
    }
    return `${String(Math.max(1, Math.round(absMm / 10)))} cm`;
  }
  return formatNonZeroOffsetInches(mm);
}

export function formatProductDisplayName(product: CatalogProduct): string {
  return formatFullProductName(product.brandName, product.modelName);
}

export function formatUsd(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const formatted = Math.abs(rounded).toLocaleString("en-US");
  return `${sign}$${formatted}`;
}
