import type DatabaseConstructor from "better-sqlite3";
import { CATEGORY_IDS } from "@golfsim/catalog";

export type SqliteDatabase = DatabaseConstructor.Database;

export const SCHEMA_VERSION = 1;
export const APPLICATION_ID = 1_196_644_171; // "GSWK"

const CATEGORY_LIST_SQL = CATEGORY_IDS.map((id) => `'${id}'`).join(", ");

const SCHEMA_V1_SQL = `
  CREATE TABLE IF NOT EXISTS schema_metadata (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    schema_version INTEGER NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS brands (
    slug TEXT PRIMARY KEY CHECK (length(trim(slug)) > 0),
    name TEXT NOT NULL CHECK (length(trim(name)) > 0),
    country TEXT,
    website_url TEXT NOT NULL CHECK (website_url LIKE 'https://%')
  );

  CREATE TABLE IF NOT EXISTS products (
    slug TEXT PRIMARY KEY CHECK (length(trim(slug)) > 0),
    category TEXT NOT NULL CHECK (category IN (${CATEGORY_LIST_SQL})),
    brand_slug TEXT NOT NULL REFERENCES brands(slug) ON UPDATE CASCADE,
    brand_name TEXT NOT NULL CHECK (length(trim(brand_name)) > 0),
    model_name TEXT NOT NULL CHECK (length(trim(model_name)) > 0),
    availability TEXT NOT NULL CHECK (availability IN ('current', 'discontinued', 'upcoming')),
    release_year INTEGER CHECK (release_year IS NULL OR (release_year >= 1990 AND release_year <= 2100)),
    predecessor_slug TEXT,
    msrp_usd REAL CHECK (msrp_usd IS NULL OR msrp_usd >= 0),
    msrp_source_url TEXT CHECK (msrp_source_url IS NULL OR msrp_source_url LIKE 'https://%'),
    msrp_source_kind TEXT CHECK (msrp_source_kind IS NULL OR msrp_source_kind IN ('official', 'manual', 'retailer', 'review')),
    msrp_source_checked_at TEXT,
    msrp_source_excerpt TEXT,
    base_vendor_annual_usd REAL NOT NULL DEFAULT 0 CHECK (base_vendor_annual_usd >= 0),
    software_billing_mode TEXT CHECK (software_billing_mode IS NULL OR software_billing_mode IN ('free', 'annual', 'one_time', 'hybrid')),
    software_annual_usd REAL CHECK (software_annual_usd IS NULL OR software_annual_usd >= 0),
    software_lifetime_usd REAL CHECK (software_lifetime_usd IS NULL OR software_lifetime_usd >= 0),
    summary_fact TEXT,
    last_verified_at TEXT NOT NULL CHECK (length(trim(last_verified_at)) >= 10),
    CHECK (
      msrp_usd IS NULL
      OR (msrp_source_url IS NOT NULL AND msrp_source_kind IS NOT NULL AND msrp_source_checked_at IS NOT NULL)
    )
  );

  CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
  CREATE INDEX IF NOT EXISTS idx_products_brand_slug ON products(brand_slug);

  CREATE TABLE IF NOT EXISTS parameter_values (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    param_key TEXT NOT NULL CHECK (length(trim(param_key)) > 0),
    status TEXT NOT NULL CHECK (status IN ('present', 'missing')),
    value_json TEXT,
    raw_text TEXT,
    method TEXT CHECK (method IS NULL OR method IN ('measured', 'calculated', 'unsupported')),
    source_url TEXT CHECK (source_url IS NULL OR source_url LIKE 'https://%'),
    source_kind TEXT CHECK (source_kind IS NULL OR source_kind IN ('official', 'manual', 'retailer', 'review')),
    source_checked_at TEXT,
    source_excerpt TEXT,
    missing_reason TEXT CHECK (missing_reason IS NULL OR missing_reason IN ('not_disclosed', 'conflicting', 'not_applicable')),
    missing_note TEXT,
    conflict_sources_json TEXT,
    PRIMARY KEY (product_slug, param_key),
    CHECK (
      (
        status = 'present'
        AND value_json IS NOT NULL
        AND source_url IS NOT NULL
        AND source_kind IS NOT NULL
        AND source_checked_at IS NOT NULL
        AND missing_reason IS NULL
      )
      OR (
        status = 'missing'
        AND value_json IS NULL
        AND method IS NULL
        AND missing_reason IS NOT NULL
      )
    )
  );

  CREATE INDEX IF NOT EXISTS idx_parameter_values_key ON parameter_values(param_key);

  CREATE TABLE IF NOT EXISTS image_blobs (
    sha256 TEXT PRIMARY KEY CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    bytes BLOB NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0)
  );

  CREATE TABLE IF NOT EXISTS product_images (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    sha256 TEXT NOT NULL CHECK (length(sha256) = 64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
    public_path TEXT NOT NULL CHECK (length(trim(public_path)) > 0),
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    alt TEXT NOT NULL,
    source_url TEXT NOT NULL CHECK (source_url LIKE 'https://%'),
    PRIMARY KEY (product_slug, ordinal)
  );

  CREATE INDEX IF NOT EXISTS idx_product_images_sha256 ON product_images(sha256);

  CREATE TABLE IF NOT EXISTS retailer_listings (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal >= 0),
    retailer_id TEXT NOT NULL CHECK (length(trim(retailer_id)) > 0),
    url TEXT NOT NULL CHECK (url LIKE 'https://%'),
    label TEXT,
    checked_at TEXT NOT NULL CHECK (length(trim(checked_at)) >= 10),
    PRIMARY KEY (product_slug, ordinal)
  );

  CREATE TABLE IF NOT EXISTS software_compatibility (
    launch_monitor_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    software_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    support_level TEXT NOT NULL CHECK (support_level IN ('native', 'official_bridge', 'unsupported')),
    required_vendor_tier_name TEXT,
    required_vendor_annual_usd REAL NOT NULL DEFAULT 0 CHECK (required_vendor_annual_usd >= 0),
    one_time_unlock_usd REAL NOT NULL DEFAULT 0 CHECK (one_time_unlock_usd >= 0),
    note TEXT,
    source_url TEXT NOT NULL CHECK (source_url LIKE 'https://%'),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('official', 'manual', 'retailer', 'review')),
    source_checked_at TEXT NOT NULL CHECK (length(trim(source_checked_at)) >= 10),
    source_excerpt TEXT,
    PRIMARY KEY (launch_monitor_slug, software_slug)
  );
`;

const REQUIRED_TABLES = [
  "schema_metadata",
  "brands",
  "products",
  "parameter_values",
  "image_blobs",
  "product_images",
  "retailer_listings",
  "software_compatibility",
] as const;

export interface ConfigurePragmasOptions {
  readonly readonly?: boolean;
}

/**
 * 开启 WAL 日志模式与外键强约束。
 */
export function applyDatabasePragmas(db: SqliteDatabase, options?: ConfigurePragmasOptions): void {
  const readonlyMode = options?.readonly === true;
  if (!readonlyMode) {
    db.pragma("journal_mode = WAL");
  }
  db.pragma("foreign_keys = ON");
  if (readonlyMode) {
    db.pragma("query_only = ON");
  }

  const fkRow = db.prepare("PRAGMA foreign_keys").get() as { readonly foreign_keys: number } | undefined;
  if (fkRow?.foreign_keys !== 1) {
    throw new Error("Failed to enable SQLite foreign_keys enforcement");
  }
}

/**
 * 创建或升级多品类主库表结构。
 */
export function migrateDatabase(db: SqliteDatabase): void {
  const currentVersionRow = db.prepare("PRAGMA user_version").get() as { readonly user_version: number } | undefined;
  const currentVersion = currentVersionRow?.user_version ?? 0;

  if (currentVersion > SCHEMA_VERSION) {
    throw new Error(
      `Database user_version (${String(currentVersion)}) is newer than supported version (${String(SCHEMA_VERSION)})`,
    );
  }

  const runMigration = db.transaction(() => {
    db.exec(SCHEMA_V1_SQL);
    const nowIso = new Date().toISOString();
    db.prepare(
      `INSERT INTO schema_metadata (singleton, schema_version, updated_at)
       VALUES (1, ?, ?)
       ON CONFLICT(singleton) DO UPDATE SET
         schema_version = excluded.schema_version,
         updated_at = excluded.updated_at`,
    ).run(SCHEMA_VERSION, nowIso);
    db.pragma(`application_id = ${String(APPLICATION_ID)}`);
    db.pragma(`user_version = ${String(SCHEMA_VERSION)}`);
  });

  runMigration();
  verifyDatabaseIntegrity(db);
}

/**
 * 核验数据库结构完整性与外键一致性。
 */
export function verifyDatabaseIntegrity(db: SqliteDatabase): void {
  const appIdRow = db.prepare("PRAGMA application_id").get() as { readonly application_id: number } | undefined;
  if (appIdRow?.application_id !== APPLICATION_ID) {
    throw new Error("Database has an unexpected SQLite application_id");
  }

  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as {
    readonly name: string;
  }[];
  const existingNames = new Set(tables.map((row) => row.name));
  for (const table of REQUIRED_TABLES) {
    if (!existingNames.has(table)) {
      throw new Error(`Database is missing required table: ${table}`);
    }
  }

  const integrityRows = db.prepare("PRAGMA integrity_check").all() as { readonly integrity_check: string }[];
  if (integrityRows.length !== 1 || integrityRows[0]?.integrity_check !== "ok") {
    throw new Error("SQLite database failed integrity_check");
  }

  const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
  if (fkViolations.length > 0) {
    throw new Error(`SQLite database contains ${String(fkViolations.length)} foreign key violation(s)`);
  }
}
