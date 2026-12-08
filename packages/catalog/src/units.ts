import { formatMissingReason } from "./missing";
import type { ParameterDefinition, ParameterPrimitiveValue, ParameterValueRecord, UnitSystem } from "./types";

export type LengthInputUnit = "mm" | "cm" | "m" | "in" | "ft";
export type WeightInputUnit = "g" | "kg" | "lb" | "oz";

export interface FormatLengthOptions {
  readonly precision?: "feet_inches" | "inches_only";
  readonly metricDecimals?: 0 | 1;
}

const MM_PER_INCH = 25.4;
const MM_PER_FOOT = 304.8;
const INCHES_PER_FOOT = 12;
const GRAMS_PER_POUND = 453.59237;
const GRAMS_PER_OUNCE = GRAMS_PER_POUND / 16;
const SMALL_IMPERIAL_THRESHOLD_MM = 305;

const LENGTH_UNIT_TO_MM: Readonly<Record<LengthInputUnit, number>> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: MM_PER_INCH,
  ft: MM_PER_FOOT,
};

const WEIGHT_UNIT_TO_GRAMS: Readonly<Record<WeightInputUnit, number>> = {
  g: 1,
  kg: 1000,
  lb: GRAMS_PER_POUND,
  oz: GRAMS_PER_OUNCE,
};

const SPECIAL_TOKEN_LABELS: Readonly<Record<string, string>> = {
  pc: "PC",
  ios: "iOS",
  ipados: "iPadOS",
  macos: "macOS",
  diy: "DIY",
  led: "LED",
  uhd: "UHD",
  rtx: "RTX",
  gpu: "GPU",
};

function normalizeQuotesAndWhitespace(raw: string): string {
  return raw
    .trim()
    .replace(/[\u2033\u201C\u201D]/g, '"')
    .replace(/[\u2032\u2018\u2019]/g, "'")
    .replace(/''/g, '"')
    .replace(/,/g, "")
    .replace(/\s+/g, " ");
}

function assertPositiveSafeInteger(rounded: number, context: string): number {
  if (!Number.isFinite(rounded) || !Number.isSafeInteger(rounded) || rounded <= 0) {
    throw new RangeError(`${context} must round to a positive safe integer, received ${String(rounded)}`);
  }
  return rounded;
}

function parseNonNegativeQuantity(rawNumber: string, context: string): number {
  const trimmed = rawNumber.trim();
  const mixedFractionMatch = /^(\d+)\s*(?:-\s*|\s+)(\d+)\/(\d+)$/.exec(trimmed);
  if (mixedFractionMatch) {
    const whole = Number(mixedFractionMatch[1]);
    const num = Number(mixedFractionMatch[2]);
    const den = Number(mixedFractionMatch[3]);
    if (den === 0) {
      throw new RangeError(`Zero denominator in ${context}`);
    }
    if (!Number.isFinite(whole) || !Number.isFinite(num) || !Number.isFinite(den) || den < 0) {
      throw new RangeError(`Overflow or non-finite fraction "${rawNumber}" in ${context}`);
    }
    const result = whole + num / den;
    if (!Number.isFinite(result) || result < 0) {
      throw new RangeError(`Overflow or invalid mixed fraction "${rawNumber}" in ${context}`);
    }
    return result;
  }

  const fractionMatch = /^(\d+)\/(\d+)$/.exec(trimmed);
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (den === 0) {
      throw new RangeError(`Zero denominator in ${context}`);
    }
    if (!Number.isFinite(num) || !Number.isFinite(den) || den < 0) {
      throw new RangeError(`Overflow or non-finite fraction "${rawNumber}" in ${context}`);
    }
    const result = num / den;
    if (!Number.isFinite(result) || result < 0) {
      throw new RangeError(`Overflow or invalid fraction "${rawNumber}" in ${context}`);
    }
    return result;
  }

  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
    throw new Error(`Invalid numeric value "${rawNumber}" in ${context}`);
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new RangeError(`Out-of-range numeric value "${rawNumber}" in ${context}`);
  }
  return parsed;
}

function resolveLengthUnitAlias(rawUnit: string): LengthInputUnit | null {
  const normalized = rawUnit.trim().toLowerCase();
  switch (normalized) {
    case "mm":
    case "millimeter":
    case "millimeters":
    case "millimetre":
    case "millimetres":
      return "mm";
    case "cm":
    case "centimeter":
    case "centimeters":
    case "centimetre":
    case "centimetres":
      return "cm";
    case "m":
    case "meter":
    case "meters":
    case "metre":
    case "metres":
      return "m";
    case "in":
    case "inch":
    case "inches":
    case '"':
      return "in";
    case "ft":
    case "foot":
    case "feet":
    case "'":
      return "ft";
    default:
      return null;
  }
}

function resolveWeightUnitAlias(rawUnit: string): WeightInputUnit | null {
  const normalized = rawUnit.trim().toLowerCase();
  switch (normalized) {
    case "g":
    case "gram":
    case "grams":
      return "g";
    case "kg":
    case "kilogram":
    case "kilograms":
      return "kg";
    case "lb":
    case "lbs":
    case "pound":
    case "pounds":
      return "lb";
    case "oz":
    case "ounce":
    case "ounces":
      return "oz";
    default:
      return null;
  }
}

/**
 * Parses an imperial or metric length (`"9 ft 6 in"`, `"9' 6\""`, `"9′ 6′′"`, `"9.5 ft"`,
 * `"114 in"`, `"114\""`, `"2.9 m"`, `"290 cm"`, `2896`, etc.) and rounds to a positive
 * safe integer in millimeters.
 */
export function parseLengthToMm(input: string | number, defaultUnit: LengthInputUnit = "mm"): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) {
      throw new RangeError(`Length must be a positive finite number, received ${String(input)}`);
    }
    const rounded = Math.round(input * LENGTH_UNIT_TO_MM[defaultUnit]);
    return assertPositiveSafeInteger(rounded, `Length "${String(input)} ${defaultUnit}"`);
  }

  const normalized = normalizeQuotesAndWhitespace(input);
  if (normalized.length === 0) {
    throw new Error("Length input string cannot be empty");
  }
  if (normalized.startsWith("-")) {
    throw new RangeError(`Length cannot be negative: "${input}"`);
  }

  // 1. Compound feet + inches, e.g. "9 ft 6 in", "9' 6\"", "9′ 6′′", "9 ft 6 1/2 in"
  const compoundFtInMatch =
    /^(\d+(?:\.\d+)?)\s*(?:ft|feet|foot|')\s*(\d+(?:\.\d+|\s+\d+\/\d+|-\d+\/\d+)?|\d+\/\d+)\s*(?:in|inch|inches|")?$/i.exec(
      normalized,
    );
  if (compoundFtInMatch) {
    const feetText = compoundFtInMatch[1];
    const inchesText = compoundFtInMatch[2];
    if (feetText === undefined || inchesText === undefined) {
      throw new Error(`Invalid compound length "${input}"`);
    }
    const feet = parseNonNegativeQuantity(feetText, `length "${input}"`);
    const inches = parseNonNegativeQuantity(inchesText, `length "${input}"`);
    const rounded = Math.round(feet * MM_PER_FOOT + inches * MM_PER_INCH);
    return assertPositiveSafeInteger(rounded, `Length "${input}"`);
  }

  // 2. Bare number string without unit
  if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) {
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) {
      throw new RangeError(`Length must be positive and finite: "${input}"`);
    }
    const rounded = Math.round(num * LENGTH_UNIT_TO_MM[defaultUnit]);
    return assertPositiveSafeInteger(rounded, `Length "${input}"`);
  }

  // 3. Single value + unit (supports decimals and mixed fractions like "2 3/8 in" or "114\"")
  const singleUnitMatch = /^(.+?)\s*([a-zA-Z]+|'|")$/.exec(normalized);
  if (!singleUnitMatch) {
    throw new Error(`Unable to parse length "${input}"`);
  }
  const valuePart = singleUnitMatch[1];
  const unitPart = singleUnitMatch[2];
  if (valuePart === undefined || unitPart === undefined) {
    throw new Error(`Unable to parse length "${input}"`);
  }
  const resolvedUnit = resolveLengthUnitAlias(unitPart);
  if (resolvedUnit === null) {
    throw new Error(`Unsupported length unit "${unitPart}" in "${input}"`);
  }
  const quantity = parseNonNegativeQuantity(valuePart, `length "${input}"`);
  const rounded = Math.round(quantity * LENGTH_UNIT_TO_MM[resolvedUnit]);
  return assertPositiveSafeInteger(rounded, `Length "${input}"`);
}

/**
 * Parses a weight value (`"12.5 lb"`, `"5.67 kg"`, `"4 lb 8 oz"`, `"200 oz"`, `5670`, etc.)
 * and rounds to a positive safe integer in grams.
 */
export function parseWeightToGrams(input: string | number, defaultUnit: WeightInputUnit = "g"): number {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input <= 0) {
      throw new RangeError(`Weight must be a positive finite number, received ${String(input)}`);
    }
    const rounded = Math.round(input * WEIGHT_UNIT_TO_GRAMS[defaultUnit]);
    return assertPositiveSafeInteger(rounded, `Weight "${String(input)} ${defaultUnit}"`);
  }

  const normalized = normalizeQuotesAndWhitespace(input);
  if (normalized.length === 0) {
    throw new Error("Weight input string cannot be empty");
  }
  if (normalized.startsWith("-")) {
    throw new RangeError(`Weight cannot be negative: "${input}"`);
  }

  // 1. Compound pounds + ounces, e.g. "4 lb 8 oz", "4 lbs 8.5 oz"
  const compoundLbOzMatch = /^(\d+(?:\.\d+)?)\s*(?:lb|lbs|pound|pounds)\s*(\d+(?:\.\d+)?)\s*(?:oz|ounce|ounces)$/i.exec(
    normalized,
  );
  if (compoundLbOzMatch) {
    const lbText = compoundLbOzMatch[1];
    const ozText = compoundLbOzMatch[2];
    if (lbText === undefined || ozText === undefined) {
      throw new Error(`Invalid compound weight "${input}"`);
    }
    const lbs = parseNonNegativeQuantity(lbText, `weight "${input}"`);
    const oz = parseNonNegativeQuantity(ozText, `weight "${input}"`);
    const rounded = Math.round(lbs * GRAMS_PER_POUND + oz * GRAMS_PER_OUNCE);
    return assertPositiveSafeInteger(rounded, `Weight "${input}"`);
  }

  // 2. Bare numeric string
  if (/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized)) {
    const num = Number(normalized);
    if (!Number.isFinite(num) || num <= 0) {
      throw new RangeError(`Weight must be positive and finite: "${input}"`);
    }
    const rounded = Math.round(num * WEIGHT_UNIT_TO_GRAMS[defaultUnit]);
    return assertPositiveSafeInteger(rounded, `Weight "${input}"`);
  }

  // 3. Single value + unit
  const singleUnitMatch = /^(.+?)\s*([a-zA-Z]+)$/.exec(normalized);
  if (!singleUnitMatch) {
    throw new Error(`Unable to parse weight "${input}"`);
  }
  const valuePart = singleUnitMatch[1];
  const unitPart = singleUnitMatch[2];
  if (valuePart === undefined || unitPart === undefined) {
    throw new Error(`Unable to parse weight "${input}"`);
  }
  const resolvedUnit = resolveWeightUnitAlias(unitPart);
  if (resolvedUnit === null) {
    throw new Error(`Unsupported weight unit "${unitPart}" in "${input}"`);
  }
  const quantity = parseNonNegativeQuantity(valuePart, `weight "${input}"`);
  const rounded = Math.round(quantity * WEIGHT_UNIT_TO_GRAMS[resolvedUnit]);
  return assertPositiveSafeInteger(rounded, `Weight "${input}"`);
}

/**
 * Formats a millimeter length into imperial (`9' 6"`, `10' 0"`, `2.4"`)
 * or metric (`2.90 m`, `6.0 cm`) display text, carrying over cleanly at unit boundaries.
 */
export function formatLength(mm: number, system: UnitSystem, options?: FormatLengthOptions): string {
  if (!Number.isFinite(mm) || mm < 0) {
    throw new RangeError(`Length in mm must be a non-negative finite number, received ${String(mm)}`);
  }

  if (mm === 0) {
    return system === "imperial" ? '0"' : "0 mm";
  }

  if (system === "metric") {
    const metricDecimals = options?.metricDecimals ?? 1;
    if (metricDecimals === 0) {
      const roundedCm = Math.round(mm / 10);
      if (roundedCm >= 100) {
        const roundedMeters = Math.round((mm / 1000) * 100) / 100;
        return `${roundedMeters.toFixed(2)} m`;
      }
      return `${String(roundedCm)} cm`;
    }
    const roundedMm = Math.round(mm);
    if (roundedMm >= 1000) {
      const roundedMeters = Math.round((mm / 1000) * 100) / 100;
      return `${roundedMeters.toFixed(2)} m`;
    }
    return `${(roundedMm / 10).toFixed(1)} cm`;
  }

  const precision = options?.precision;
  if (precision === "inches_only") {
    const roundedTenth = Math.round((mm / MM_PER_INCH) * 10) / 10;
    return `${String(roundedTenth)}"`;
  }

  if (precision === undefined && mm < SMALL_IMPERIAL_THRESHOLD_MM) {
    const roundedTenth = Math.round((mm / MM_PER_INCH) * 10) / 10;
    if (roundedTenth < INCHES_PER_FOOT) {
      return `${String(roundedTenth)}"`;
    }
  }

  const totalWholeInches = Math.round(mm / MM_PER_INCH);
  const feet = Math.floor(totalWholeInches / INCHES_PER_FOOT);
  const inches = totalWholeInches % INCHES_PER_FOOT;
  return `${String(feet)}' ${String(inches)}"`;
}

/**
 * Formats weight in grams into imperial (`12.5 lb`) or metric (`5.67 kg`, `148 g`),
 * carrying over cleanly at the 1000 g -> `1.00 kg` boundary.
 */
export function formatWeight(grams: number, system: UnitSystem): string {
  if (!Number.isFinite(grams) || grams < 0) {
    throw new RangeError(`Weight in grams must be a non-negative finite number, received ${String(grams)}`);
  }

  if (grams === 0) {
    return system === "imperial" ? "0 lb" : "0 g";
  }

  if (system === "metric") {
    const roundedGrams = Math.round(grams);
    if (roundedGrams >= 1000) {
      return `${(grams / 1000).toFixed(2)} kg`;
    }
    return `${String(roundedGrams)} g`;
  }

  const pounds = grams / GRAMS_PER_POUND;
  if (pounds < 1) {
    const roundedHundredth = Math.round(pounds * 100) / 100;
    return `${String(roundedHundredth)} lb`;
  }
  const roundedTenth = Math.round(pounds * 10) / 10;
  return `${String(roundedTenth)} lb`;
}

const usdWholeFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const usdCentsFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats a US dollar amount (`$2,999`, `$159.99`, `$0`).
 */
export function formatUsd(usd: number): string {
  if (!Number.isFinite(usd)) {
    throw new RangeError(`USD amount must be a finite number, received ${String(usd)}`);
  }
  const normalized = Object.is(usd, -0) || Math.abs(usd) < 0.005 ? 0 : usd;
  const totalCents = Math.round(Math.abs(normalized) * 100);
  const hasCents = totalCents % 100 !== 0;
  return hasCents ? usdCentsFormatter.format(normalized) : usdWholeFormatter.format(normalized);
}

function formatEnumToken(value: string): string {
  // Preserve values that already contain uppercase letters, colons, slashes, or digits like "4K UHD", "16:9", "1080p"
  if (!/^[a-z][a-z0-9_]*$/.test(value)) {
    return value;
  }
  return value
    .split("_")
    .map((word) => {
      const special = SPECIAL_TOKEN_LABELS[word];
      if (special !== undefined) {
        return special;
      }
      const firstChar = word[0];
      return firstChar !== undefined ? `${firstChar.toUpperCase()}${word.slice(1)}` : word;
    })
    .join(" ");
}

function formatNumericWithUnit(value: number, paramDef: ParameterDefinition, system: UnitSystem): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Numeric parameter "${paramDef.key}" must be a finite number, received ${String(value)}`);
  }

  switch (paramDef.unit) {
    case "mm":
      return formatLength(value, system);
    case "g":
      return formatWeight(value, system);
    case "usd":
      return formatUsd(value);
    case "lumens":
      return `${Math.round(value).toLocaleString("en-US")} lumens`;
    case "ratio":
      return `${value.toFixed(2)}:1`;
    case "hours": {
      const rounded = Math.round(value * 10) / 10;
      return `${String(rounded)} ${rounded === 1 ? "hr" : "hrs"}`;
    }
    case "year":
      return String(Math.round(value));
    case "db":
      return `${(Math.round(value * 10) / 10).toString()} dB`;
    case "count":
    case null:
      return value.toLocaleString("en-US");
  }
}

function formatPrimitiveValue(
  value: ParameterPrimitiveValue,
  paramDef: ParameterDefinition,
  system: UnitSystem,
): string {
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (typeof value === "number") {
    return formatNumericWithUnit(value, paramDef, system);
  }
  if (typeof value === "string") {
    return paramDef.type === "enum" ? formatEnumToken(value) : value;
  }
  return value.map((entry) => formatEnumToken(entry)).join(", ");
}

/**
 * Formats a `ParameterValueRecord` according to its `ParameterDefinition` and selected `UnitSystem`.
 */
export function formatParameterValue(
  paramDef: ParameterDefinition,
  record: ParameterValueRecord,
  system: UnitSystem,
): string {
  if (record.status === "missing") {
    return formatMissingReason(record.reason);
  }

  const baseFormatted = formatPrimitiveValue(record.value, paramDef, system);
  if (paramDef.supportsMeasurementMethod === true && record.method !== undefined) {
    const methodLabel = formatEnumToken(record.method);
    if (baseFormatted.toLowerCase() !== methodLabel.toLowerCase()) {
      return `${baseFormatted} (${methodLabel})`;
    }
  }
  return baseFormatted;
}
