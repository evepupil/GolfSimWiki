import type { AspectRatioId, CatalogProduct, MissingReason, ParameterValueRecord, UnitSystem } from "@golfsim/catalog";
import type { RoomPreset, RoomSpec, SafetyStatus } from "./types";

const MM_PER_INCH = 25.4;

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
  const inches = mmToInches(mm, decimals);
  const sign = inches >= 0 ? "+" : "";
  return `${sign}${inches.toFixed(decimals)} in`;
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
  return `${(mm / 1000).toFixed(2)} m`;
}

export function formatDimensionByUnit(mm: number, unitSystem: UnitSystem = "imperial"): string {
  if (unitSystem === "metric") {
    const sign = mm < 0 ? "-" : "";
    const absMm = Math.abs(mm);
    if (absMm >= 1000) {
      return `${sign}${(absMm / 1000).toFixed(2)} m`;
    }
    return `${sign}${String(Math.round(absMm / 10))} cm`;
  }
  return formatFeetInches(mm);
}

export function formatSmallLengthByUnit(mm: number, decimals = 0, unitSystem: UnitSystem = "imperial"): string {
  if (unitSystem === "metric") {
    const absMm = Math.abs(mm);
    if (absMm >= 1000) {
      return `${(absMm / 1000).toFixed(2)} m`;
    }
    const cm = absMm / 10;
    return `${cm.toFixed(decimals === 0 ? 0 : 1)} cm`;
  }
  return formatInchesUnsigned(mm, decimals);
}

export function formatSignedMarginByUnit(mm: number, decimals = 1, unitSystem: UnitSystem = "imperial"): string {
  if (unitSystem === "metric") {
    const sign = mm >= 0 ? "+" : "-";
    const cm = Math.abs(mm) / 10;
    return `${sign}${cm.toFixed(decimals)} cm`;
  }
  return formatInchesSigned(mm, decimals);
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
  const brand = product.brandName.trim();
  const model = product.modelName.trim();
  if (brand === "" || model.toLowerCase().startsWith(brand.toLowerCase())) {
    return model;
  }
  return `${brand} ${model}`;
}

export function formatUsd(amount: number): string {
  const rounded = Math.round(amount);
  const sign = rounded < 0 ? "-" : "";
  const formatted = Math.abs(rounded).toLocaleString("en-US");
  return `${sign}$${formatted}`;
}
