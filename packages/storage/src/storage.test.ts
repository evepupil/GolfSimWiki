import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STANDARD_PARAM_KEYS } from "@golfsim/catalog";
import type { BrandRecord, CatalogProduct, SoftwareCompatibilityRule } from "@golfsim/catalog";
import {
  inspectImageBuffer,
  inspectImageFile,
  openCatalogDatabase,
  upsertImageBlobRow,
  type ProductImageUpload,
} from "./index.js";

const SAMPLE_BRAND_BUSHNELL: BrandRecord = {
  slug: "bushnell",
  name: "Bushnell Golf",
  country: "US",
  websiteUrl: "https://www.bushnellgolf.com",
};

const SAMPLE_BRAND_GSPRO: BrandRecord = {
  slug: "gspro",
  name: "GSPro",
  country: "US",
  websiteUrl: "https://gsprogolf.com",
};

function createLaunchMonitorProduct(overrides?: Partial<CatalogProduct>): CatalogProduct {
  return {
    slug: "bushnell-launch-pro",
    category: "launch-monitor",
    brandSlug: "bushnell",
    brandName: "Bushnell Golf",
    modelName: "Launch Pro",
    availability: "current",
    releaseYear: 2021,
    predecessorSlug: null,
    msrpUsd: 1999,
    msrpSource: {
      url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
      kind: "official",
      checkedAt: "2026-12-01",
      excerpt: "$1,999.99 Ball Data Only",
    },
    baseVendorAnnualUsd: 0,
    summaryFact: "Photometric floor-standing launch monitor verified on 2026-12-01.",
    lastVerifiedAt: "2026-12-01",
    images: [],
    parameters: {
      [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
        status: "present",
        value: "photometric",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.placement]: {
        status: "present",
        value: "side_floor",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm]: {
        status: "present",
        value: 3048,
        rawText: "10 ft",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "manual",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: {
        status: "present",
        value: 4267,
        rawText: "14 ft",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "manual",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
        status: "present",
        value: 2743,
        rawText: "9 ft",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "manual",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.spinRate]: {
        status: "present",
        value: true,
        method: "measured",
        source: {
          url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.batteryHours]: {
        status: "missing",
        reason: "conflicting",
        note: "Manual states 5-7 hours while spec sheet states up to 8 hours.",
        sources: [
          {
            url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
            kind: "official",
            checkedAt: "2026-12-01",
            excerpt: "Up to 8 hours",
          },
          {
            url: "https://www.bushnellgolf.com/manuals/launch-pro.pdf",
            kind: "manual",
            checkedAt: "2026-12-01",
            excerpt: "5 to 7 hours battery life",
          },
        ],
      },
    },
    retailerListings: [
      {
        retailerId: "shop-indoor-golf",
        url: "https://shopindoorgolf.com/products/bushnell-launch-pro",
        label: "Shop Indoor Golf",
        checkedAt: "2026-12-01",
      },
    ],
    ...overrides,
  };
}

function createSoftwareProduct(overrides?: Partial<CatalogProduct>): CatalogProduct {
  return {
    slug: "gspro",
    category: "software",
    brandSlug: "gspro",
    brandName: "GSPro",
    modelName: "GSPro Golf Simulator Software",
    availability: "current",
    releaseYear: 2021,
    predecessorSlug: null,
    msrpUsd: null,
    msrpSource: null,
    baseVendorAnnualUsd: 0,
    softwareBillingMode: "annual",
    softwareAnnualUsd: 250,
    softwareLifetimeUsd: null,
    lastVerifiedAt: "2026-12-01",
    images: [],
    parameters: {
      [STANDARD_PARAM_KEYS.software.supportedPlatforms]: {
        status: "present",
        value: ["windows_pc"],
        source: {
          url: "https://gsprogolf.com",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.software.courseCount]: {
        status: "missing",
        reason: "not_disclosed",
      },
    },
    retailerListings: [],
    ...overrides,
  };
}

async function createSampleImageUpload(color: { r: number; g: number; b: number }): Promise<ProductImageUpload> {
  const pngBuffer = await sharp({
    create: {
      width: 320,
      height: 240,
      channels: 3,
      background: color,
    },
  })
    .png()
    .toBuffer();

  const inspected = await inspectImageBuffer(pngBuffer);
  return {
    sha256: inspected.sha256,
    bytes: inspected.bytes,
    mimeType: inspected.mimeType,
    width: inspected.width,
    height: inspected.height,
    alt: "Bushnell Launch Pro front studio view",
    sourceUrl: "https://www.bushnellgolf.com/images/launch-pro.png",
  };
}

describe("@golfsim/storage SQLite catalog repository", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "golfsim-storage-test-"));
  });

  afterEach(async () => {
    if (tempDir !== "") {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("enables WAL and foreign keys, supports idempotent product upserts and SHA-256 image deduplication", async () => {
    const dbPath = join(tempDir, "catalog.sqlite");
    const catalog = openCatalogDatabase(dbPath);
    try {
      const journalMode = catalog.sqlite.pragma("journal_mode", { simple: true }) as string;
      const foreignKeys = catalog.sqlite.pragma("foreign_keys", { simple: true }) as number;
      expect(journalMode.toLowerCase()).toBe("wal");
      expect(foreignKeys).toBe(1);

      catalog.upsertBrand(SAMPLE_BRAND_BUSHNELL);
      const img = await createSampleImageUpload({ r: 245, g: 245, b: 245 });
      catalog.upsertProduct(createLaunchMonitorProduct(), [img]);

      catalog.upsertProduct(
        createLaunchMonitorProduct({
          slug: "bushnell-lpi",
          modelName: "LPi",
          msrpUsd: 2799,
          predecessorSlug: "bushnell-launch-pro",
        }),
        [img],
      );

      expect(catalog.readAllImageBlobs()).toHaveLength(1);

      catalog.upsertProduct(
        createLaunchMonitorProduct({
          msrpUsd: 2499,
          retailerListings: [
            {
              retailerId: "playbetter",
              url: "https://www.playbetter.com/products/bushnell-launch-pro",
              checkedAt: "2026-12-05",
            },
          ],
          images: [
            {
              sha256: img.sha256,
              publicPath: `/catalog-images/${img.sha256}.webp`,
              width: img.width,
              height: img.height,
              alt: img.alt,
              sourceUrl: img.sourceUrl,
            },
          ],
        }),
      );

      const snapshot = catalog.readFullCatalogSnapshot();
      expect(snapshot.products).toHaveLength(2);
      const updated = snapshot.products.find((p) => p.slug === "bushnell-launch-pro");
      expect(updated?.msrpUsd).toBe(2499);
      expect(updated?.retailerListings).toHaveLength(1);
      expect(updated?.retailerListings[0]?.retailerId).toBe("playbetter");
      expect(updated?.images).toHaveLength(1);
      expect(updated?.parameters[STANDARD_PARAM_KEYS.launchMonitor.batteryHours]).toMatchObject({
        status: "missing",
        reason: "conflicting",
      });
    } finally {
      catalog.close();
    }
  });

  it("rolls back the entire product transaction when any parameter or URL check fails mid-upsert", () => {
    const dbPath = join(tempDir, "rollback.sqlite");
    const catalog = openCatalogDatabase(dbPath);
    try {
      catalog.upsertBrand(SAMPLE_BRAND_BUSHNELL);
      const validV1 = createLaunchMonitorProduct({ msrpUsd: 1999 });
      catalog.upsertProduct(validV1);

      const invalidV2 = createLaunchMonitorProduct({
        msrpUsd: 9999,
        parameters: {
          ...validV1.parameters,
          [STANDARD_PARAM_KEYS.launchMonitor.weightG]: {
            status: "present",
            value: 2300,
            source: {
              url: "http://insecure.example.com/spec",
              kind: "official",
              checkedAt: "2026-12-06",
            },
          },
        },
        retailerListings: [],
      });

      expect(() => {
        catalog.upsertProduct(invalidV2);
      }).toThrow(/https:\/\//);

      const snapshot = catalog.readFullCatalogSnapshot();
      expect(snapshot.products).toHaveLength(1);
      const survived = snapshot.products[0];
      expect(survived?.msrpUsd).toBe(1999);
      expect(survived?.retailerListings).toHaveLength(1);
      expect(survived?.parameters[STANDARD_PARAM_KEYS.launchMonitor.weightG]).toBeUndefined();
    } finally {
      catalog.close();
    }
  });

  it("reads and writes cross-category software compatibility rules, cleans up on category change, and cascades on removal", () => {
    const dbPath = join(tempDir, "compat.sqlite");
    const catalog = openCatalogDatabase(dbPath);
    try {
      catalog.upsertBrand(SAMPLE_BRAND_BUSHNELL);
      catalog.upsertBrand(SAMPLE_BRAND_GSPRO);
      catalog.upsertProduct(createLaunchMonitorProduct());
      catalog.upsertProduct(createSoftwareProduct());

      const rule: SoftwareCompatibilityRule = {
        launchMonitorSlug: "bushnell-launch-pro",
        softwareSlug: "gspro",
        supportLevel: "official_bridge",
        requiredVendorTierName: "Foresight Gold Subscription",
        requiredVendorAnnualUsd: 499,
        oneTimeUnlockUsd: 0,
        note: "Requires active Gold tier for official GSPro connector.",
        source: {
          url: "https://www.bushnellgolf.com/subscriptions",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      };

      catalog.upsertSoftwareCompatibility(rule);

      expect(() => {
        catalog.upsertSoftwareCompatibility({
          ...rule,
          softwareSlug: "non-existent-sim",
        });
      }).toThrow(/does not exist/);

      const status = catalog.getDatabaseStatusSummary();
      expect(status.totalBrands).toBe(2);
      expect(status.totalProducts).toBe(2);
      expect(status.totalSoftwareCompatibilityRules).toBe(1);
      expect(status.byCategory).toHaveLength(6);

      const dryRunPatch = catalog.applyIncrementalFacts(
        [
          {
            slug: "gspro",
            parameters: {
              [STANDARD_PARAM_KEYS.software.courseCount]: {
                status: "present",
                value: 1500,
                source: {
                  url: "https://gsprogolf.com/courses",
                  kind: "official",
                  checkedAt: "2026-12-05",
                },
              },
            },
          },
        ],
        { dryRun: true },
      );
      expect(dryRunPatch[0]?.replaced).toEqual([STANDARD_PARAM_KEYS.software.courseCount]);

      catalog.applyIncrementalFacts([
        {
          slug: "gspro",
          parameters: {
            [STANDARD_PARAM_KEYS.software.courseCount]: {
              status: "present",
              value: 1500,
              source: {
                url: "https://gsprogolf.com/courses",
                kind: "official",
                checkedAt: "2026-12-05",
              },
            },
          },
        },
      ]);
      expect(catalog.getDatabaseStatusSummary().missingKeyParamsProducts).toHaveLength(0);

      // Re-upserting bushnell-launch-pro with a different category must purge orphan software_compatibility rows
      catalog.upsertProduct(
        createLaunchMonitorProduct({
          category: "accessory",
          parameters: {
            [STANDARD_PARAM_KEYS.accessory.accessoryKind]: {
              status: "present",
              value: "projector_mount",
              source: {
                url: "https://www.bushnellgolf.com/products/mount",
                kind: "official",
                checkedAt: "2026-12-06",
              },
            },
          },
        }),
      );
      expect(catalog.readFullCatalogSnapshot().softwareCompatibility).toHaveLength(0);

      // Restore as launch-monitor, re-add compatibility, and verify removeProduct cascades cleanly
      catalog.upsertProduct(createLaunchMonitorProduct());
      catalog.upsertSoftwareCompatibility(rule);
      expect(catalog.readFullCatalogSnapshot().softwareCompatibility).toHaveLength(1);

      expect(catalog.removeProduct("bushnell-launch-pro")).toBe(true);
      expect(catalog.readFullCatalogSnapshot().softwareCompatibility).toHaveLength(0);
    } finally {
      catalog.close();
    }
  });

  it("blocks relative and absolute image sandbox escapes and enforces lowercase SHA-256 hex digest integrity", async () => {
    const sandboxDir = join(tempDir, "inbox", "product-a");
    await mkdir(sandboxDir, { recursive: true });

    const imgUpload = await createSampleImageUpload({ r: 100, g: 140, b: 100 });
    const insidePath = join(sandboxDir, "hero.png");
    const outsidePath = join(tempDir, "outside-secret.png");
    await writeFile(insidePath, imgUpload.bytes);
    await writeFile(outsidePath, imgUpload.bytes);

    // Valid inside path succeeds
    const validInspected = await inspectImageFile("hero.png", sandboxDir);
    expect(validInspected.sha256).toBe(imgUpload.sha256);

    // Relative path traversal outside baseDirectory is blocked
    await expect(inspectImageFile("../../outside-secret.png", sandboxDir)).rejects.toThrow(/escapes base directory/);

    // Absolute path outside baseDirectory is ALSO blocked when baseDirectory is supplied
    await expect(inspectImageFile(outsidePath, sandboxDir)).rejects.toThrow(/escapes base directory/);

    // Enforce lowercase 64-hex SHA-256 and exact content hash match in upsertImageBlobRow
    const catalog = openCatalogDatabase(":memory:");
    try {
      expect(() => {
        upsertImageBlobRow(catalog.sqlite, {
          sha256: imgUpload.sha256.toUpperCase(),
          bytes: imgUpload.bytes,
          mimeType: imgUpload.mimeType,
          width: imgUpload.width,
          height: imgUpload.height,
        });
      }).toThrow(/\[0-9a-f\]\{64\}/);

      expect(() => {
        upsertImageBlobRow(catalog.sqlite, {
          sha256: "0".repeat(64),
          bytes: imgUpload.bytes,
          mimeType: imgUpload.mimeType,
          width: imgUpload.width,
          height: imgUpload.height,
        });
      }).toThrow(/mismatch/);
    } finally {
      catalog.close();
    }
  });

  it("creates verified online backups that restore cleanly and detects stale MSRP and subscription records", async () => {
    const dbPath = join(tempDir, "primary.sqlite");
    const backupPath = join(tempDir, "backups", "catalog-backup.sqlite");
    const catalog = openCatalogDatabase(dbPath);
    try {
      catalog.upsertBrand(SAMPLE_BRAND_BUSHNELL);
      catalog.upsertBrand(SAMPLE_BRAND_GSPRO);
      catalog.upsertProduct(
        createLaunchMonitorProduct({
          msrpSource: {
            url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
            kind: "official",
            checkedAt: "2026-09-15",
          },
          lastVerifiedAt: "2026-09-15",
        }),
      );
      catalog.upsertProduct(
        createSoftwareProduct({
          lastVerifiedAt: "2026-10-01",
        }),
      );
      catalog.upsertSoftwareCompatibility({
        launchMonitorSlug: "bushnell-launch-pro",
        softwareSlug: "gspro",
        supportLevel: "official_bridge",
        requiredVendorTierName: "Gold",
        requiredVendorAnnualUsd: 499,
        oneTimeUnlockUsd: 0,
        source: {
          url: "https://www.bushnellgolf.com/subscriptions",
          kind: "official",
          checkedAt: "2026-12-02",
        },
      });

      const stale = catalog.findStalePriceRecords("2026-12-07", 30);
      expect(stale.map((item) => `${item.kind}:${item.slug}`)).toEqual([
        "msrp:bushnell-launch-pro",
        "subscription:gspro",
      ]);
      expect(stale[0]?.ageDays).toBeGreaterThan(30);

      const savedBackup = await catalog.backup(backupPath);
      expect(savedBackup).toBe(backupPath);
    } finally {
      catalog.close();
    }

    const restored = openCatalogDatabase(backupPath, { readonly: true });
    try {
      const snapshot = restored.readFullCatalogSnapshot();
      expect(snapshot.brands).toHaveLength(2);
      expect(snapshot.products).toHaveLength(2);
      expect(snapshot.softwareCompatibility).toHaveLength(1);
    } finally {
      restored.close();
    }
  });
});
