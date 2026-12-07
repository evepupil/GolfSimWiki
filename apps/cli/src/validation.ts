import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { findWorkspaceRoot } from "@golfsim/build";
import {
  CATEGORY_IDS,
  categoryDefinitionSchema,
  parseLengthToMm,
  parseWeightToGrams,
  validateProductAgainstCategory,
} from "@golfsim/catalog";
import type {
  AvailabilityStatus,
  BrandRecord,
  CanonicalUnit,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  LengthInputUnit,
  MetricMethod,
  MissingReason,
  ParameterDefinition,
  ParameterPrimitiveValue,
  ParameterValueRecord,
  ProductImageMeta,
  RetailerListing,
  SoftwareBillingMode,
  SoftwareCompatibilityRule,
  SourceCitation,
  SourceKind,
  WeightInputUnit,
} from "@golfsim/catalog";
import {
  SHA256_LOWER_HEX_REGEX,
  inspectImageFile,
  type ProductFactsPatch,
  type ProductImageUpload,
} from "@golfsim/storage";

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ISO_DATE_PREFIX_REGEX = /^\d{4}-\d{2}-\d{2}/;

const VALID_AVAILABILITIES: readonly AvailabilityStatus[] = ["current", "discontinued", "upcoming"];
const VALID_SOURCE_KINDS: readonly SourceKind[] = ["official", "manual", "retailer", "review"];
const VALID_METRIC_METHODS: readonly MetricMethod[] = ["measured", "calculated", "unsupported"];
const VALID_MISSING_REASONS: readonly MissingReason[] = ["not_disclosed", "conflicting", "not_applicable"];
const VALID_BILLING_MODES: readonly SoftwareBillingMode[] = ["free", "annual", "one_time", "hybrid"];
const VALID_SUPPORT_LEVELS = ["native", "official_bridge", "unsupported"] as const;

const IGNORED_SCAN_DIRS = new Set(["evidence", "node_modules", ".git", "backups"]);

export interface ValidationOptions {
  readonly contentDir?: string;
}

export interface ValidatedProductEntry {
  readonly product: CatalogProduct;
  readonly imageBlobs: readonly ProductImageUpload[];
  readonly impliedBrand?: BrandRecord;
}

export interface ValidatedSubmissionPayload {
  readonly brands: readonly BrandRecord[];
  readonly products: readonly ValidatedProductEntry[];
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
}

export interface FileCheckOutcome {
  readonly filePath: string;
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly payload?: ValidatedSubmissionPayload;
  readonly summary: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("https://")) {
    return false;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function normalizeLengthUnitToken(unit: string): LengthInputUnit | "ft_in" | null {
  switch (unit.trim().toLowerCase()) {
    case "mm":
    case "millimeter":
    case "millimeters":
      return "mm";
    case "cm":
    case "centimeter":
    case "centimeters":
      return "cm";
    case "m":
    case "meter":
    case "meters":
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
    case "ft_in":
      return "ft_in";
    default:
      return null;
  }
}

function normalizeWeightUnitToken(unit: string): WeightInputUnit | null {
  switch (unit.trim().toLowerCase()) {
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

function inferCanonicalUnit(paramKey: string, paramDef: ParameterDefinition | undefined): CanonicalUnit {
  if (paramDef !== undefined) {
    return paramDef.unit;
  }
  if (paramKey.endsWith("_mm")) {
    return "mm";
  }
  if (paramKey.endsWith("_g")) {
    return "g";
  }
  if (paramKey.endsWith("_lumens")) {
    return "lumens";
  }
  return null;
}

/**
 * 复用 @golfsim/catalog 的 parseLengthToMm 与 parseWeightToGrams 转换带单位对象（支持 "2 3/8 in" 等带分数英制）。
 */
function normalizeUnitObjectValue(
  rawObj: Record<string, unknown>,
  canonicalUnit: CanonicalUnit,
  fieldPath: string,
  errors: string[],
): { readonly value: ParameterPrimitiveValue; readonly rawText?: string } | undefined {
  const rawUnit = typeof rawObj["unit"] === "string" ? rawObj["unit"].trim() : undefined;
  const rawStr = typeof rawObj["raw"] === "string" ? rawObj["raw"].trim() : undefined;
  const valField = rawObj["value"];

  const lengthUnit = rawUnit !== undefined ? normalizeLengthUnitToken(rawUnit) : canonicalUnit === "mm" ? "mm" : null;
  if (lengthUnit !== null) {
    try {
      if (typeof valField === "number") {
        if (lengthUnit === "ft_in") {
          errors.push(`${fieldPath}: unit "ft_in" requires a string raw field such as "9 ft 6 in"`);
          return undefined;
        }
        const mm = parseLengthToMm(valField, lengthUnit);
        return { value: mm, ...(rawStr !== undefined ? { rawText: rawStr } : {}) };
      }
      const sourceText = rawStr ?? (typeof valField === "string" ? valField.trim() : undefined);
      if (sourceText !== undefined) {
        const needsUnitSuffix = rawUnit !== undefined && lengthUnit !== "ft_in" && !/[a-zA-Z'"]\s*$/.test(sourceText);
        const parseTarget = needsUnitSuffix ? `${sourceText} ${lengthUnit}` : sourceText;
        const mm = parseLengthToMm(parseTarget);
        return { value: mm, rawText: sourceText };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${fieldPath}: ${msg}`);
      return undefined;
    }
  }

  const weightUnit = rawUnit !== undefined ? normalizeWeightUnitToken(rawUnit) : canonicalUnit === "g" ? "g" : null;
  if (weightUnit !== null) {
    try {
      if (typeof valField === "number") {
        const grams = parseWeightToGrams(valField, weightUnit);
        return { value: grams, ...(rawStr !== undefined ? { rawText: rawStr } : {}) };
      }
      const sourceText = rawStr ?? (typeof valField === "string" ? valField.trim() : undefined);
      if (sourceText !== undefined) {
        const needsUnitSuffix = rawUnit !== undefined && !/[a-zA-Z]\s*$/.test(sourceText);
        const parseTarget = needsUnitSuffix ? `${sourceText} ${weightUnit}` : sourceText;
        const grams = parseWeightToGrams(parseTarget);
        return { value: grams, rawText: sourceText };
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      errors.push(`${fieldPath}: ${msg}`);
      return undefined;
    }
  }

  errors.push(`${fieldPath}: unsupported parameter value object`);
  return undefined;
}

/**
 * 按需加载 content/categories/<category>.json 品类规格定义表。
 */
export async function loadCategoryDefinitionsMap(
  contentDir: string | undefined,
): Promise<ReadonlyMap<CategoryId, CategoryDefinition>> {
  const map = new Map<CategoryId, CategoryDefinition>();
  if (contentDir === undefined) {
    return map;
  }
  const categoriesDir = join(contentDir, "categories");
  if (!existsSync(categoriesDir)) {
    return map;
  }

  for (const catId of CATEGORY_IDS) {
    const catFile = join(categoriesDir, `${catId}.json`);
    if (!existsSync(catFile)) {
      continue;
    }
    const rawText = await readFile(catFile, "utf8");
    const parsedJson = JSON.parse(rawText.replace(/^\uFEFF/, "")) as unknown;
    const categoryDef = categoryDefinitionSchema.parse(parsedJson);
    map.set(catId, categoryDef);
  }
  return map;
}

function validateSourceCitationObject(raw: unknown, fieldPath: string, errors: string[]): SourceCitation | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${fieldPath}: must be an object with url, kind, and checkedAt`);
    return undefined;
  }
  const url = raw["url"];
  const kind = raw["kind"];
  const checkedAt = raw["checkedAt"];
  const excerpt = raw["excerpt"];

  if (!isHttpsUrl(url)) {
    errors.push(`${fieldPath}.url: must be a valid https:// URL`);
  }
  if (typeof kind !== "string" || !(VALID_SOURCE_KINDS as readonly string[]).includes(kind)) {
    errors.push(`${fieldPath}.kind: must be one of ${VALID_SOURCE_KINDS.join(", ")}`);
  }
  if (typeof checkedAt !== "string" || !ISO_DATE_PREFIX_REGEX.test(checkedAt.trim())) {
    errors.push(`${fieldPath}.checkedAt: must be an ISO date (YYYY-MM-DD)`);
  }
  if (excerpt !== undefined && typeof excerpt !== "string") {
    errors.push(`${fieldPath}.excerpt: must be a string when provided`);
  }

  if (
    !isHttpsUrl(url) ||
    typeof kind !== "string" ||
    !(VALID_SOURCE_KINDS as readonly string[]).includes(kind) ||
    typeof checkedAt !== "string" ||
    !ISO_DATE_PREFIX_REGEX.test(checkedAt.trim())
  ) {
    return undefined;
  }

  return {
    url,
    kind: kind as SourceKind,
    checkedAt: checkedAt.trim(),
    ...(typeof excerpt === "string" && excerpt.length > 0 ? { excerpt } : {}),
  };
}

export function validateParameterValueObject(
  paramKey: string,
  raw: unknown,
  fieldPath: string,
  errors: string[],
  paramDef?: ParameterDefinition,
): ParameterValueRecord | undefined {
  if (paramKey.trim().length === 0) {
    errors.push(`${fieldPath}: parameter key must not be empty`);
    return undefined;
  }
  if (!isPlainObject(raw)) {
    errors.push(`${fieldPath}: must be a parameter value object`);
    return undefined;
  }

  const canonicalUnit = inferCanonicalUnit(paramKey, paramDef);
  const status = raw["status"];

  if (status === "present") {
    const rawValue = raw["value"];
    let primitiveValue: ParameterPrimitiveValue | undefined;
    let derivedRawText = typeof raw["rawText"] === "string" ? raw["rawText"] : undefined;

    if (typeof rawValue === "number") {
      if (!Number.isFinite(rawValue)) {
        errors.push(`${fieldPath}.value: number must be finite`);
      } else {
        primitiveValue = canonicalUnit === "mm" || canonicalUnit === "g" ? Math.round(rawValue) : rawValue;
      }
    } else if (typeof rawValue === "boolean") {
      primitiveValue = rawValue;
    } else if (typeof rawValue === "string") {
      if (canonicalUnit === "mm") {
        try {
          primitiveValue = parseLengthToMm(rawValue);
          derivedRawText ??= rawValue;
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          errors.push(`${fieldPath}.value: ${msg}`);
        }
      } else if (canonicalUnit === "g") {
        try {
          primitiveValue = parseWeightToGrams(rawValue);
          derivedRawText ??= rawValue;
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          errors.push(`${fieldPath}.value: ${msg}`);
        }
      } else {
        primitiveValue = rawValue;
      }
    } else if (Array.isArray(rawValue) && rawValue.every((item): item is string => typeof item === "string")) {
      primitiveValue = rawValue;
    } else if (isPlainObject(rawValue)) {
      const normalized = normalizeUnitObjectValue(rawValue, canonicalUnit, `${fieldPath}.value`, errors);
      if (normalized !== undefined) {
        primitiveValue = normalized.value;
        if (derivedRawText === undefined && normalized.rawText !== undefined) {
          derivedRawText = normalized.rawText;
        }
      }
    } else {
      errors.push(`${fieldPath}.value: must be a finite number, boolean, string, string[], or unit value`);
    }

    if (
      typeof primitiveValue === "number" &&
      (canonicalUnit === "mm" || canonicalUnit === "g" || canonicalUnit === "lumens") &&
      primitiveValue < 0
    ) {
      errors.push(`${fieldPath}.value: physical measure "${paramKey}" cannot be negative`);
    }

    const method = raw["method"];
    if (
      method !== undefined &&
      (typeof method !== "string" || !(VALID_METRIC_METHODS as readonly string[]).includes(method))
    ) {
      errors.push(`${fieldPath}.method: must be one of ${VALID_METRIC_METHODS.join(", ")}`);
    }

    const source = validateSourceCitationObject(raw["source"], `${fieldPath}.source`, errors);
    if (primitiveValue === undefined || source === undefined) {
      return undefined;
    }

    return {
      status: "present",
      value: primitiveValue,
      ...(derivedRawText !== undefined ? { rawText: derivedRawText } : {}),
      ...(typeof method === "string" && (VALID_METRIC_METHODS as readonly string[]).includes(method)
        ? { method: method as MetricMethod }
        : {}),
      source,
    };
  }

  if (status === "missing") {
    const reason = raw["reason"];
    if (typeof reason !== "string" || !(VALID_MISSING_REASONS as readonly string[]).includes(reason)) {
      errors.push(`${fieldPath}.reason: must be one of ${VALID_MISSING_REASONS.join(", ")}`);
      return undefined;
    }
    const note = raw["note"];
    if (note !== undefined && typeof note !== "string") {
      errors.push(`${fieldPath}.note: must be a string when provided`);
    }

    let validatedSources: SourceCitation[] | undefined;
    if (raw["sources"] !== undefined) {
      if (!Array.isArray(raw["sources"])) {
        errors.push(`${fieldPath}.sources: must be an array of SourceCitation objects`);
      } else {
        validatedSources = [];
        raw["sources"].forEach((srcItem, idx) => {
          const parsed = validateSourceCitationObject(srcItem, `${fieldPath}.sources[${String(idx)}]`, errors);
          if (parsed !== undefined) {
            validatedSources?.push(parsed);
          }
        });
      }
    }

    return {
      status: "missing",
      reason: reason as MissingReason,
      ...(typeof note === "string" && note.length > 0 ? { note } : {}),
      ...(validatedSources !== undefined && validatedSources.length > 0 ? { sources: validatedSources } : {}),
    };
  }

  errors.push(`${fieldPath}.status: must be "present" or "missing"`);
  return undefined;
}

function validateBrandObject(raw: unknown, fieldPath: string, errors: string[]): BrandRecord | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${fieldPath}: must be a brand object`);
    return undefined;
  }
  const slug = raw["slug"];
  const name = raw["name"];
  const country = raw["country"];
  const websiteUrl = raw["websiteUrl"];

  if (typeof slug !== "string" || !SLUG_REGEX.test(slug)) {
    errors.push(`${fieldPath}.slug: must be lowercase kebab-case`);
  }
  if (typeof name !== "string" || name.trim().length === 0) {
    errors.push(`${fieldPath}.name: must be a non-empty string`);
  }
  if (!isHttpsUrl(websiteUrl)) {
    errors.push(`${fieldPath}.websiteUrl: must be a valid https:// URL`);
  }
  if (country !== undefined && country !== null && typeof country !== "string") {
    errors.push(`${fieldPath}.country: must be a string when provided`);
  }

  if (typeof slug !== "string" || !SLUG_REGEX.test(slug) || typeof name !== "string" || !isHttpsUrl(websiteUrl)) {
    return undefined;
  }

  return {
    slug,
    name: name.trim(),
    ...(typeof country === "string" && country.trim().length > 0 ? { country: country.trim() } : {}),
    websiteUrl,
  };
}

function validateCompatibilityObject(
  raw: unknown,
  fieldPath: string,
  errors: string[],
): SoftwareCompatibilityRule | undefined {
  if (!isPlainObject(raw)) {
    errors.push(`${fieldPath}: must be a software compatibility object`);
    return undefined;
  }
  const launchMonitorSlug = raw["launchMonitorSlug"];
  const softwareSlug = raw["softwareSlug"];
  const supportLevel = raw["supportLevel"];
  const requiredVendorTierName = raw["requiredVendorTierName"] ?? null;
  const requiredVendorAnnualUsd = raw["requiredVendorAnnualUsd"];
  const oneTimeUnlockUsd = raw["oneTimeUnlockUsd"];
  const note = raw["note"];
  const source = validateSourceCitationObject(raw["source"], `${fieldPath}.source`, errors);

  if (typeof launchMonitorSlug !== "string" || !SLUG_REGEX.test(launchMonitorSlug)) {
    errors.push(`${fieldPath}.launchMonitorSlug: must be a valid slug`);
  }
  if (typeof softwareSlug !== "string" || !SLUG_REGEX.test(softwareSlug)) {
    errors.push(`${fieldPath}.softwareSlug: must be a valid slug`);
  }
  if (typeof supportLevel !== "string" || !(VALID_SUPPORT_LEVELS as readonly string[]).includes(supportLevel)) {
    errors.push(`${fieldPath}.supportLevel: must be native, official_bridge, or unsupported`);
  }
  if (requiredVendorTierName !== null && typeof requiredVendorTierName !== "string") {
    errors.push(`${fieldPath}.requiredVendorTierName: must be string or null`);
  }
  if (
    typeof requiredVendorAnnualUsd !== "number" ||
    !Number.isFinite(requiredVendorAnnualUsd) ||
    requiredVendorAnnualUsd < 0
  ) {
    errors.push(`${fieldPath}.requiredVendorAnnualUsd: must be a non-negative number`);
  }
  if (typeof oneTimeUnlockUsd !== "number" || !Number.isFinite(oneTimeUnlockUsd) || oneTimeUnlockUsd < 0) {
    errors.push(`${fieldPath}.oneTimeUnlockUsd: must be a non-negative number`);
  }

  if (
    typeof launchMonitorSlug !== "string" ||
    typeof softwareSlug !== "string" ||
    typeof supportLevel !== "string" ||
    !(VALID_SUPPORT_LEVELS as readonly string[]).includes(supportLevel) ||
    typeof requiredVendorAnnualUsd !== "number" ||
    typeof oneTimeUnlockUsd !== "number" ||
    source === undefined
  ) {
    return undefined;
  }

  return {
    launchMonitorSlug,
    softwareSlug,
    supportLevel: supportLevel as SoftwareCompatibilityRule["supportLevel"],
    requiredVendorTierName: typeof requiredVendorTierName === "string" ? requiredVendorTierName : null,
    requiredVendorAnnualUsd,
    oneTimeUnlockUsd,
    ...(typeof note === "string" && note.length > 0 ? { note } : {}),
    source,
  };
}

async function validateProductObject(
  raw: unknown,
  baseDirectory: string,
  fieldPath: string,
  categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>,
  errors: string[],
): Promise<ValidatedProductEntry | undefined> {
  if (!isPlainObject(raw)) {
    errors.push(`${fieldPath}: must be a product JSON object`);
    return undefined;
  }

  const slug = raw["slug"];
  const category = raw["category"];
  const brandSlug = raw["brandSlug"];
  const brandName = raw["brandName"];
  const modelName = raw["modelName"];
  const availability = raw["availability"];
  const releaseYear = raw["releaseYear"] ?? null;
  const predecessorSlug = raw["predecessorSlug"] ?? null;
  const msrpUsd = raw["msrpUsd"] ?? null;
  const baseVendorAnnualUsd = raw["baseVendorAnnualUsd"] ?? 0;
  const softwareBillingMode = raw["softwareBillingMode"];
  const softwareAnnualUsd = raw["softwareAnnualUsd"];
  const softwareLifetimeUsd = raw["softwareLifetimeUsd"];
  const summaryFact = raw["summaryFact"];
  const lastVerifiedAt = raw["lastVerifiedAt"];

  if (typeof slug !== "string" || !SLUG_REGEX.test(slug)) {
    errors.push(`${fieldPath}.slug: must be a non-empty lowercase kebab-case slug`);
  }
  const validCategory =
    typeof category === "string" && (CATEGORY_IDS as readonly string[]).includes(category)
      ? (category as CategoryId)
      : undefined;
  if (validCategory === undefined) {
    errors.push(`${fieldPath}.category: must be one of ${CATEGORY_IDS.join(", ")}`);
  }
  if (typeof brandSlug !== "string" || !SLUG_REGEX.test(brandSlug)) {
    errors.push(`${fieldPath}.brandSlug: must be a non-empty lowercase kebab-case slug`);
  }
  if (typeof brandName !== "string" || brandName.trim().length === 0) {
    errors.push(`${fieldPath}.brandName: must be a non-empty string`);
  }
  if (typeof modelName !== "string" || modelName.trim().length === 0) {
    errors.push(`${fieldPath}.modelName: must be a non-empty string`);
  }
  if (typeof availability !== "string" || !(VALID_AVAILABILITIES as readonly string[]).includes(availability)) {
    errors.push(`${fieldPath}.availability: must be one of ${VALID_AVAILABILITIES.join(", ")}`);
  }
  if (
    releaseYear !== null &&
    (typeof releaseYear !== "number" || !Number.isInteger(releaseYear) || releaseYear < 1990 || releaseYear > 2100)
  ) {
    errors.push(`${fieldPath}.releaseYear: must be an integer year or null`);
  }
  if (predecessorSlug !== null && (typeof predecessorSlug !== "string" || !SLUG_REGEX.test(predecessorSlug))) {
    errors.push(`${fieldPath}.predecessorSlug: must be a valid slug or null`);
  }
  if (typeof slug === "string" && typeof predecessorSlug === "string" && predecessorSlug === slug) {
    errors.push(`${fieldPath}.predecessorSlug: product "${slug}" cannot reference itself as predecessorSlug`);
  }
  if (msrpUsd !== null && (typeof msrpUsd !== "number" || !Number.isFinite(msrpUsd) || msrpUsd < 0)) {
    errors.push(`${fieldPath}.msrpUsd: must be a non-negative finite number or null`);
  }

  let validatedMsrpSource: SourceCitation | null = null;
  if (raw["msrpSource"] !== null && raw["msrpSource"] !== undefined) {
    validatedMsrpSource = validateSourceCitationObject(raw["msrpSource"], `${fieldPath}.msrpSource`, errors) ?? null;
  } else if (msrpUsd !== null) {
    errors.push(`${fieldPath}.msrpSource: required with an https:// URL whenever msrpUsd is non-null`);
  }

  if (typeof baseVendorAnnualUsd !== "number" || !Number.isFinite(baseVendorAnnualUsd) || baseVendorAnnualUsd < 0) {
    errors.push(`${fieldPath}.baseVendorAnnualUsd: must be a non-negative number`);
  }
  if (
    softwareBillingMode !== undefined &&
    (typeof softwareBillingMode !== "string" ||
      !(VALID_BILLING_MODES as readonly string[]).includes(softwareBillingMode))
  ) {
    errors.push(`${fieldPath}.softwareBillingMode: must be one of ${VALID_BILLING_MODES.join(", ")}`);
  }
  if (
    softwareAnnualUsd !== undefined &&
    (typeof softwareAnnualUsd !== "number" || !Number.isFinite(softwareAnnualUsd) || softwareAnnualUsd < 0)
  ) {
    errors.push(`${fieldPath}.softwareAnnualUsd: must be a non-negative number`);
  }
  if (
    softwareLifetimeUsd !== undefined &&
    softwareLifetimeUsd !== null &&
    (typeof softwareLifetimeUsd !== "number" || !Number.isFinite(softwareLifetimeUsd) || softwareLifetimeUsd < 0)
  ) {
    errors.push(`${fieldPath}.softwareLifetimeUsd: must be a non-negative number or null`);
  }
  if (typeof lastVerifiedAt !== "string" || !ISO_DATE_PREFIX_REGEX.test(lastVerifiedAt.trim())) {
    errors.push(`${fieldPath}.lastVerifiedAt: must be an ISO date string (YYYY-MM-DD)`);
  }

  const categoryDef = validCategory !== undefined ? categoryMap.get(validCategory) : undefined;
  const paramDefsByKey = new Map<string, ParameterDefinition>(
    (categoryDef?.parameters ?? []).map((param) => [param.key, param]),
  );

  const parameters: Record<string, ParameterValueRecord> = {};
  const rawParams = raw["parameters"];
  if (!isPlainObject(rawParams)) {
    errors.push(`${fieldPath}.parameters: must be an object mapping parameter keys to ParameterValueRecord`);
  } else {
    for (const [paramKey, paramVal] of Object.entries(rawParams)) {
      const parsedParam = validateParameterValueObject(
        paramKey,
        paramVal,
        `${fieldPath}.parameters.${paramKey}`,
        errors,
        paramDefsByKey.get(paramKey),
      );
      if (parsedParam !== undefined) {
        parameters[paramKey] = parsedParam;
      }
    }
  }

  const retailerListings: RetailerListing[] = [];
  const rawListings = raw["retailerListings"] ?? [];
  if (!Array.isArray(rawListings)) {
    errors.push(`${fieldPath}.retailerListings: must be an array`);
  } else {
    rawListings.forEach((item, idx) => {
      const itemPath = `${fieldPath}.retailerListings[${String(idx)}]`;
      if (!isPlainObject(item)) {
        errors.push(`${itemPath}: must be an object`);
        return;
      }
      const retailerId = item["retailerId"];
      const url = item["url"];
      const label = item["label"];
      const checkedAt = item["checkedAt"];
      if (typeof retailerId !== "string" || retailerId.trim().length === 0) {
        errors.push(`${itemPath}.retailerId: must be non-empty`);
      }
      if (!isHttpsUrl(url)) {
        errors.push(`${itemPath}.url: must be a valid https:// URL`);
      }
      if (typeof checkedAt !== "string" || !ISO_DATE_PREFIX_REGEX.test(checkedAt.trim())) {
        errors.push(`${itemPath}.checkedAt: must be an ISO date (YYYY-MM-DD)`);
      }
      if (
        typeof retailerId === "string" &&
        retailerId.trim().length > 0 &&
        isHttpsUrl(url) &&
        typeof checkedAt === "string" &&
        ISO_DATE_PREFIX_REGEX.test(checkedAt.trim())
      ) {
        retailerListings.push({
          retailerId: retailerId.trim(),
          url,
          ...(typeof label === "string" && label.trim().length > 0 ? { label: label.trim() } : {}),
          checkedAt: checkedAt.trim(),
        });
      }
    });
  }

  const images: ProductImageMeta[] = [];
  const imageBlobs: ProductImageUpload[] = [];
  const rawImages = raw["images"] ?? [];
  if (!Array.isArray(rawImages)) {
    errors.push(`${fieldPath}.images: must be an array`);
  } else {
    for (let idx = 0; idx < rawImages.length; idx += 1) {
      const item: unknown = rawImages[idx];
      const itemPath = `${fieldPath}.images[${String(idx)}]`;
      if (!isPlainObject(item)) {
        errors.push(`${itemPath}: must be an object`);
        continue;
      }
      const alt = typeof item["alt"] === "string" ? item["alt"] : "";
      const sourceUrl = item["sourceUrl"];
      if (!isHttpsUrl(sourceUrl)) {
        errors.push(`${itemPath}.sourceUrl: must be a valid https:// URL`);
        continue;
      }

      if (typeof item["path"] === "string") {
        try {
          const inspected = await inspectImageFile(item["path"], baseDirectory);
          const publicPath = `/catalog-images/${inspected.sha256}.webp`;
          imageBlobs.push({
            sha256: inspected.sha256,
            bytes: inspected.bytes,
            mimeType: inspected.mimeType,
            width: inspected.width,
            height: inspected.height,
            alt,
            sourceUrl,
            publicPath,
          });
          images.push({
            sha256: inspected.sha256,
            publicPath,
            width: inspected.width,
            height: inspected.height,
            alt,
            sourceUrl,
          });
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          errors.push(`${itemPath}.path: ${msg}`);
        }
      } else {
        const sha256 = item["sha256"];
        const publicPath = item["publicPath"];
        const width = item["width"];
        const height = item["height"];
        if (typeof sha256 !== "string" || !SHA256_LOWER_HEX_REGEX.test(sha256)) {
          errors.push(`${itemPath}.sha256: must match /^[0-9a-f]{64}$/ (64-char lowercase hex SHA-256)`);
          continue;
        }
        if (typeof publicPath !== "string" || publicPath.trim().length === 0) {
          errors.push(`${itemPath}.publicPath: must be a non-empty string`);
          continue;
        }
        if (typeof width !== "number" || width <= 0 || typeof height !== "number" || height <= 0) {
          errors.push(`${itemPath}: width and height must be positive numbers`);
          continue;
        }
        images.push({
          sha256,
          publicPath,
          width,
          height,
          alt,
          sourceUrl,
        });
      }
    }
  }

  let impliedBrand: BrandRecord | undefined;
  if (isPlainObject(raw["brand"])) {
    impliedBrand = validateBrandObject(raw["brand"], `${fieldPath}.brand`, errors);
  } else if (
    typeof brandSlug === "string" &&
    SLUG_REGEX.test(brandSlug) &&
    typeof brandName === "string" &&
    brandName.trim().length > 0 &&
    typeof raw["brandWebsiteUrl"] === "string"
  ) {
    if (!isHttpsUrl(raw["brandWebsiteUrl"])) {
      errors.push(`${fieldPath}.brandWebsiteUrl: must be a valid https:// URL`);
    } else {
      const brandCountry = typeof raw["brandCountry"] === "string" ? raw["brandCountry"].trim() : undefined;
      impliedBrand = {
        slug: brandSlug,
        name: brandName.trim(),
        ...(brandCountry !== undefined && brandCountry.length > 0 ? { country: brandCountry } : {}),
        websiteUrl: raw["brandWebsiteUrl"],
      };
    }
  }

  if (errors.length > 0 || validCategory === undefined) {
    return undefined;
  }

  const product: CatalogProduct = {
    slug: slug as string,
    category: validCategory,
    brandSlug: brandSlug as string,
    brandName: (brandName as string).trim(),
    modelName: (modelName as string).trim(),
    availability: availability as AvailabilityStatus,
    releaseYear: releaseYear as number | null,
    predecessorSlug: predecessorSlug as string | null,
    msrpUsd: msrpUsd as number | null,
    msrpSource: validatedMsrpSource,
    baseVendorAnnualUsd: baseVendorAnnualUsd as number,
    ...(typeof softwareBillingMode === "string"
      ? { softwareBillingMode: softwareBillingMode as SoftwareBillingMode }
      : {}),
    ...(typeof softwareAnnualUsd === "number" ? { softwareAnnualUsd } : {}),
    ...(softwareLifetimeUsd !== undefined ? { softwareLifetimeUsd: softwareLifetimeUsd as number | null } : {}),
    ...(typeof summaryFact === "string" && summaryFact.trim().length > 0 ? { summaryFact: summaryFact.trim() } : {}),
    lastVerifiedAt: (lastVerifiedAt as string).trim(),
    images,
    parameters,
    retailerListings,
  };

  // 当存在对应 content/categories/<category>.json 时，严格校验参数键白名单、枚举可选值与物理边界约束
  if (categoryDef !== undefined) {
    const categoryCheck = validateProductAgainstCategory(product, categoryDef);
    if (!categoryCheck.ok) {
      errors.push(...categoryCheck.issues);
      return undefined;
    }
  }

  return {
    product,
    imageBlobs,
    ...(impliedBrand !== undefined ? { impliedBrand } : {}),
  };
}

type ArrayElementKind = "brand" | "product" | "compatibility" | "unknown";

function classifySubmissionElement(item: unknown): ArrayElementKind {
  if (!isPlainObject(item)) {
    return "unknown";
  }
  if ("launchMonitorSlug" in item || "softwareSlug" in item) {
    return "compatibility";
  }
  if ("category" in item || "modelName" in item || "parameters" in item) {
    return "product";
  }
  if ("websiteUrl" in item && "slug" in item && "name" in item) {
    return "brand";
  }
  return "unknown";
}

/**
 * 收集 --file 与 --dir 指定的全部待检查/入库 JSON 文件（相对路径基于调用时的 cwd 解析）。
 */
export async function collectInputJsonFiles(
  files: readonly string[],
  dirs: readonly string[],
  cwd: string,
): Promise<string[]> {
  const discovered = new Set<string>();

  for (const file of files) {
    const resolvedFile = resolve(cwd, file);
    if (!existsSync(resolvedFile)) {
      throw new Error(`Input file does not exist: ${resolvedFile}`);
    }
    discovered.add(resolvedFile);
  }

  const walkDir = async (dirPath: string): Promise<void> => {
    if (!existsSync(dirPath)) {
      throw new Error(`Input directory does not exist: ${dirPath}`);
    }
    const dirStat = await stat(dirPath);
    if (!dirStat.isDirectory()) {
      throw new Error(`--dir path is not a directory: ${dirPath}`);
    }
    const entries = await readdir(dirPath, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_SCAN_DIRS.has(entry.name)) {
          await walkDir(fullPath);
        }
      } else if (entry.isFile() && entry.name.endsWith(".json")) {
        discovered.add(fullPath);
      }
    }
  };

  for (const dir of dirs) {
    await walkDir(resolve(cwd, dir));
  }

  return [...discovered].sort((a, b) => a.localeCompare(b));
}

/**
 * 干跑校验单个采集提交 JSON（支持单品/品牌/兼容规则对象、同构 JSON 数组根节点、或批量 bundle JSON）。
 */
export async function validateSubmissionFile(filePath: string, options?: ValidationOptions): Promise<FileCheckOutcome> {
  const resolvedPath = resolve(filePath);
  const errors: string[] = [];

  let parsedJson: unknown;
  try {
    const rawText = await readFile(resolvedPath, "utf8");
    parsedJson = JSON.parse(rawText.replace(/^\uFEFF/, "")) as unknown;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      filePath: resolvedPath,
      ok: false,
      errors: [`Invalid JSON syntax: ${msg}`],
      summary: "JSON parse failed",
    };
  }

  const baseDir = dirname(resolvedPath);
  const resolvedContentDir = options?.contentDir ?? join(findWorkspaceRoot(baseDir), "content");
  let categoryMap: ReadonlyMap<CategoryId, CategoryDefinition>;
  try {
    categoryMap = await loadCategoryDefinitionsMap(resolvedContentDir);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      filePath: resolvedPath,
      ok: false,
      errors: [`Invalid category definition in ${resolvedContentDir}: ${msg}`],
      summary: "Category schema error",
    };
  }

  const brands: BrandRecord[] = [];
  const products: ValidatedProductEntry[] = [];
  const softwareCompatibility: SoftwareCompatibilityRule[] = [];

  if (Array.isArray(parsedJson)) {
    const kinds = new Set<ArrayElementKind>();
    parsedJson.forEach((item, idx) => {
      const kind = classifySubmissionElement(item);
      if (kind === "unknown") {
        errors.push(
          `root[${String(idx)}]: unrecognized array item (expected brand, product, or softwareCompatibility)`,
        );
      } else {
        kinds.add(kind);
      }
    });

    if (kinds.size > 1) {
      errors.push(`Root JSON array must be homogeneous (found mixed item types: ${[...kinds].join(", ")})`);
    } else if (errors.length === 0 && kinds.size === 1) {
      const arrayKind = [...kinds][0];
      if (arrayKind === "brand") {
        parsedJson.forEach((item, idx) => {
          const parsedBrand = validateBrandObject(item, `brands[${String(idx)}]`, errors);
          if (parsedBrand !== undefined) {
            brands.push(parsedBrand);
          }
        });
      } else if (arrayKind === "compatibility") {
        parsedJson.forEach((item, idx) => {
          const parsedCompat = validateCompatibilityObject(item, `softwareCompatibility[${String(idx)}]`, errors);
          if (parsedCompat !== undefined) {
            softwareCompatibility.push(parsedCompat);
          }
        });
      } else if (arrayKind === "product") {
        for (let idx = 0; idx < parsedJson.length; idx += 1) {
          const item: unknown = parsedJson[idx];
          const itemErrors: string[] = [];
          const parsedProduct = await validateProductObject(
            item,
            baseDir,
            `products[${String(idx)}]`,
            categoryMap,
            itemErrors,
          );
          errors.push(...itemErrors);
          if (parsedProduct !== undefined) {
            products.push(parsedProduct);
          }
        }
      }
    }
  } else if (isPlainObject(parsedJson)) {
    const isBatchBundle =
      Array.isArray(parsedJson["products"]) ||
      Array.isArray(parsedJson["brands"]) ||
      Array.isArray(parsedJson["softwareCompatibility"]);

    if (isBatchBundle) {
      if (Array.isArray(parsedJson["brands"])) {
        parsedJson["brands"].forEach((b, idx) => {
          const parsedBrand = validateBrandObject(b, `brands[${String(idx)}]`, errors);
          if (parsedBrand !== undefined) {
            brands.push(parsedBrand);
          }
        });
      }
      if (Array.isArray(parsedJson["products"])) {
        for (let idx = 0; idx < parsedJson["products"].length; idx += 1) {
          const item: unknown = parsedJson["products"][idx];
          const itemErrors: string[] = [];
          const parsedProduct = await validateProductObject(
            item,
            baseDir,
            `products[${String(idx)}]`,
            categoryMap,
            itemErrors,
          );
          errors.push(...itemErrors);
          if (parsedProduct !== undefined) {
            products.push(parsedProduct);
          }
        }
      }
      if (Array.isArray(parsedJson["softwareCompatibility"])) {
        parsedJson["softwareCompatibility"].forEach((c, idx) => {
          const parsedCompat = validateCompatibilityObject(c, `softwareCompatibility[${String(idx)}]`, errors);
          if (parsedCompat !== undefined) {
            softwareCompatibility.push(parsedCompat);
          }
        });
      }
    } else if ("launchMonitorSlug" in parsedJson && "softwareSlug" in parsedJson) {
      const parsedCompat = validateCompatibilityObject(parsedJson, "softwareCompatibility", errors);
      if (parsedCompat !== undefined) {
        softwareCompatibility.push(parsedCompat);
      }
    } else if (
      "websiteUrl" in parsedJson &&
      "slug" in parsedJson &&
      "name" in parsedJson &&
      !("category" in parsedJson)
    ) {
      const parsedBrand = validateBrandObject(parsedJson, "brand", errors);
      if (parsedBrand !== undefined) {
        brands.push(parsedBrand);
      }
    } else {
      const parsedProduct = await validateProductObject(parsedJson, baseDir, "product", categoryMap, errors);
      if (parsedProduct !== undefined) {
        products.push(parsedProduct);
      }
    }
  } else {
    return {
      filePath: resolvedPath,
      ok: false,
      errors: ["Root JSON value must be an object or homogeneous array"],
      summary: "Invalid root shape",
    };
  }

  if (errors.length > 0) {
    return {
      filePath: resolvedPath,
      ok: false,
      errors,
      summary: `${String(errors.length)} validation error(s)`,
    };
  }

  return {
    filePath: resolvedPath,
    ok: true,
    errors: [],
    payload: { brands, products, softwareCompatibility },
    summary: `brands=${String(brands.length)}, products=${String(products.length)}, compatibility=${String(softwareCompatibility.length)}`,
  };
}

export interface ParseFactsOptions extends ValidationOptions {
  readonly existingProductsBySlug?: ReadonlyMap<string, CatalogProduct>;
}

/**
 * 解析并校验 `pnpm wiki facts --file <json>` 增量补参数文件（自动套用品类参数规则与物理约束）。
 */
export async function parseAndValidateFactsFile(
  filePath: string,
  options?: ParseFactsOptions,
): Promise<readonly ProductFactsPatch[]> {
  const resolvedPath = resolve(filePath);
  const rawText = await readFile(resolvedPath, "utf8");
  const parsed = JSON.parse(rawText.replace(/^\uFEFF/, "")) as unknown;

  let rawItems: unknown[];
  if (Array.isArray(parsed)) {
    rawItems = parsed;
  } else if (isPlainObject(parsed) && Array.isArray(parsed["patches"])) {
    rawItems = parsed["patches"];
  } else if (isPlainObject(parsed) && typeof parsed["slug"] === "string") {
    rawItems = [parsed];
  } else {
    throw new Error(`Facts JSON must be a patch object, an array of patches, or { "patches": [...] }`);
  }

  const resolvedContentDir = options?.contentDir ?? join(findWorkspaceRoot(dirname(resolvedPath)), "content");
  const categoryMap = await loadCategoryDefinitionsMap(resolvedContentDir);

  const errors: string[] = [];
  const patches: ProductFactsPatch[] = [];

  rawItems.forEach((item, idx) => {
    const prefix = `patches[${String(idx)}]`;
    if (!isPlainObject(item)) {
      errors.push(`${prefix}: must be an object`);
      return;
    }
    const slug = item["slug"];
    if (typeof slug !== "string" || !SLUG_REGEX.test(slug)) {
      errors.push(`${prefix}.slug: must be a valid product slug`);
      return;
    }
    const rawParams = item["parameters"] ?? item["facts"];
    if (!isPlainObject(rawParams)) {
      errors.push(`${prefix}.parameters: must be an object mapping parameter keys to ParameterValueRecord`);
      return;
    }
    const lastVerifiedAt = item["lastVerifiedAt"];
    if (
      lastVerifiedAt !== undefined &&
      (typeof lastVerifiedAt !== "string" || !ISO_DATE_PREFIX_REGEX.test(lastVerifiedAt.trim()))
    ) {
      errors.push(`${prefix}.lastVerifiedAt: must be YYYY-MM-DD when provided`);
    }

    const existingProduct = options?.existingProductsBySlug?.get(slug);
    const categoryDef = existingProduct !== undefined ? categoryMap.get(existingProduct.category) : undefined;
    const paramDefsByKey = new Map<string, ParameterDefinition>(
      (categoryDef?.parameters ?? []).map((param) => [param.key, param]),
    );

    const parameters: Record<string, ParameterValueRecord> = {};
    for (const [key, val] of Object.entries(rawParams)) {
      const validated = validateParameterValueObject(
        key,
        val,
        `${prefix}.parameters.${key}`,
        errors,
        paramDefsByKey.get(key),
      );
      if (validated !== undefined) {
        parameters[key] = validated;
      }
    }

    if (existingProduct !== undefined && categoryDef !== undefined) {
      const mergedProduct: CatalogProduct = {
        ...existingProduct,
        parameters: {
          ...existingProduct.parameters,
          ...parameters,
        },
      };
      const catCheck = validateProductAgainstCategory(mergedProduct, categoryDef);
      if (!catCheck.ok) {
        errors.push(...catCheck.issues);
      }
    }

    patches.push({
      slug,
      parameters,
      ...(typeof lastVerifiedAt === "string" ? { lastVerifiedAt: lastVerifiedAt.trim() } : {}),
    });
  });

  if (errors.length > 0) {
    throw new Error(`Facts validation failed:\n  - ${errors.join("\n  - ")}`);
  }

  return patches;
}
