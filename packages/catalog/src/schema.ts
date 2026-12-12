import { z } from "zod";
import { isHostnameAllowedForDomains, isSafeRetailerUrlTemplate, parseStrictHttpsUrl } from "./affiliate";
import { CATEGORY_IDS, HUB_TOPIC_IDS, STANDARD_PARAM_KEYS } from "./types";
import type {
  AspectRatioId,
  AvailabilityStatus,
  BrandRecord,
  CanonicalUnit,
  CatalogBundle,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  CuratedVsPair,
  EditorialFaq,
  EditorialSection,
  GuideTopic,
  MetricMethod,
  MissingReason,
  ParameterDefinition,
  ParameterGroupDefinition,
  ParameterPrimitiveValue,
  ParameterType,
  ParameterValueRecord,
  ProductImageMeta,
  RetailerConfig,
  RetailerListing,
  SoftwareBillingMode,
  SoftwareCompatibilityRule,
  SourceCitation,
  SourceKind,
  SpaceRequirementPage,
  TopicHub,
  UnitSystem,
} from "./types";

export interface SiteBrandColors {
  readonly light: string;
  readonly dark: string;
}

export interface SiteConfig {
  readonly siteName: string;
  readonly siteUrl: string;
  readonly workerName: string;
  readonly locale: string;
  readonly defaultUnitSystem: UnitSystem;
  readonly brandColors: SiteBrandColors;
  readonly stalePriceThresholdDays: number;
  readonly turnstileSiteKey?: string;
}

export interface ValidationIssueResult {
  readonly ok: boolean;
  readonly issues: readonly string[];
}

const KEBAB_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SNAKE_KEY_RE = /^[a-z][a-z0-9_]*$/;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SHA256_HEX_RE = /^[a-f0-9]{16,64}$/i;
const DOMAIN_NAME_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

export const kebabSlugSchema = z
  .string()
  .min(1)
  .regex(KEBAB_SLUG_RE, "Must be lowercase kebab-case (e.g. 'bushnell-launch-pro')");

export const snakeKeySchema = z
  .string()
  .min(1)
  .regex(SNAKE_KEY_RE, "Must be lowercase snake_case (e.g. 'min_ceiling_height_mm')");

export const httpsUrlSchema = z.url({ protocol: /^https$/ }).refine(
  (value) => {
    try {
      parseStrictHttpsUrl(value);
      return true;
    } catch {
      return false;
    }
  },
  { message: "Must be a valid https:// URL with a public domain name and no credentials" },
);

export const isoDateOrDateTimeSchema = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

export const categoryIdSchema = z.enum(CATEGORY_IDS) satisfies z.ZodType<CategoryId>;

export const unitSystemSchema = z.enum(["imperial", "metric"]) satisfies z.ZodType<UnitSystem>;

export const canonicalUnitSchema = z.union([
  z.enum(["mm", "g", "usd", "lumens", "ratio", "hours", "year", "db", "count"]),
  z.null(),
]) satisfies z.ZodType<CanonicalUnit>;

export const missingReasonSchema = z.enum([
  "not_disclosed",
  "conflicting",
  "not_applicable",
]) satisfies z.ZodType<MissingReason>;

export const sourceKindSchema = z.enum(["official", "manual", "retailer", "review"]) satisfies z.ZodType<SourceKind>;

export const metricMethodSchema = z.enum(["measured", "calculated", "unsupported"]) satisfies z.ZodType<MetricMethod>;

export const availabilityStatusSchema = z.enum([
  "current",
  "discontinued",
  "upcoming",
]) satisfies z.ZodType<AvailabilityStatus>;

export const aspectRatioIdSchema = z.enum(["4:3", "16:9", "16:10", "1:1"]) satisfies z.ZodType<AspectRatioId>;

export const parameterTypeSchema = z.enum([
  "number",
  "boolean",
  "enum",
  "multi_enum",
  "text",
]) satisfies z.ZodType<ParameterType>;

export const softwareBillingModeSchema = z.enum([
  "free",
  "annual",
  "one_time",
  "hybrid",
]) satisfies z.ZodType<SoftwareBillingMode>;

export const siteConfigSchema = z.object({
  siteName: z.string().min(1),
  siteUrl: httpsUrlSchema,
  workerName: kebabSlugSchema,
  locale: z.string().min(2),
  defaultUnitSystem: unitSystemSchema,
  brandColors: z.object({
    light: z.string().regex(HEX_COLOR_RE, "Must be a 6-digit hex color"),
    dark: z.string().regex(HEX_COLOR_RE, "Must be a 6-digit hex color"),
  }),
  stalePriceThresholdDays: z.number().int().positive(),
  turnstileSiteKey: z
    .string()
    .regex(/^[0-9a-zA-Z_-]{8,128}$/, "Must be a valid Turnstile sitekey")
    .exactOptional(),
}) satisfies z.ZodType<SiteConfig>;

export const sourceCitationSchema = z.object({
  url: httpsUrlSchema,
  kind: sourceKindSchema,
  checkedAt: isoDateOrDateTimeSchema,
  excerpt: z.string().min(1).exactOptional(),
}) satisfies z.ZodType<SourceCitation>;

export const parameterGroupDefinitionSchema = z.object({
  key: snakeKeySchema,
  label: z.string().min(1),
}) satisfies z.ZodType<ParameterGroupDefinition>;

export const parameterDefinitionSchema = z
  .object({
    key: snakeKeySchema,
    label: z.string().min(1),
    description: z.string().min(1),
    group: snakeKeySchema,
    type: parameterTypeSchema,
    unit: canonicalUnitSchema,
    options: z.array(z.string().min(1)).min(1).readonly().exactOptional(),
    filterable: z.boolean().exactOptional(),
    sortable: z.boolean().exactOptional(),
    preferredDirection: z.enum(["higher", "lower"]).exactOptional(),
    supportsMeasurementMethod: z.boolean().exactOptional(),
  })
  .superRefine((param, ctx) => {
    if (
      (param.type === "enum" || param.type === "multi_enum") &&
      (param.options === undefined || param.options.length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: `Parameter "${param.key}" of type "${param.type}" must define non-empty options`,
      });
    }
    if (param.type !== "number" && param.unit !== null) {
      ctx.addIssue({
        code: "custom",
        path: ["unit"],
        message: `Non-numeric parameter "${param.key}" must set unit to null`,
      });
    }
  }) satisfies z.ZodType<ParameterDefinition>;

export const categoryDefinitionSchema = z
  .object({
    id: categoryIdSchema,
    name: z.string().min(1),
    singularName: z.string().min(1),
    pluralName: z.string().min(1),
    routeSlug: kebabSlugSchema,
    description: z.string().min(1),
    groups: z.array(parameterGroupDefinitionSchema).min(1).readonly(),
    parameters: z.array(parameterDefinitionSchema).min(1).readonly(),
  })
  .superRefine((category, ctx) => {
    const groupKeys = new Set<string>();
    for (const [idx, group] of category.groups.entries()) {
      if (groupKeys.has(group.key)) {
        ctx.addIssue({
          code: "custom",
          path: ["groups", idx, "key"],
          message: `Duplicate parameter group key "${group.key}" in category "${category.id}"`,
        });
      }
      groupKeys.add(group.key);
    }

    const paramKeys = new Set<string>();
    for (const [idx, param] of category.parameters.entries()) {
      if (paramKeys.has(param.key)) {
        ctx.addIssue({
          code: "custom",
          path: ["parameters", idx, "key"],
          message: `Duplicate parameter key "${param.key}" in category "${category.id}"`,
        });
      }
      paramKeys.add(param.key);

      if (!groupKeys.has(param.group)) {
        ctx.addIssue({
          code: "custom",
          path: ["parameters", idx, "group"],
          message: `Parameter "${param.key}" references unknown group "${param.group}"`,
        });
      }
    }
  }) satisfies z.ZodType<CategoryDefinition>;

export const parameterPrimitiveValueSchema = z.union([
  z.number().nonnegative(),
  z.boolean(),
  z.string().min(1),
  z.array(z.string().min(1)).min(1).readonly(),
]) satisfies z.ZodType<ParameterPrimitiveValue>;

export const parameterValueRecordSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("present"),
    value: parameterPrimitiveValueSchema,
    rawText: z.string().min(1).exactOptional(),
    method: metricMethodSchema.exactOptional(),
    source: sourceCitationSchema,
  }),
  z.object({
    status: z.literal("missing"),
    reason: missingReasonSchema,
    note: z.string().min(1).exactOptional(),
    sources: z.array(sourceCitationSchema).readonly().exactOptional(),
  }),
]) satisfies z.ZodType<ParameterValueRecord>;

export const retailerListingSchema = z.object({
  retailerId: kebabSlugSchema,
  url: httpsUrlSchema,
  label: z.string().min(1).exactOptional(),
  checkedAt: isoDateOrDateTimeSchema,
}) satisfies z.ZodType<RetailerListing>;

export const retailerConfigSchema = z
  .object({
    id: kebabSlugSchema,
    name: z.string().min(1),
    domains: z.array(z.string().regex(DOMAIN_NAME_RE, "Must be a bare domain name without protocol")).readonly(),
    priority: z.number().int().nonnegative(),
    affiliateParamName: z.string().min(1).exactOptional(),
    affiliateTag: z.string(),
    urlTemplate: z.string().min(1).exactOptional(),
  })
  .superRefine((retailer, ctx) => {
    if (retailer.id !== "official" && retailer.domains.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["domains"],
        message: `Retailer "${retailer.id}" must declare at least one domain`,
      });
    }
    if (retailer.urlTemplate !== undefined && !isSafeRetailerUrlTemplate(retailer.urlTemplate)) {
      ctx.addIssue({
        code: "custom",
        path: ["urlTemplate"],
        message: `Retailer "${retailer.id}" urlTemplate must use a safe https:// or {url} prefix and produce a valid https:// URL`,
      });
    }
  }) satisfies z.ZodType<RetailerConfig>;

export const softwareCompatibilityRuleSchema = z.object({
  launchMonitorSlug: kebabSlugSchema,
  softwareSlug: kebabSlugSchema,
  supportLevel: z.enum(["native", "official_bridge", "unsupported"]),
  requiredVendorTierName: z.string().min(1).nullable(),
  requiredVendorAnnualUsd: z.number().nonnegative(),
  oneTimeUnlockUsd: z.number().nonnegative(),
  note: z.string().min(1).exactOptional(),
  source: sourceCitationSchema,
}) satisfies z.ZodType<SoftwareCompatibilityRule>;

export const brandRecordSchema = z.object({
  slug: kebabSlugSchema,
  name: z.string().min(1),
  country: z.string().min(2).exactOptional(),
  websiteUrl: httpsUrlSchema,
}) satisfies z.ZodType<BrandRecord>;

export const productImageMetaSchema = z.object({
  sha256: z.string().regex(SHA256_HEX_RE, "Must be a valid hexadecimal SHA-256 hash"),
  publicPath: z.string().min(1).startsWith("/"),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: z.string().min(1),
  sourceUrl: httpsUrlSchema,
}) satisfies z.ZodType<ProductImageMeta>;

export const catalogProductSchema = z
  .object({
    slug: kebabSlugSchema,
    category: categoryIdSchema,
    brandSlug: kebabSlugSchema,
    brandName: z.string().min(1),
    modelName: z.string().min(1),
    availability: availabilityStatusSchema,
    releaseYear: z.number().int().min(1990).max(2100).nullable(),
    predecessorSlug: kebabSlugSchema.nullable(),
    msrpUsd: z.number().nonnegative().nullable(),
    msrpSource: sourceCitationSchema.nullable(),
    baseVendorAnnualUsd: z.number().nonnegative(),
    softwareBillingMode: softwareBillingModeSchema.exactOptional(),
    softwareAnnualUsd: z.number().nonnegative().exactOptional(),
    softwareLifetimeUsd: z.number().nonnegative().nullable().exactOptional(),
    summaryFact: z.string().min(1).exactOptional(),
    lastVerifiedAt: isoDateOrDateTimeSchema,
    images: z.array(productImageMetaSchema).readonly(),
    parameters: z.record(snakeKeySchema, parameterValueRecordSchema),
    retailerListings: z.array(retailerListingSchema).readonly(),
  })
  .superRefine((product, ctx) => {
    if (product.predecessorSlug !== null && product.predecessorSlug === product.slug) {
      ctx.addIssue({
        code: "custom",
        path: ["predecessorSlug"],
        message: `Product "${product.slug}" cannot reference itself as predecessorSlug`,
      });
    }
    if (product.msrpUsd !== null && product.msrpSource === null) {
      ctx.addIssue({
        code: "custom",
        path: ["msrpSource"],
        message: `Product "${product.slug}" defines msrpUsd (${String(product.msrpUsd)}) without msrpSource`,
      });
    }
  }) satisfies z.ZodType<CatalogProduct>;

export const curatedVsPairSchema = z
  .object({
    slug: kebabSlugSchema,
    category: categoryIdSchema,
    productASlug: kebabSlugSchema,
    productBSlug: kebabSlugSchema,
    headline: z.string().min(1),
    updatedAt: z.iso.date().exactOptional(),
  })
  .superRefine((pair, ctx) => {
    if (pair.productASlug === pair.productBSlug) {
      ctx.addIssue({
        code: "custom",
        path: ["productBSlug"],
        message: `Curated VS pair "${pair.slug}" cannot compare "${pair.productASlug}" against itself`,
      });
    }
  }) satisfies z.ZodType<CuratedVsPair>;

export const guideTopicSchema = z
  .object({
    slug: kebabSlugSchema,
    title: z.string().min(1),
    description: z.string().min(1),
    category: categoryIdSchema,
    filterPreset: z.record(z.string().min(1), z.union([z.string().min(1), z.number().nonnegative(), z.boolean()])),
    intro: z.string().min(1).exactOptional(),
    tips: z.array(z.string().min(1)).readonly().exactOptional(),
    updatedAt: z.iso.date().exactOptional(),
  })
  .superRefine((guide, ctx) => {
    if (Object.keys(guide.filterPreset).length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["filterPreset"],
        message: `Guide "${guide.slug}" must specify at least one filterPreset rule`,
      });
    }
  }) satisfies z.ZodType<GuideTopic>;

export const editorialSectionSchema = z.object({
  heading: z.string().min(1),
  paragraphs: z.array(z.string().min(1)).min(1).readonly(),
}) satisfies z.ZodType<EditorialSection>;

export const editorialFaqSchema = z.object({
  question: z.string().min(1),
  answer: z.string().min(1),
}) satisfies z.ZodType<EditorialFaq>;

export const topicHubSchema = z.object({
  slug: kebabSlugSchema,
  topic: z.enum(HUB_TOPIC_IDS),
  title: z.string().min(1),
  description: z.string().min(1),
  intro: z.string().min(1),
  sections: z.array(editorialSectionSchema).min(1).readonly(),
  faq: z.array(editorialFaqSchema).readonly(),
  updatedAt: z.iso.date().exactOptional(),
}) satisfies z.ZodType<TopicHub>;

export const spaceRequirementPageSchema = z.object({
  productSlug: kebabSlugSchema,
  updatedAt: z.iso.date().exactOptional(),
}) satisfies z.ZodType<SpaceRequirementPage>;

const INTEGER_CANONICAL_UNITS = new Set<CanonicalUnit>(["mm", "g", "count", "year"]);

function isReadonlyStringArray(value: ParameterPrimitiveValue): value is readonly string[] {
  return Array.isArray(value);
}

function getPresentNumber(product: CatalogProduct, key: string): number | null {
  const rec = product.parameters[key];
  if (rec?.status === "present" && typeof rec.value === "number") {
    return rec.value;
  }
  return null;
}

/**
 * Validates that a `CatalogProduct` strictly conforms to its `CategoryDefinition`:
 * - `product.category === categoryDef.id`
 * - Every parameter key in `product.parameters` exists in `categoryDef.parameters`
 * - Every `present` parameter value matches `ParameterDefinition.type`, canonical unit integer rules,
 *   non-negative bounds, measurement method consistency, and allowed `enum` / `multi_enum` options
 * - Category-specific physical sanity invariants hold (e.g., throw_ratio_min <= throw_ratio_max,
 *   enclosure viewable dimensions <= outer dimensions)
 */
export function validateProductAgainstCategory(
  product: CatalogProduct,
  categoryDef: CategoryDefinition,
): ValidationIssueResult {
  const issues: string[] = [];

  if (product.category !== categoryDef.id) {
    issues.push(`Product "${product.slug}" has category "${product.category}", expected "${categoryDef.id}"`);
  }

  const paramDefsByKey = new Map<string, ParameterDefinition>();
  for (const paramDef of categoryDef.parameters) {
    paramDefsByKey.set(paramDef.key, paramDef);
  }

  for (const [key, record] of Object.entries(product.parameters)) {
    const paramDef = paramDefsByKey.get(key);
    if (paramDef === undefined) {
      issues.push(`Product "${product.slug}" contains unknown parameter key "${key}" for category "${categoryDef.id}"`);
      continue;
    }

    if (record.status === "missing") {
      continue;
    }

    if (record.method !== undefined && paramDef.supportsMeasurementMethod !== true) {
      issues.push(
        `Product "${product.slug}" parameter "${key}" specifies method "${record.method}" on a parameter without supportsMeasurementMethod`,
      );
    }

    const { value } = record;
    if (typeof value === "boolean" && value && record.method === "unsupported") {
      issues.push(
        `Product "${product.slug}" parameter "${key}" cannot pair boolean value true with method "unsupported"`,
      );
    }
    if (typeof value === "boolean" && !value && (record.method === "measured" || record.method === "calculated")) {
      issues.push(
        `Product "${product.slug}" parameter "${key}" cannot pair boolean value false with method "${record.method}"`,
      );
    }

    switch (paramDef.type) {
      case "number": {
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
          issues.push(`Product "${product.slug}" parameter "${key}" must be a non-negative finite number`);
          break;
        }
        if (INTEGER_CANONICAL_UNITS.has(paramDef.unit) && !Number.isInteger(value)) {
          issues.push(
            `Product "${product.slug}" parameter "${key}" with unit "${String(paramDef.unit)}" must be an integer, received ${String(value)}`,
          );
        }
        break;
      }
      case "boolean": {
        if (typeof value !== "boolean") {
          issues.push(`Product "${product.slug}" parameter "${key}" must be a boolean`);
        }
        break;
      }
      case "text": {
        if (typeof value !== "string" || value.trim().length === 0) {
          issues.push(`Product "${product.slug}" parameter "${key}" must be a non-empty string`);
        }
        break;
      }
      case "enum": {
        if (typeof value !== "string") {
          issues.push(`Product "${product.slug}" parameter "${key}" must be a string enum value`);
          break;
        }
        if (paramDef.options !== undefined && !paramDef.options.includes(value)) {
          issues.push(
            `Product "${product.slug}" parameter "${key}" has value "${value}", expected one of [${paramDef.options.join(", ")}]`,
          );
        }
        break;
      }
      case "multi_enum": {
        if (!isReadonlyStringArray(value) || value.length === 0) {
          issues.push(`Product "${product.slug}" parameter "${key}" must be a non-empty array of enum strings`);
          break;
        }
        if (paramDef.options !== undefined) {
          for (const item of value) {
            if (!paramDef.options.includes(item)) {
              issues.push(
                `Product "${product.slug}" parameter "${key}" contains invalid option "${item}", expected values from [${paramDef.options.join(", ")}]`,
              );
            }
          }
        }
        break;
      }
    }
  }

  // Physical cross-parameter invariants
  if (product.category === "projector") {
    const minRatio = getPresentNumber(product, STANDARD_PARAM_KEYS.projector.throwRatioMin);
    const maxRatio = getPresentNumber(product, STANDARD_PARAM_KEYS.projector.throwRatioMax);
    if (minRatio !== null && minRatio <= 0) {
      issues.push(`Projector "${product.slug}" throw_ratio_min must be greater than 0`);
    }
    if (minRatio !== null && maxRatio !== null && minRatio > maxRatio) {
      issues.push(
        `Projector "${product.slug}" throw_ratio_min (${String(minRatio)}) cannot exceed throw_ratio_max (${String(maxRatio)})`,
      );
    }
  }

  if (product.category === "enclosure") {
    const outerWidth = getPresentNumber(product, STANDARD_PARAM_KEYS.enclosure.outerWidthMm);
    const viewableWidth = getPresentNumber(product, STANDARD_PARAM_KEYS.enclosure.viewableWidthMm);
    if (outerWidth !== null && viewableWidth !== null && viewableWidth > outerWidth) {
      issues.push(
        `Enclosure "${product.slug}" viewable_width_mm (${String(viewableWidth)}) cannot exceed outer_width_mm (${String(outerWidth)})`,
      );
    }

    const outerHeight = getPresentNumber(product, STANDARD_PARAM_KEYS.enclosure.outerHeightMm);
    const viewableHeight = getPresentNumber(product, STANDARD_PARAM_KEYS.enclosure.viewableHeightMm);
    if (outerHeight !== null && viewableHeight !== null && viewableHeight > outerHeight) {
      issues.push(
        `Enclosure "${product.slug}" viewable_height_mm (${String(viewableHeight)}) cannot exceed outer_height_mm (${String(outerHeight)})`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
  };
}

/**
 * Parses an untrusted input as a `CatalogProduct` and asserts that all parameters
 * satisfy the supplied `CategoryDefinition`.
 */
export function parseCatalogProductForCategory(input: unknown, categoryDef: CategoryDefinition): CatalogProduct {
  const product = catalogProductSchema.parse(input);
  const validation = validateProductAgainstCategory(product, categoryDef);
  if (!validation.ok) {
    throw new Error(validation.issues.join("; "));
  }
  return product;
}

const STANDARD_KEYS_MAP: Readonly<Record<CategoryId, Readonly<Record<string, string>>>> = {
  "launch-monitor": STANDARD_PARAM_KEYS.launchMonitor,
  projector: STANDARD_PARAM_KEYS.projector,
  enclosure: STANDARD_PARAM_KEYS.enclosure,
  mat: STANDARD_PARAM_KEYS.mat,
  software: STANDARD_PARAM_KEYS.software,
  accessory: STANDARD_PARAM_KEYS.accessory,
};

function expectedUnitForStandardKey(paramKey: string): CanonicalUnit | "any" {
  if (paramKey.endsWith("_mm")) {
    return "mm";
  }
  if (paramKey.endsWith("_g")) {
    return "g";
  }
  if (paramKey.endsWith("_lumens")) {
    return "lumens";
  }
  if (paramKey.startsWith("throw_ratio_")) {
    return "ratio";
  }
  if (paramKey.endsWith("_hours")) {
    return "hours";
  }
  if (paramKey === "screen_layers" || paramKey.endsWith("_count")) {
    return "count";
  }
  return "any";
}

/**
 * Verifies that a `CategoryDefinition` covers 100% of `STANDARD_PARAM_KEYS` for its category
 * and aligns with canonical unit conventions (`_mm` -> `"mm"`, `_g` -> `"g"`, etc.).
 */
export function validateStandardParameterCoverage(categoryDef: CategoryDefinition): ValidationIssueResult {
  const issues: string[] = [];
  const requiredKeys = Object.values(STANDARD_KEYS_MAP[categoryDef.id]);
  const paramMap = new Map<string, ParameterDefinition>();

  for (const param of categoryDef.parameters) {
    paramMap.set(param.key, param);
  }

  for (const stdKey of requiredKeys) {
    const paramDef = paramMap.get(stdKey);
    if (paramDef === undefined) {
      issues.push(`Category "${categoryDef.id}" is missing required STANDARD_PARAM_KEYS entry "${stdKey}"`);
      continue;
    }

    const expectedUnit = expectedUnitForStandardKey(stdKey);
    if (expectedUnit !== "any" && paramDef.unit !== expectedUnit) {
      issues.push(
        `Category "${categoryDef.id}" parameter "${stdKey}" has unit "${String(paramDef.unit)}", expected "${String(expectedUnit)}"`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    issues,
  };
}

export const catalogBundleSchema = z
  .object({
    generatedAt: isoDateOrDateTimeSchema,
    brands: z.array(brandRecordSchema).readonly(),
    categories: z.array(categoryDefinitionSchema).readonly(),
    products: z.array(catalogProductSchema).readonly(),
    softwareCompatibility: z.array(softwareCompatibilityRuleSchema).readonly(),
    retailers: z.array(retailerConfigSchema).readonly(),
    curatedVsPairs: z.array(curatedVsPairSchema).readonly(),
    guides: z.array(guideTopicSchema).readonly(),
    hubs: z.array(topicHubSchema).readonly(),
    spaceRequirementPages: z.array(spaceRequirementPageSchema).readonly(),
  })
  .superRefine((bundle, ctx) => {
    const categoryById = new Map<CategoryId, CategoryDefinition>();
    for (const [idx, category] of bundle.categories.entries()) {
      if (categoryById.has(category.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["categories", idx, "id"],
          message: `Duplicate category id "${category.id}"`,
        });
      }
      categoryById.set(category.id, category);
    }

    const brandSlugs = new Set<string>();
    for (const [idx, brand] of bundle.brands.entries()) {
      if (brandSlugs.has(brand.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["brands", idx, "slug"],
          message: `Duplicate brand slug "${brand.slug}"`,
        });
      }
      brandSlugs.add(brand.slug);
    }

    const retailerById = new Map<string, RetailerConfig>();
    for (const [idx, retailer] of bundle.retailers.entries()) {
      if (retailerById.has(retailer.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["retailers", idx, "id"],
          message: `Duplicate retailer id "${retailer.id}"`,
        });
      }
      retailerById.set(retailer.id, retailer);
    }

    const productBySlug = new Map<string, CatalogProduct>();
    for (const [idx, product] of bundle.products.entries()) {
      if (productBySlug.has(product.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["products", idx, "slug"],
          message: `Duplicate product slug "${product.slug}"`,
        });
      }
      productBySlug.set(product.slug, product);

      if (bundle.brands.length > 0 && !brandSlugs.has(product.brandSlug)) {
        ctx.addIssue({
          code: "custom",
          path: ["products", idx, "brandSlug"],
          message: `Product "${product.slug}" references unknown brandSlug "${product.brandSlug}"`,
        });
      }

      const categoryDef = categoryById.get(product.category);
      if (categoryDef === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["products", idx, "category"],
          message: `Product "${product.slug}" references missing category definition "${product.category}"`,
        });
      } else {
        const validation = validateProductAgainstCategory(product, categoryDef);
        for (const issue of validation.issues) {
          ctx.addIssue({
            code: "custom",
            path: ["products", idx, "parameters"],
            message: issue,
          });
        }
      }

      if (bundle.retailers.length > 0) {
        for (const [listingIdx, listing] of product.retailerListings.entries()) {
          const retailer = retailerById.get(listing.retailerId);
          if (retailer === undefined) {
            ctx.addIssue({
              code: "custom",
              path: ["products", idx, "retailerListings", listingIdx, "retailerId"],
              message: `Product "${product.slug}" references unknown retailerId "${listing.retailerId}"`,
            });
            continue;
          }
          if (retailer.domains.length > 0) {
            try {
              const parsedListingUrl = parseStrictHttpsUrl(listing.url);
              if (!isHostnameAllowedForDomains(parsedListingUrl.hostname, retailer.domains)) {
                ctx.addIssue({
                  code: "custom",
                  path: ["products", idx, "retailerListings", listingIdx, "url"],
                  message: `Product "${product.slug}" listing hostname "${parsedListingUrl.hostname}" is not in allowed domains for retailer "${retailer.id}"`,
                });
              }
            } catch {
              // URL format errors are already reported by retailerListingSchema
            }
          }
        }
      }
    }

    // Second pass over products for predecessorSlug category consistency & cycle detection
    for (const [idx, product] of bundle.products.entries()) {
      if (product.predecessorSlug === null) {
        continue;
      }

      const directPredecessor = productBySlug.get(product.predecessorSlug);
      if (directPredecessor !== undefined && directPredecessor.category !== product.category) {
        ctx.addIssue({
          code: "custom",
          path: ["products", idx, "predecessorSlug"],
          message: `Product "${product.slug}" (${product.category}) cannot reference cross-category predecessor "${directPredecessor.slug}" (${directPredecessor.category})`,
        });
      }

      const visited = new Set<string>([product.slug]);
      let cursorSlug: string | null = product.predecessorSlug;
      while (cursorSlug !== null) {
        if (visited.has(cursorSlug)) {
          ctx.addIssue({
            code: "custom",
            path: ["products", idx, "predecessorSlug"],
            message: `Circular predecessorSlug chain detected involving "${product.slug}"`,
          });
          break;
        }
        visited.add(cursorSlug);
        const ancestor = productBySlug.get(cursorSlug);
        cursorSlug = ancestor?.predecessorSlug ?? null;
      }
    }

    const vsSlugs = new Set<string>();
    for (const [idx, pair] of bundle.curatedVsPairs.entries()) {
      if (vsSlugs.has(pair.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["curatedVsPairs", idx, "slug"],
          message: `Duplicate curatedVsPair slug "${pair.slug}"`,
        });
      }
      vsSlugs.add(pair.slug);

      const prodA = productBySlug.get(pair.productASlug);
      const prodB = productBySlug.get(pair.productBSlug);
      if (prodA !== undefined && prodA.category !== pair.category) {
        ctx.addIssue({
          code: "custom",
          path: ["curatedVsPairs", idx, "productASlug"],
          message: `Product "${pair.productASlug}" has category "${prodA.category}", expected "${pair.category}"`,
        });
      }
      if (prodB !== undefined && prodB.category !== pair.category) {
        ctx.addIssue({
          code: "custom",
          path: ["curatedVsPairs", idx, "productBSlug"],
          message: `Product "${pair.productBSlug}" has category "${prodB.category}", expected "${pair.category}"`,
        });
      }
    }

    const guideSlugs = new Set<string>();
    for (const [idx, guide] of bundle.guides.entries()) {
      if (guideSlugs.has(guide.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["guides", idx, "slug"],
          message: `Duplicate guide slug "${guide.slug}"`,
        });
      }
      guideSlugs.add(guide.slug);
    }

    // Hubs share the /guides/<slug>/ URL space with scenario guides.
    const hubSlugs = new Set<string>();
    const hubTopics = new Set<string>();
    for (const [idx, hub] of bundle.hubs.entries()) {
      if (hubSlugs.has(hub.slug) || guideSlugs.has(hub.slug)) {
        ctx.addIssue({
          code: "custom",
          path: ["hubs", idx, "slug"],
          message: `Hub slug "${hub.slug}" collides with another hub or guide under /guides/`,
        });
      }
      hubSlugs.add(hub.slug);
      if (hubTopics.has(hub.topic)) {
        ctx.addIssue({
          code: "custom",
          path: ["hubs", idx, "topic"],
          message: `Duplicate hub topic "${hub.topic}"`,
        });
      }
      hubTopics.add(hub.topic);
    }

    const spacePageSlugs = new Set<string>();
    for (const [idx, page] of bundle.spaceRequirementPages.entries()) {
      if (spacePageSlugs.has(page.productSlug)) {
        ctx.addIssue({
          code: "custom",
          path: ["spaceRequirementPages", idx, "productSlug"],
          message: `Duplicate space requirements page for "${page.productSlug}"`,
        });
      }
      spacePageSlugs.add(page.productSlug);
      const product = productBySlug.get(page.productSlug);
      if (product !== undefined && product.category !== "launch-monitor") {
        ctx.addIssue({
          code: "custom",
          path: ["spaceRequirementPages", idx, "productSlug"],
          message: `Space requirements pages only apply to launch monitors ("${page.productSlug}" is "${product.category}")`,
        });
      }
    }
  }) satisfies z.ZodType<CatalogBundle>;
