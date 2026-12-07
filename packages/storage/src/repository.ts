import { existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { CATEGORY_IDS, STANDARD_PARAM_KEYS } from "@golfsim/catalog";
import type {
  AvailabilityStatus,
  BrandRecord,
  CatalogProduct,
  CategoryId,
  MetricMethod,
  MissingReason,
  ParameterPrimitiveValue,
  ParameterValueRecord,
  ProductImageMeta,
  RetailerListing,
  SoftwareBillingMode,
  SoftwareCompatibilityRule,
  SourceCitation,
  SourceKind,
} from "@golfsim/catalog";
import { backupCatalogDatabase } from "./backup.js";
import {
  SHA256_LOWER_HEX_REGEX,
  readAllImageBlobRows,
  readImageBlobRow,
  upsertImageBlobRow,
  type ProductImageUpload,
  type StoredImageBlobRow,
} from "./images.js";
import { applyDatabasePragmas, migrateDatabase, verifyDatabaseIntegrity, type SqliteDatabase } from "./migrations.js";

const LOCK_TIMEOUT_MS = 30_000;
const DAY_MS = 86_400_000;

const CRITICAL_KEYS_BY_CATEGORY: Readonly<Record<CategoryId, readonly string[]>> = {
  "launch-monitor": [
    STANDARD_PARAM_KEYS.launchMonitor.trackingTech,
    STANDARD_PARAM_KEYS.launchMonitor.placement,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm,
    STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
    STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
  ],
  projector: [
    STANDARD_PARAM_KEYS.projector.throwRatioMin,
    STANDARD_PARAM_KEYS.projector.throwRatioMax,
    STANDARD_PARAM_KEYS.projector.brightnessLumens,
    STANDARD_PARAM_KEYS.projector.nativeResolution,
  ],
  enclosure: [
    STANDARD_PARAM_KEYS.enclosure.outerWidthMm,
    STANDARD_PARAM_KEYS.enclosure.outerDepthMm,
    STANDARD_PARAM_KEYS.enclosure.outerHeightMm,
    STANDARD_PARAM_KEYS.enclosure.viewableWidthMm,
    STANDARD_PARAM_KEYS.enclosure.viewableHeightMm,
  ],
  mat: [
    STANDARD_PARAM_KEYS.mat.matWidthMm,
    STANDARD_PARAM_KEYS.mat.matLengthMm,
    STANDARD_PARAM_KEYS.mat.totalThicknessMm,
  ],
  software: [STANDARD_PARAM_KEYS.software.supportedPlatforms, STANDARD_PARAM_KEYS.software.courseCount],
  accessory: [STANDARD_PARAM_KEYS.accessory.accessoryKind],
};

export interface OpenCatalogDatabaseOptions {
  readonly readonly?: boolean;
}

export interface CategoryStatusRow {
  readonly category: CategoryId;
  readonly totalProducts: number;
  readonly currentProducts: number;
  readonly missingImagesCount: number;
  readonly missingKeyParamsCount: number;
  readonly conflictingParamsProductsCount: number;
}

export interface BrandStatusRow {
  readonly brandSlug: string;
  readonly brandName: string;
  readonly totalProducts: number;
  readonly categories: readonly CategoryId[];
  readonly missingImagesCount: number;
  readonly missingKeyParamsCount: number;
}

export interface MissingKeyParamsEntry {
  readonly slug: string;
  readonly category: CategoryId;
  readonly missingKeys: readonly string[];
}

export interface DatabaseStatusSummary {
  readonly totalBrands: number;
  readonly totalProducts: number;
  readonly totalSoftwareCompatibilityRules: number;
  readonly totalImageBlobs: number;
  readonly missingImagesProducts: readonly string[];
  readonly missingKeyParamsProducts: readonly MissingKeyParamsEntry[];
  readonly byCategory: readonly CategoryStatusRow[];
  readonly byBrand: readonly BrandStatusRow[];
}

export type StaleRecordKind = "msrp" | "subscription" | "software_compatibility";

export interface StalePriceRecord {
  readonly kind: StaleRecordKind;
  readonly slug: string;
  readonly category?: CategoryId;
  readonly label: string;
  readonly checkedAt: string;
  readonly ageDays: number;
  readonly amountUsd: number;
  readonly sourceUrl?: string;
}

export interface ProductFactsPatch {
  readonly slug: string;
  readonly parameters: Readonly<Record<string, ParameterValueRecord>>;
  readonly lastVerifiedAt?: string;
}

export interface ApplyIncrementalFactsOptions {
  readonly dryRun?: boolean;
  readonly replace?: boolean;
}

export interface IncrementalFactsResult {
  readonly slug: string;
  readonly added: readonly string[];
  readonly replaced: readonly string[];
  readonly skipped: readonly string[];
  readonly error?: string;
}

export interface CatalogDatabaseSnapshot {
  readonly brands: readonly BrandRecord[];
  readonly products: readonly CatalogProduct[];
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
}

export interface SeedCatalogInput {
  readonly brands?: readonly BrandRecord[];
  readonly products?: readonly CatalogProduct[];
  readonly softwareCompatibility?: readonly SoftwareCompatibilityRule[];
}

export interface CatalogDatabase {
  readonly sqlite: SqliteDatabase;
  readonly dbPath: string;
  upsertBrand(brand: BrandRecord): void;
  upsertProduct(product: CatalogProduct, imageBlobs?: readonly ProductImageUpload[]): void;
  upsertSoftwareCompatibility(rule: SoftwareCompatibilityRule): void;
  removeProduct(slug: string): boolean;
  getDatabaseStatusSummary(): DatabaseStatusSummary;
  findStalePriceRecords(asOfIsoDate?: string, maxAgeDays?: number): StalePriceRecord[];
  applyIncrementalFacts(
    patches: readonly ProductFactsPatch[],
    options?: ApplyIncrementalFactsOptions,
  ): IncrementalFactsResult[];
  readFullCatalogSnapshot(): CatalogDatabaseSnapshot;
  importSeedBundle(seed: SeedCatalogInput): {
    readonly brandsCount: number;
    readonly productsCount: number;
    readonly compatibilityCount: number;
  };
  readImageBlob(sha256: string): StoredImageBlobRow | undefined;
  readAllImageBlobs(): StoredImageBlobRow[];
  backup(destPath: string): Promise<string>;
  transaction<T>(fn: () => T): T;
  close(): void;
}

type DatabaseTarget = SqliteDatabase | CatalogDatabase;

function unwrapDatabase(target: DatabaseTarget): SqliteDatabase {
  if ("sqlite" in target) {
    return target.sqlite;
  }
  return target;
}

function assertHttpsUrl(url: string, fieldName: string): void {
  if (!url.startsWith("https://")) {
    throw new Error(`${fieldName} must start with https:// (received: ${url})`);
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      throw new Error("Invalid protocol");
    }
  } catch {
    throw new Error(`${fieldName} is not a valid https:// URL: ${url}`);
  }
}

function assertNonNegativeFinite(value: number | null | undefined, fieldName: string): void {
  if (value === null || value === undefined) {
    return;
  }
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`${fieldName} must be a non-negative finite number (received: ${String(value)})`);
  }
}

function validateCitation(citation: SourceCitation, fieldName: string): void {
  assertHttpsUrl(citation.url, `${fieldName}.url`);
  if (citation.checkedAt.trim().length < 10) {
    throw new Error(`${fieldName}.checkedAt must be an ISO date string (YYYY-MM-DD)`);
  }
}

function validateParameterRecord(paramKey: string, record: ParameterValueRecord): void {
  if (paramKey.trim().length === 0) {
    throw new Error("Parameter key must not be empty");
  }
  if (record.status === "present") {
    if (typeof record.value === "number" && !Number.isFinite(record.value)) {
      throw new Error(`Parameter "${paramKey}" numeric value must be finite`);
    }
    validateCitation(record.source, `parameters.${paramKey}.source`);
  } else {
    if (record.sources !== undefined) {
      record.sources.forEach((src, idx) => {
        validateCitation(src, `parameters.${paramKey}.sources[${String(idx)}]`);
      });
    }
  }
}

function parseUtcDayMs(isoDate: string): number | null {
  const datePrefix = isoDate.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePrefix)) {
    return null;
  }
  const ms = Date.parse(`${datePrefix}T00:00:00.000Z`);
  return Number.isNaN(ms) ? null : ms;
}

function cleanupOrphanImageBlobs(db: SqliteDatabase): void {
  db.exec(`
    DELETE FROM image_blobs
    WHERE NOT EXISTS (
      SELECT 1 FROM product_images WHERE product_images.sha256 = image_blobs.sha256
    )
  `);
}

function writeParameterRecordRow(
  db: SqliteDatabase,
  productSlug: string,
  paramKey: string,
  record: ParameterValueRecord,
): void {
  validateParameterRecord(paramKey, record);
  const stmt = db.prepare(`
    INSERT INTO parameter_values (
      product_slug, param_key, status, value_json, raw_text, method,
      source_url, source_kind, source_checked_at, source_excerpt,
      missing_reason, missing_note, conflict_sources_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  if (record.status === "present") {
    stmt.run(
      productSlug,
      paramKey,
      "present",
      JSON.stringify(record.value),
      record.rawText ?? null,
      record.method ?? null,
      record.source.url,
      record.source.kind,
      record.source.checkedAt,
      record.source.excerpt ?? null,
      null,
      null,
      null,
    );
  } else {
    stmt.run(
      productSlug,
      paramKey,
      "missing",
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      record.reason,
      record.note ?? null,
      record.sources !== undefined ? JSON.stringify(record.sources) : null,
    );
  }
}

/**
 * 幂等写入或更新品牌记录。
 */
export function upsertBrand(target: DatabaseTarget, brand: BrandRecord): void {
  const db = unwrapDatabase(target);
  if (brand.slug.trim().length === 0 || brand.name.trim().length === 0) {
    throw new Error("Brand slug and name must not be empty");
  }
  assertHttpsUrl(brand.websiteUrl, `brand(${brand.slug}).websiteUrl`);

  const run = db.transaction(() => {
    db.prepare(
      `INSERT INTO brands (slug, name, country, website_url)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(slug) DO UPDATE SET
         name = excluded.name,
         country = excluded.country,
         website_url = excluded.website_url`,
    ).run(brand.slug, brand.name, brand.country ?? null, brand.websiteUrl);

    db.prepare("UPDATE products SET brand_name = ? WHERE brand_slug = ?").run(brand.name, brand.slug);
  });

  run();
}

/**
 * 在单个原子事务内写入或幂等替换整款产品（主记录、参数值与缺失状态、渠道链接、图片关联与去重原图）。
 * 中途任何字段或约束失败时整单自动回滚，绝不残留半截脏数据。
 */
export function upsertProduct(
  target: DatabaseTarget,
  product: CatalogProduct,
  imageBlobs: readonly ProductImageUpload[] = [],
): void {
  const db = unwrapDatabase(target);

  const run = db.transaction(() => {
    if (product.slug.trim().length === 0) {
      throw new Error("Product slug must not be empty");
    }
    if (!(CATEGORY_IDS as readonly string[]).includes(product.category)) {
      throw new Error(`Unsupported product category: ${product.category}`);
    }
    assertNonNegativeFinite(product.msrpUsd, `product(${product.slug}).msrpUsd`);
    assertNonNegativeFinite(product.baseVendorAnnualUsd, `product(${product.slug}).baseVendorAnnualUsd`);
    assertNonNegativeFinite(product.softwareAnnualUsd, `product(${product.slug}).softwareAnnualUsd`);
    assertNonNegativeFinite(product.softwareLifetimeUsd, `product(${product.slug}).softwareLifetimeUsd`);

    if (product.msrpUsd !== null) {
      if (product.msrpSource === null) {
        throw new Error(`Product "${product.slug}" specifies msrpUsd without msrpSource`);
      }
      validateCitation(product.msrpSource, `product(${product.slug}).msrpSource`);
    } else if (product.msrpSource !== null) {
      validateCitation(product.msrpSource, `product(${product.slug}).msrpSource`);
    }

    db.prepare(
      `INSERT INTO products (
        slug, category, brand_slug, brand_name, model_name, availability,
        release_year, predecessor_slug, msrp_usd,
        msrp_source_url, msrp_source_kind, msrp_source_checked_at, msrp_source_excerpt,
        base_vendor_annual_usd, software_billing_mode, software_annual_usd, software_lifetime_usd,
        summary_fact, last_verified_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(slug) DO UPDATE SET
        category = excluded.category,
        brand_slug = excluded.brand_slug,
        brand_name = excluded.brand_name,
        model_name = excluded.model_name,
        availability = excluded.availability,
        release_year = excluded.release_year,
        predecessor_slug = excluded.predecessor_slug,
        msrp_usd = excluded.msrp_usd,
        msrp_source_url = excluded.msrp_source_url,
        msrp_source_kind = excluded.msrp_source_kind,
        msrp_source_checked_at = excluded.msrp_source_checked_at,
        msrp_source_excerpt = excluded.msrp_source_excerpt,
        base_vendor_annual_usd = excluded.base_vendor_annual_usd,
        software_billing_mode = excluded.software_billing_mode,
        software_annual_usd = excluded.software_annual_usd,
        software_lifetime_usd = excluded.software_lifetime_usd,
        summary_fact = excluded.summary_fact,
        last_verified_at = excluded.last_verified_at`,
    ).run(
      product.slug,
      product.category,
      product.brandSlug,
      product.brandName,
      product.modelName,
      product.availability,
      product.releaseYear,
      product.predecessorSlug,
      product.msrpUsd,
      product.msrpSource?.url ?? null,
      product.msrpSource?.kind ?? null,
      product.msrpSource?.checkedAt ?? null,
      product.msrpSource?.excerpt ?? null,
      product.baseVendorAnnualUsd,
      product.softwareBillingMode ?? null,
      product.softwareAnnualUsd ?? null,
      product.softwareLifetimeUsd ?? null,
      product.summaryFact ?? null,
      product.lastVerifiedAt,
    );

    // 若产品品类发生变更，清理不再合法的跨品类软件兼容残留行
    if (product.category !== "launch-monitor") {
      db.prepare("DELETE FROM software_compatibility WHERE launch_monitor_slug = ?").run(product.slug);
    }
    if (product.category !== "software") {
      db.prepare("DELETE FROM software_compatibility WHERE software_slug = ?").run(product.slug);
    }

    // 1. 先按 SHA-256 幂等写入新传入的二进制原图
    for (const blob of imageBlobs) {
      assertHttpsUrl(blob.sourceUrl, `product(${product.slug}).imageBlob.sourceUrl`);
      upsertImageBlobRow(db, blob);
    }

    // 2. 幂等替换全部参数行
    db.prepare("DELETE FROM parameter_values WHERE product_slug = ?").run(product.slug);
    for (const [paramKey, record] of Object.entries(product.parameters)) {
      writeParameterRecordRow(db, product.slug, paramKey, record);
    }

    // 3. 幂等替换渠道链接行
    db.prepare("DELETE FROM retailer_listings WHERE product_slug = ?").run(product.slug);
    const insertListing = db.prepare(
      `INSERT INTO retailer_listings (product_slug, ordinal, retailer_id, url, label, checked_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    product.retailerListings.forEach((listing, ordinal) => {
      assertHttpsUrl(listing.url, `product(${product.slug}).retailerListings[${String(ordinal)}].url`);
      insertListing.run(
        product.slug,
        ordinal,
        listing.retailerId,
        listing.url,
        listing.label ?? null,
        listing.checkedAt,
      );
    });

    // 4. 幂等替换图片元数据关联行
    db.prepare("DELETE FROM product_images WHERE product_slug = ?").run(product.slug);
    const mergedImages: ProductImageMeta[] = [...product.images];
    const existingHashes = new Set(mergedImages.map((img) => img.sha256));
    for (const blob of imageBlobs) {
      if (!existingHashes.has(blob.sha256)) {
        mergedImages.push({
          sha256: blob.sha256,
          publicPath: blob.publicPath ?? `/catalog-images/${blob.sha256}.webp`,
          width: blob.width,
          height: blob.height,
          alt: blob.alt,
          sourceUrl: blob.sourceUrl,
        });
        existingHashes.add(blob.sha256);
      }
    }

    const insertImageMeta = db.prepare(
      `INSERT INTO product_images (product_slug, ordinal, sha256, public_path, width, height, alt, source_url)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    mergedImages.forEach((img, ordinal) => {
      if (!SHA256_LOWER_HEX_REGEX.test(img.sha256)) {
        throw new Error(`product(${product.slug}).images[${String(ordinal)}].sha256 must match /^[0-9a-f]{64}$/`);
      }
      assertHttpsUrl(img.sourceUrl, `product(${product.slug}).images[${String(ordinal)}].sourceUrl`);
      insertImageMeta.run(
        product.slug,
        ordinal,
        img.sha256,
        img.publicPath,
        img.width,
        img.height,
        img.alt,
        img.sourceUrl,
      );
    });

    // 5. 回收不再被任何产品引用的孤立二进制原图
    cleanupOrphanImageBlobs(db);
  });

  run();
}

/**
 * 写入或更新监测仪与模拟球场软件的跨品类直连兼容与捆绑年费规则。
 */
export function upsertSoftwareCompatibility(target: DatabaseTarget, rule: SoftwareCompatibilityRule): void {
  const db = unwrapDatabase(target);

  const run = db.transaction(() => {
    validateCitation(rule.source, `softwareCompatibility(${rule.launchMonitorSlug}->${rule.softwareSlug}).source`);
    assertNonNegativeFinite(rule.requiredVendorAnnualUsd, "requiredVendorAnnualUsd");
    assertNonNegativeFinite(rule.oneTimeUnlockUsd, "oneTimeUnlockUsd");

    const lmRow = db.prepare("SELECT category FROM products WHERE slug = ?").get(rule.launchMonitorSlug) as
      { readonly category: CategoryId } | undefined;
    if (lmRow === undefined) {
      throw new Error(`Launch monitor product "${rule.launchMonitorSlug}" does not exist in products`);
    }
    if (lmRow.category !== "launch-monitor") {
      throw new Error(
        `Product "${rule.launchMonitorSlug}" has category "${lmRow.category}", expected "launch-monitor"`,
      );
    }

    const swRow = db.prepare("SELECT category FROM products WHERE slug = ?").get(rule.softwareSlug) as
      { readonly category: CategoryId } | undefined;
    if (swRow === undefined) {
      throw new Error(`Software product "${rule.softwareSlug}" does not exist in products`);
    }
    if (swRow.category !== "software") {
      throw new Error(`Product "${rule.softwareSlug}" has category "${swRow.category}", expected "software"`);
    }

    db.prepare(
      `INSERT INTO software_compatibility (
        launch_monitor_slug, software_slug, support_level,
        required_vendor_tier_name, required_vendor_annual_usd, one_time_unlock_usd,
        note, source_url, source_kind, source_checked_at, source_excerpt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(launch_monitor_slug, software_slug) DO UPDATE SET
        support_level = excluded.support_level,
        required_vendor_tier_name = excluded.required_vendor_tier_name,
        required_vendor_annual_usd = excluded.required_vendor_annual_usd,
        one_time_unlock_usd = excluded.one_time_unlock_usd,
        note = excluded.note,
        source_url = excluded.source_url,
        source_kind = excluded.source_kind,
        source_checked_at = excluded.source_checked_at,
        source_excerpt = excluded.source_excerpt`,
    ).run(
      rule.launchMonitorSlug,
      rule.softwareSlug,
      rule.supportLevel,
      rule.requiredVendorTierName,
      rule.requiredVendorAnnualUsd,
      rule.oneTimeUnlockUsd,
      rule.note ?? null,
      rule.source.url,
      rule.source.kind,
      rule.source.checkedAt,
      rule.source.excerpt ?? null,
    );
  });

  run();
}

/**
 * 移除指定型号并级联清理参数、渠道链接、兼容规则与孤立原图。
 */
export function removeProduct(target: DatabaseTarget, slug: string): boolean {
  const db = unwrapDatabase(target);
  const run = db.transaction((): boolean => {
    const result = db.prepare("DELETE FROM products WHERE slug = ?").run(slug);
    cleanupOrphanImageBlobs(db);
    return result.changes > 0;
  });
  return run();
}

interface SqlBrandRow {
  readonly slug: string;
  readonly name: string;
  readonly country: string | null;
  readonly website_url: string;
}

interface SqlProductRow {
  readonly slug: string;
  readonly category: CategoryId;
  readonly brand_slug: string;
  readonly brand_name: string;
  readonly model_name: string;
  readonly availability: AvailabilityStatus;
  readonly release_year: number | null;
  readonly predecessor_slug: string | null;
  readonly msrp_usd: number | null;
  readonly msrp_source_url: string | null;
  readonly msrp_source_kind: SourceKind | null;
  readonly msrp_source_checked_at: string | null;
  readonly msrp_source_excerpt: string | null;
  readonly base_vendor_annual_usd: number;
  readonly software_billing_mode: SoftwareBillingMode | null;
  readonly software_annual_usd: number | null;
  readonly software_lifetime_usd: number | null;
  readonly summary_fact: string | null;
  readonly last_verified_at: string;
}

interface SqlParameterRow {
  readonly product_slug: string;
  readonly param_key: string;
  readonly status: "present" | "missing";
  readonly value_json: string | null;
  readonly raw_text: string | null;
  readonly method: MetricMethod | null;
  readonly source_url: string | null;
  readonly source_kind: SourceKind | null;
  readonly source_checked_at: string | null;
  readonly source_excerpt: string | null;
  readonly missing_reason: MissingReason | null;
  readonly missing_note: string | null;
  readonly conflict_sources_json: string | null;
}

interface SqlProductImageRow {
  readonly product_slug: string;
  readonly ordinal: number;
  readonly sha256: string;
  readonly public_path: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly source_url: string;
}

interface SqlRetailerListingRow {
  readonly product_slug: string;
  readonly ordinal: number;
  readonly retailer_id: string;
  readonly url: string;
  readonly label: string | null;
  readonly checked_at: string;
}

interface SqlCompatibilityRow {
  readonly launch_monitor_slug: string;
  readonly software_slug: string;
  readonly support_level: "native" | "official_bridge" | "unsupported";
  readonly required_vendor_tier_name: string | null;
  readonly required_vendor_annual_usd: number;
  readonly one_time_unlock_usd: number;
  readonly note: string | null;
  readonly source_url: string;
  readonly source_kind: SourceKind;
  readonly source_checked_at: string;
  readonly source_excerpt: string | null;
}

function buildSourceCitation(url: string, kind: SourceKind, checkedAt: string, excerpt: string | null): SourceCitation {
  return {
    url,
    kind,
    checkedAt,
    ...(excerpt !== null ? { excerpt } : {}),
  };
}

/**
 * 在单一只读事务中读取完整的主库快照（品牌、6 大品类产品、跨品类软件兼容规则）。
 */
export function readFullCatalogSnapshot(target: DatabaseTarget): CatalogDatabaseSnapshot {
  const db = unwrapDatabase(target);

  const readTx = db.transaction((): CatalogDatabaseSnapshot => {
    const brandRows = db
      .prepare("SELECT slug, name, country, website_url FROM brands ORDER BY slug ASC")
      .all() as SqlBrandRow[];

    const brands: BrandRecord[] = brandRows.map((row) => ({
      slug: row.slug,
      name: row.name,
      ...(row.country !== null ? { country: row.country } : {}),
      websiteUrl: row.website_url,
    }));

    const productRows = db.prepare("SELECT * FROM products ORDER BY category ASC, slug ASC").all() as SqlProductRow[];

    const paramRows = db
      .prepare("SELECT * FROM parameter_values ORDER BY product_slug ASC, param_key ASC")
      .all() as SqlParameterRow[];

    const imageRows = db
      .prepare("SELECT * FROM product_images ORDER BY product_slug ASC, ordinal ASC")
      .all() as SqlProductImageRow[];

    const listingRows = db
      .prepare("SELECT * FROM retailer_listings ORDER BY product_slug ASC, ordinal ASC")
      .all() as SqlRetailerListingRow[];

    const paramsBySlug = new Map<string, Record<string, ParameterValueRecord>>();
    for (const row of paramRows) {
      let bag = paramsBySlug.get(row.product_slug);
      if (bag === undefined) {
        bag = {};
        paramsBySlug.set(row.product_slug, bag);
      }

      if (row.status === "present") {
        if (
          row.value_json === null ||
          row.source_url === null ||
          row.source_kind === null ||
          row.source_checked_at === null
        ) {
          throw new Error(`Corrupt present parameter row: ${row.product_slug}.${row.param_key}`);
        }
        const parsedValue = JSON.parse(row.value_json) as ParameterPrimitiveValue;
        bag[row.param_key] = {
          status: "present",
          value: parsedValue,
          ...(row.raw_text !== null ? { rawText: row.raw_text } : {}),
          ...(row.method !== null ? { method: row.method } : {}),
          source: buildSourceCitation(row.source_url, row.source_kind, row.source_checked_at, row.source_excerpt),
        };
      } else {
        if (row.missing_reason === null) {
          throw new Error(`Corrupt missing parameter row: ${row.product_slug}.${row.param_key}`);
        }
        const parsedSources =
          row.conflict_sources_json !== null ? (JSON.parse(row.conflict_sources_json) as SourceCitation[]) : undefined;
        bag[row.param_key] = {
          status: "missing",
          reason: row.missing_reason,
          ...(row.missing_note !== null ? { note: row.missing_note } : {}),
          ...(parsedSources !== undefined ? { sources: parsedSources } : {}),
        };
      }
    }

    const imagesBySlug = new Map<string, ProductImageMeta[]>();
    for (const row of imageRows) {
      const list = imagesBySlug.get(row.product_slug) ?? [];
      list.push({
        sha256: row.sha256,
        publicPath: row.public_path,
        width: row.width,
        height: row.height,
        alt: row.alt,
        sourceUrl: row.source_url,
      });
      imagesBySlug.set(row.product_slug, list);
    }

    const listingsBySlug = new Map<string, RetailerListing[]>();
    for (const row of listingRows) {
      const list = listingsBySlug.get(row.product_slug) ?? [];
      list.push({
        retailerId: row.retailer_id,
        url: row.url,
        ...(row.label !== null ? { label: row.label } : {}),
        checkedAt: row.checked_at,
      });
      listingsBySlug.set(row.product_slug, list);
    }

    const products: CatalogProduct[] = productRows.map((row) => {
      const msrpSource =
        row.msrp_source_url !== null && row.msrp_source_kind !== null && row.msrp_source_checked_at !== null
          ? buildSourceCitation(
              row.msrp_source_url,
              row.msrp_source_kind,
              row.msrp_source_checked_at,
              row.msrp_source_excerpt,
            )
          : null;

      return {
        slug: row.slug,
        category: row.category,
        brandSlug: row.brand_slug,
        brandName: row.brand_name,
        modelName: row.model_name,
        availability: row.availability,
        releaseYear: row.release_year,
        predecessorSlug: row.predecessor_slug,
        msrpUsd: row.msrp_usd,
        msrpSource,
        baseVendorAnnualUsd: row.base_vendor_annual_usd,
        ...(row.software_billing_mode !== null ? { softwareBillingMode: row.software_billing_mode } : {}),
        ...(row.software_annual_usd !== null ? { softwareAnnualUsd: row.software_annual_usd } : {}),
        ...(row.software_lifetime_usd !== null ? { softwareLifetimeUsd: row.software_lifetime_usd } : {}),
        ...(row.summary_fact !== null ? { summaryFact: row.summary_fact } : {}),
        lastVerifiedAt: row.last_verified_at,
        images: imagesBySlug.get(row.slug) ?? [],
        parameters: paramsBySlug.get(row.slug) ?? {},
        retailerListings: listingsBySlug.get(row.slug) ?? [],
      };
    });

    const compatRows = db
      .prepare("SELECT * FROM software_compatibility ORDER BY launch_monitor_slug ASC, software_slug ASC")
      .all() as SqlCompatibilityRow[];

    const softwareCompatibility: SoftwareCompatibilityRule[] = compatRows.map((row) => ({
      launchMonitorSlug: row.launch_monitor_slug,
      softwareSlug: row.software_slug,
      supportLevel: row.support_level,
      requiredVendorTierName: row.required_vendor_tier_name,
      requiredVendorAnnualUsd: row.required_vendor_annual_usd,
      oneTimeUnlockUsd: row.one_time_unlock_usd,
      ...(row.note !== null ? { note: row.note } : {}),
      source: buildSourceCitation(row.source_url, row.source_kind, row.source_checked_at, row.source_excerpt),
    }));

    return {
      brands,
      products,
      softwareCompatibility,
    };
  });

  return readTx();
}

function findMissingCriticalKeysForProduct(product: CatalogProduct): string[] {
  const criticalKeys = CRITICAL_KEYS_BY_CATEGORY[product.category];
  const missing: string[] = [];
  for (const key of criticalKeys) {
    const param = product.parameters[key];
    if (param === undefined) {
      missing.push(key);
    } else if (param.status === "missing" && param.reason !== "not_applicable") {
      missing.push(key);
    }
  }
  return missing;
}

/**
 * 按 6 大品类与品牌统计主库收录现状、缺图型号与缺核心空间/光学参数型号。
 */
export function getDatabaseStatusSummary(target: DatabaseTarget): DatabaseStatusSummary {
  const db = unwrapDatabase(target);
  const snapshot = readFullCatalogSnapshot(db);
  const blobCountRow = db.prepare("SELECT COUNT(*) AS cnt FROM image_blobs").get() as
    { readonly cnt: number } | undefined;
  const totalImageBlobs = blobCountRow?.cnt ?? 0;

  const missingImagesProducts: string[] = [];
  const missingKeyParamsProducts: MissingKeyParamsEntry[] = [];
  const missingKeyProductSet = new Set<string>();
  const missingImagesSet = new Set<string>();
  const conflictingProductSet = new Set<string>();

  for (const product of snapshot.products) {
    if (product.images.length === 0) {
      missingImagesProducts.push(product.slug);
      missingImagesSet.add(product.slug);
    }
    const missingKeys = findMissingCriticalKeysForProduct(product);
    if (missingKeys.length > 0) {
      missingKeyParamsProducts.push({
        slug: product.slug,
        category: product.category,
        missingKeys,
      });
      missingKeyProductSet.add(product.slug);
    }
    const hasConflict = Object.values(product.parameters).some(
      (rec) => rec.status === "missing" && rec.reason === "conflicting",
    );
    if (hasConflict) {
      conflictingProductSet.add(product.slug);
    }
  }

  const byCategory: CategoryStatusRow[] = CATEGORY_IDS.map((category) => {
    const items = snapshot.products.filter((p) => p.category === category);
    return {
      category,
      totalProducts: items.length,
      currentProducts: items.filter((p) => p.availability === "current").length,
      missingImagesCount: items.filter((p) => missingImagesSet.has(p.slug)).length,
      missingKeyParamsCount: items.filter((p) => missingKeyProductSet.has(p.slug)).length,
      conflictingParamsProductsCount: items.filter((p) => conflictingProductSet.has(p.slug)).length,
    };
  });

  const brandNameBySlug = new Map<string, string>();
  for (const brand of snapshot.brands) {
    brandNameBySlug.set(brand.slug, brand.name);
  }
  for (const product of snapshot.products) {
    if (!brandNameBySlug.has(product.brandSlug)) {
      brandNameBySlug.set(product.brandSlug, product.brandName);
    }
  }

  const sortedBrandSlugs = [...brandNameBySlug.keys()].sort((a, b) => a.localeCompare(b));
  const byBrand: BrandStatusRow[] = sortedBrandSlugs.map((brandSlug) => {
    const items = snapshot.products.filter((p) => p.brandSlug === brandSlug);
    const categories = [...new Set(items.map((p) => p.category))];
    return {
      brandSlug,
      brandName: brandNameBySlug.get(brandSlug) ?? brandSlug,
      totalProducts: items.length,
      categories,
      missingImagesCount: items.filter((p) => missingImagesSet.has(p.slug)).length,
      missingKeyParamsCount: items.filter((p) => missingKeyProductSet.has(p.slug)).length,
    };
  });

  return {
    totalBrands: snapshot.brands.length,
    totalProducts: snapshot.products.length,
    totalSoftwareCompatibilityRules: snapshot.softwareCompatibility.length,
    totalImageBlobs,
    missingImagesProducts,
    missingKeyParamsProducts,
    byCategory,
    byBrand,
  };
}

/**
 * 扫描官方标价（MSRP）、基础年费、软件年费及跨品类连接解锁费核对日期超过 maxAgeDays 的条目。
 */
export function findStalePriceRecords(
  target: DatabaseTarget,
  asOfIsoDate = new Date().toISOString(),
  maxAgeDays = 30,
): StalePriceRecord[] {
  const db = unwrapDatabase(target);
  const asOfMs = parseUtcDayMs(asOfIsoDate);
  if (asOfMs === null) {
    throw new Error(`Invalid asOfIsoDate: ${asOfIsoDate}`);
  }
  if (!Number.isFinite(maxAgeDays) || maxAgeDays < 0) {
    throw new Error(`maxAgeDays must be >= 0 (received: ${String(maxAgeDays)})`);
  }

  const snapshot = readFullCatalogSnapshot(db);
  const stale: StalePriceRecord[] = [];

  const checkAge = (checkedAt: string): number => {
    const checkedMs = parseUtcDayMs(checkedAt);
    if (checkedMs === null) {
      return maxAgeDays + 1;
    }
    return Math.floor((asOfMs - checkedMs) / DAY_MS);
  };

  for (const product of snapshot.products) {
    if (product.msrpUsd !== null) {
      const checkedAt = product.msrpSource?.checkedAt ?? product.lastVerifiedAt;
      const ageDays = checkAge(checkedAt);
      if (ageDays > maxAgeDays) {
        stale.push({
          kind: "msrp",
          slug: product.slug,
          category: product.category,
          label: `${product.brandName} ${product.modelName} MSRP`,
          checkedAt,
          ageDays,
          amountUsd: product.msrpUsd,
          ...(product.msrpSource !== null ? { sourceUrl: product.msrpSource.url } : {}),
        });
      }
    }

    const recurringOrSoftwareFee =
      product.baseVendorAnnualUsd > 0
        ? product.baseVendorAnnualUsd
        : (product.softwareAnnualUsd ?? product.softwareLifetimeUsd ?? 0);

    if (recurringOrSoftwareFee > 0 || product.category === "software") {
      const checkedAt = product.lastVerifiedAt;
      const ageDays = checkAge(checkedAt);
      if (ageDays > maxAgeDays) {
        stale.push({
          kind: "subscription",
          slug: product.slug,
          category: product.category,
          label: `${product.brandName} ${product.modelName} Subscription/License`,
          checkedAt,
          ageDays,
          amountUsd: recurringOrSoftwareFee,
          ...(product.msrpSource !== null ? { sourceUrl: product.msrpSource.url } : {}),
        });
      }
    }
  }

  for (const rule of snapshot.softwareCompatibility) {
    const ageDays = checkAge(rule.source.checkedAt);
    if (ageDays > maxAgeDays) {
      stale.push({
        kind: "software_compatibility",
        slug: `${rule.launchMonitorSlug}->${rule.softwareSlug}`,
        label: `${rule.launchMonitorSlug} + ${rule.softwareSlug} (${rule.supportLevel})`,
        checkedAt: rule.source.checkedAt,
        ageDays,
        amountUsd: rule.requiredVendorAnnualUsd + rule.oneTimeUnlockUsd,
        sourceUrl: rule.source.url,
      });
    }
  }

  return stale.sort((a, b) => b.ageDays - a.ageDays || a.slug.localeCompare(b.slug));
}

/**
 * 为已入库型号增量补齐单项或多项带出处的参数。
 * 默认补齐全新参数或把 `not_disclosed` 升级为实有参数；已有确定值或 `conflicting` 参数仅在 `replace: true` 时覆盖。
 */
export function applyIncrementalFacts(
  target: DatabaseTarget,
  patches: readonly ProductFactsPatch[],
  options?: ApplyIncrementalFactsOptions,
): IncrementalFactsResult[] {
  const db = unwrapDatabase(target);
  const dryRun = options?.dryRun === true;
  const replace = options?.replace === true;

  const results: IncrementalFactsResult[] = [];

  for (const patch of patches) {
    try {
      for (const [paramKey, record] of Object.entries(patch.parameters)) {
        validateParameterRecord(paramKey, record);
      }

      const productRow = db.prepare("SELECT slug FROM products WHERE slug = ?").get(patch.slug) as
        { readonly slug: string } | undefined;

      if (productRow === undefined) {
        results.push({
          slug: patch.slug,
          added: [],
          replaced: [],
          skipped: [],
          error: `Product "${patch.slug}" does not exist in catalog`,
        });
        continue;
      }

      const existingRows = db
        .prepare("SELECT param_key, status, missing_reason FROM parameter_values WHERE product_slug = ?")
        .all(patch.slug) as {
        readonly param_key: string;
        readonly status: "present" | "missing";
        readonly missing_reason: MissingReason | null;
      }[];
      const existingByKey = new Map(existingRows.map((row) => [row.param_key, row]));

      const added: string[] = [];
      const replaced: string[] = [];
      const skipped: string[] = [];

      const applySinglePatch = () => {
        for (const [paramKey, record] of Object.entries(patch.parameters)) {
          const existing = existingByKey.get(paramKey);
          const canUpgradeUndisclosed =
            existing?.status === "missing" &&
            existing.missing_reason === "not_disclosed" &&
            record.status === "present";

          if (existing === undefined) {
            added.push(paramKey);
            if (!dryRun) {
              writeParameterRecordRow(db, patch.slug, paramKey, record);
            }
          } else if (replace || canUpgradeUndisclosed) {
            replaced.push(paramKey);
            if (!dryRun) {
              db.prepare("DELETE FROM parameter_values WHERE product_slug = ? AND param_key = ?").run(
                patch.slug,
                paramKey,
              );
              writeParameterRecordRow(db, patch.slug, paramKey, record);
            }
          } else {
            skipped.push(paramKey);
          }
        }

        if (!dryRun && patch.lastVerifiedAt !== undefined && (added.length > 0 || replaced.length > 0)) {
          db.prepare("UPDATE products SET last_verified_at = ? WHERE slug = ?").run(patch.lastVerifiedAt, patch.slug);
        }
      };

      if (dryRun) {
        applySinglePatch();
      } else {
        db.transaction(applySinglePatch)();
      }

      results.push({ slug: patch.slug, added, replaced, skipped });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({
        slug: patch.slug,
        added: [],
        replaced: [],
        skipped: [],
        error: message,
      });
    }
  }

  return results;
}

/**
 * 将种子包（品牌 + 产品 + 跨品类兼容规则）在单个原子事务中导入主库。
 */
export function importCatalogSeedBundle(
  target: DatabaseTarget,
  seed: SeedCatalogInput,
): {
  readonly brandsCount: number;
  readonly productsCount: number;
  readonly compatibilityCount: number;
} {
  const db = unwrapDatabase(target);
  const brands = seed.brands ?? [];
  const products = seed.products ?? [];
  const compatibility = seed.softwareCompatibility ?? [];

  const run = db.transaction(() => {
    const knownBrandSlugs = new Set<string>();
    for (const brand of brands) {
      upsertBrand(db, brand);
      knownBrandSlugs.add(brand.slug);
    }

    for (const product of products) {
      if (!knownBrandSlugs.has(product.brandSlug)) {
        const existingBrand = db.prepare("SELECT 1 FROM brands WHERE slug = ?").get(product.brandSlug) as
          { readonly 1: number } | undefined;
        if (existingBrand === undefined) {
          let fallbackOrigin = "https://golfsimwiki.com";
          if (product.msrpSource !== null) {
            try {
              fallbackOrigin = new URL(product.msrpSource.url).origin;
            } catch {
              fallbackOrigin = "https://golfsimwiki.com";
            }
          }
          upsertBrand(db, {
            slug: product.brandSlug,
            name: product.brandName,
            websiteUrl: fallbackOrigin,
          });
        }
        knownBrandSlugs.add(product.brandSlug);
      }
      upsertProduct(db, product);
    }

    for (const rule of compatibility) {
      upsertSoftwareCompatibility(db, rule);
    }
  });

  run();

  return {
    brandsCount: brands.length,
    productsCount: products.length,
    compatibilityCount: compatibility.length,
  };
}

class SqliteCatalogDatabaseHandle implements CatalogDatabase {
  private isClosed = false;

  constructor(
    public readonly sqlite: SqliteDatabase,
    public readonly dbPath: string,
  ) {}

  upsertBrand(brand: BrandRecord): void {
    this.ensureOpen();
    upsertBrand(this.sqlite, brand);
  }

  upsertProduct(product: CatalogProduct, imageBlobs?: readonly ProductImageUpload[]): void {
    this.ensureOpen();
    upsertProduct(this.sqlite, product, imageBlobs);
  }

  upsertSoftwareCompatibility(rule: SoftwareCompatibilityRule): void {
    this.ensureOpen();
    upsertSoftwareCompatibility(this.sqlite, rule);
  }

  removeProduct(slug: string): boolean {
    this.ensureOpen();
    return removeProduct(this.sqlite, slug);
  }

  getDatabaseStatusSummary(): DatabaseStatusSummary {
    this.ensureOpen();
    return getDatabaseStatusSummary(this.sqlite);
  }

  findStalePriceRecords(asOfIsoDate?: string, maxAgeDays?: number): StalePriceRecord[] {
    this.ensureOpen();
    return findStalePriceRecords(this.sqlite, asOfIsoDate, maxAgeDays);
  }

  applyIncrementalFacts(
    patches: readonly ProductFactsPatch[],
    options?: ApplyIncrementalFactsOptions,
  ): IncrementalFactsResult[] {
    this.ensureOpen();
    return applyIncrementalFacts(this.sqlite, patches, options);
  }

  readFullCatalogSnapshot(): CatalogDatabaseSnapshot {
    this.ensureOpen();
    return readFullCatalogSnapshot(this.sqlite);
  }

  importSeedBundle(seed: SeedCatalogInput): {
    readonly brandsCount: number;
    readonly productsCount: number;
    readonly compatibilityCount: number;
  } {
    this.ensureOpen();
    return importCatalogSeedBundle(this.sqlite, seed);
  }

  readImageBlob(sha256: string): StoredImageBlobRow | undefined {
    this.ensureOpen();
    return readImageBlobRow(this.sqlite, sha256);
  }

  readAllImageBlobs(): StoredImageBlobRow[] {
    this.ensureOpen();
    return readAllImageBlobRows(this.sqlite);
  }

  backup(destPath: string): Promise<string> {
    this.ensureOpen();
    return backupCatalogDatabase(this.sqlite, destPath, this.dbPath);
  }

  transaction<T>(fn: () => T): T {
    this.ensureOpen();
    return this.sqlite.transaction(fn)();
  }

  close(): void {
    if (this.isClosed) {
      return;
    }
    this.sqlite.close();
    this.isClosed = true;
  }

  private ensureOpen(): void {
    if (this.isClosed) {
      throw new Error("CatalogDatabase handle is already closed");
    }
  }
}

/**
 * 打开（若不存在则自动建目录初始化）SQLite 多品类主库，开启 WAL 与外键约束并完成表结构迁移。
 */
export function openCatalogDatabase(dbPath: string, options?: OpenCatalogDatabaseOptions): CatalogDatabase {
  const trimmed = dbPath.trim();
  if (trimmed.length === 0) {
    throw new Error("Database path must not be empty");
  }

  const readonlyMode = options?.readonly === true;
  const isMemory = trimmed === ":memory:";
  const resolvedPath = isMemory ? ":memory:" : resolve(trimmed);

  if (readonlyMode && !isMemory && !existsSync(resolvedPath)) {
    throw new Error(`Catalog database does not exist: ${resolvedPath}`);
  }

  if (!readonlyMode && !isMemory) {
    mkdirSync(dirname(resolvedPath), { recursive: true });
  }

  const sqlite = new Database(resolvedPath, {
    timeout: LOCK_TIMEOUT_MS,
    ...(readonlyMode ? { readonly: true, fileMustExist: true } : {}),
  });

  try {
    applyDatabasePragmas(sqlite, { readonly: readonlyMode });
    if (readonlyMode) {
      verifyDatabaseIntegrity(sqlite);
    } else {
      migrateDatabase(sqlite);
    }
    return new SqliteCatalogDatabaseHandle(sqlite, resolvedPath);
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
