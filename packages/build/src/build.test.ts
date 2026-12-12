import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STANDARD_PARAM_KEYS } from "@golfsim/catalog";
import type {
  BrandRecord,
  CatalogBundle,
  CatalogProduct,
  CategoryDefinition,
  SoftwareCompatibilityRule,
} from "@golfsim/catalog";
import { inspectImageBuffer, openCatalogDatabase } from "@golfsim/storage";
import {
  auditProductStructuredData,
  decodeHtmlEntities,
  escapeCsvCell,
  exportCatalogSiteAssets,
  generateOpenDataAndSeoFiles,
  submitIndexNowUrls,
  verifyStaticExportDir,
} from "./index.js";

const BRAND_FORESIGHT: BrandRecord = {
  slug: "foresight-sports",
  name: "Foresight Sports",
  country: "US",
  websiteUrl: "https://www.foresightsports.com",
};

const BRAND_GARMIN: BrandRecord = {
  slug: "garmin",
  name: "Garmin",
  country: "US",
  websiteUrl: "https://www.garmin.com",
};

const BRAND_GSPRO: BrandRecord = {
  slug: "gspro",
  name: "GSPro",
  country: "US",
  websiteUrl: "https://gsprogolf.com",
};

const LAUNCH_MONITOR_CATEGORY_DEF: CategoryDefinition = {
  id: "launch-monitor",
  name: "Launch Monitors",
  singularName: "Launch Monitor",
  pluralName: "Launch Monitors",
  routeSlug: "launch-monitors",
  description: "Photometric and radar indoor golf launch monitors.",
  groups: [{ key: "core", label: "Core" }],
  parameters: [
    {
      key: STANDARD_PARAM_KEYS.launchMonitor.trackingTech,
      label: "Tracking Technology",
      description: "Sensor technology.",
      group: "core",
      type: "enum",
      unit: null,
      options: ["photometric", "radar", "hybrid"],
    },
    {
      key: STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm,
      label: "Minimum Ceiling Height",
      description: "Minimum ceiling height.",
      group: "core",
      type: "number",
      unit: "mm",
    },
    {
      key: STANDARD_PARAM_KEYS.launchMonitor.spinRate,
      label: "Backspin",
      description: "Spin measurement.",
      group: "core",
      type: "boolean",
      unit: null,
      supportsMeasurementMethod: true,
    },
    {
      key: STANDARD_PARAM_KEYS.launchMonitor.faceAngle,
      label: "Club Face Angle",
      description: "Face angle.",
      group: "core",
      type: "boolean",
      unit: null,
      supportsMeasurementMethod: true,
    },
  ],
};

function sampleLaunchMonitor(overrides?: Partial<CatalogProduct>): CatalogProduct {
  return {
    slug: "foresight-gc3",
    category: "launch-monitor",
    brandSlug: "foresight-sports",
    brandName: "Foresight Sports",
    modelName: 'GC3 "Launch, Ball & Club" Edition, Pro',
    availability: "current",
    releaseYear: 2021,
    predecessorSlug: "foresight-gc2",
    msrpUsd: 6999,
    msrpSource: {
      url: "https://www.foresightsports.com/products/gc3-launch-monitor",
      kind: "official",
      checkedAt: "2026-12-01",
      excerpt: 'MSRP $6,999, "Fully Unlocked"\nIncludes FSX Play',
    },
    baseVendorAnnualUsd: 0,
    summaryFact: "Triscopic photometric monitor requiring 9' 0\" ceiling clearance.",
    lastVerifiedAt: "2026-12-01",
    images: [],
    parameters: {
      [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
        status: "present",
        value: "photometric",
        source: {
          url: "https://www.foresightsports.com/products/gc3-launch-monitor",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
        status: "present",
        value: 2743,
        rawText: "9 ft",
        source: {
          url: "https://www.foresightsports.com/products/gc3-launch-monitor",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.spinRate]: {
        status: "present",
        value: true,
        method: "measured",
        source: {
          url: "https://www.foresightsports.com/products/gc3-launch-monitor",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
      [STANDARD_PARAM_KEYS.launchMonitor.faceAngle]: {
        status: "present",
        value: true,
        method: "calculated",
        source: {
          url: "https://www.foresightsports.com/products/gc3-launch-monitor",
          kind: "official",
          checkedAt: "2026-12-01",
        },
      },
    },
    retailerListings: [
      {
        retailerId: "carls-place",
        url: "https://shop.carlofet.com/foresight-sports-gc3",
        label: 'Carl\'s Place, "Authorized Dealer"',
        checkedAt: "2026-12-01",
      },
    ],
    ...overrides,
  };
}

function sampleSoftware(): CatalogProduct {
  return {
    slug: "gspro",
    category: "software",
    brandSlug: "gspro",
    brandName: "GSPro",
    modelName: "GSPro",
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
    },
    retailerListings: [],
  };
}

const SAMPLE_COMPAT: SoftwareCompatibilityRule = {
  launchMonitorSlug: "foresight-gc3",
  softwareSlug: "gspro",
  supportLevel: "native",
  requiredVendorTierName: null,
  requiredVendorAnnualUsd: 0,
  oneTimeUnlockUsd: 0,
  note: "Fully unlocked GC3 connects natively with zero annual vendor fee.",
  source: {
    url: "https://www.foresightsports.com/products/gc3-launch-monitor",
    kind: "official",
    checkedAt: "2026-12-01",
  },
};

describe("@golfsim/build static asset export, GEO open data, and output verifier", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "golfsim-build-test-"));
  });

  afterEach(async () => {
    if (tempDir !== "") {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("exports Sharp WebP images in a single read transaction, cleans stale .webp files, and auto-builds summaryFact", async () => {
    const dbPath = join(tempDir, "workspace-data", "catalog.sqlite");
    const outCatalogPath = join(tempDir, "apps", "site", "src", "data", "catalog.json");
    const outImagesDir = join(tempDir, "apps", "site", "public", "catalog-images");
    const categoriesDir = join(tempDir, "content", "categories");
    await mkdir(categoriesDir, { recursive: true });
    await writeFile(
      join(categoriesDir, "launch-monitor.json"),
      JSON.stringify(LAUNCH_MONITOR_CATEGORY_DEF, null, 2),
      "utf8",
    );

    // Pre-populate outImagesDir with a stale .webp and a non-.webp .gitkeep file
    await mkdir(outImagesDir, { recursive: true });
    await writeFile(join(outImagesDir, `${"b".repeat(64)}.webp`), "stale", "utf8");
    await writeFile(join(outImagesDir, ".gitkeep"), "", "utf8");

    // 1. Seed-bundle fallback when dbPath does not exist yet (and product omits summaryFact)
    const seedPath = join(tempDir, "content", "seed", "seed-bundle.json");
    await mkdir(join(tempDir, "content", "seed"), { recursive: true });

    const { summaryFact: originalSummary, ...gc3WithoutSummary } = sampleLaunchMonitor();
    expect(originalSummary).toBeDefined();

    const seedPayload = {
      brands: [BRAND_FORESIGHT, BRAND_GSPRO],
      products: [
        {
          ...gc3WithoutSummary,
          images: [
            {
              sha256: "a".repeat(64),
              publicPath: `/catalog-images/${"a".repeat(64)}.webp`,
              width: 800,
              height: 600,
              alt: "Placeholder without binary",
              sourceUrl: "https://www.foresightsports.com/gc3.png",
            },
          ],
        },
        sampleSoftware(),
      ],
      softwareCompatibility: [SAMPLE_COMPAT],
    };
    await writeFile(seedPath, JSON.stringify(seedPayload, null, 2), "utf8");

    const fallbackExport = await exportCatalogSiteAssets({
      projectRoot: tempDir,
      dbPath,
      seedBundlePath: seedPath,
      contentDir: join(tempDir, "content"),
      outCatalogJsonPath: outCatalogPath,
      outImagesDir,
      generatedAt: "2026-12-07T00:00:00.000Z",
    });

    expect(fallbackExport.usedSeedFallback).toBe(true);
    expect(fallbackExport.exportedImagesCount).toBe(0);
    expect(fallbackExport.removedStaleImagesCount).toBe(1);
    expect(existsSync(join(outImagesDir, `${"b".repeat(64)}.webp`))).toBe(false);
    expect(existsSync(join(outImagesDir, ".gitkeep"))).toBe(true);

    const exportedGc3FromSeed = fallbackExport.bundle.products.find((p) => p.slug === "foresight-gc3");
    expect(exportedGc3FromSeed?.images).toEqual([]);
    expect(exportedGc3FromSeed?.summaryFact).toContain("Foresight Sports");
    expect(exportedGc3FromSeed?.summaryFact).toContain("Verified on 2026-12-01");

    // 2. Real SQLite database with binary PNG compressed to WebP via Sharp
    const largePng = await sharp({
      create: {
        width: 1400,
        height: 1000,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    })
      .png()
      .toBuffer();
    const inspected = await inspectImageBuffer(largePng);

    const catalog = openCatalogDatabase(dbPath);
    try {
      catalog.upsertBrand(BRAND_FORESIGHT);
      catalog.upsertBrand(BRAND_GSPRO);
      catalog.upsertProduct(gc3WithoutSummary, [
        {
          sha256: inspected.sha256,
          bytes: inspected.bytes,
          mimeType: inspected.mimeType,
          width: inspected.width,
          height: inspected.height,
          alt: "Foresight GC3 white studio background",
          sourceUrl: "https://www.foresightsports.com/images/gc3.png",
        },
      ]);
      catalog.upsertProduct(sampleSoftware());
      catalog.upsertSoftwareCompatibility(SAMPLE_COMPAT);
    } finally {
      catalog.close();
    }

    const dbExport = await exportCatalogSiteAssets({
      projectRoot: tempDir,
      dbPath,
      seedBundlePath: seedPath,
      contentDir: join(tempDir, "content"),
      outCatalogJsonPath: outCatalogPath,
      outImagesDir,
      maxImageDimension: 800,
    });

    expect(dbExport.usedSeedFallback).toBe(false);
    expect(dbExport.exportedImagesCount).toBe(1);

    const expectedWebpFile = join(outImagesDir, `${inspected.sha256}.webp`);
    expect(existsSync(expectedWebpFile)).toBe(true);
    const webpMeta = await sharp(await readFile(expectedWebpFile)).metadata();
    expect(webpMeta.format).toBe("webp");
    expect(webpMeta.width).toBe(800);

    const persistedBundle = JSON.parse(await readFile(outCatalogPath, "utf8")) as CatalogBundle;
    const gc3 = persistedBundle.products.find((p) => p.slug === "foresight-gc3");
    expect(gc3?.images[0]?.publicPath).toBe(`/catalog-images/${inspected.sha256}.webp`);
    expect(gc3?.summaryFact).toContain("official MSRP of $6,999");
  });

  it("defends against CSV formula injection, uses plural category slugs, and filters sitemap to actual indexable HTML & ingested VS pairs", async () => {
    expect(escapeCsvCell('GC3 "Pro", Edition\nLine2')).toBe('"GC3 ""Pro"", Edition\nLine2"');
    expect(escapeCsvCell("=cmd|' /C calc'!A0")).toBe("'=cmd|' /C calc'!A0");
    expect(escapeCsvCell("+/- 0.5 deg")).toBe("'+/- 0.5 deg");
    expect(escapeCsvCell("  @SUM(A1:A2)")).toBe("'  @SUM(A1:A2)");
    expect(escapeCsvCell("\t=1+1")).toBe('"\'	=1+1"');
    expect(escapeCsvCell(-42)).toBe("-42");

    const outDir = join(tempDir, "out");
    await mkdir(join(outDir, "calculator"), { recursive: true });
    await mkdir(join(outDir, "compare"), { recursive: true });
    await mkdir(join(outDir, "launch-monitors", "foresight-gc3"), { recursive: true });
    await mkdir(join(outDir, "vs", "foresight-gc3-vs-garmin-r50"), { recursive: true });
    await mkdir(join(outDir, "vs", "foresight-gc3-vs-unseeded-model"), { recursive: true });
    await mkdir(join(outDir, "guides", "low-ceiling-launch-monitors"), { recursive: true });

    await writeFile(join(outDir, "index.html"), "<!doctype html><html><body>Home</body></html>", "utf8");
    await writeFile(join(outDir, "calculator", "index.html"), "<!doctype html><html><body>Calc</body></html>", "utf8");
    // Reversed meta attributes: content before name="robots"
    await writeFile(
      join(outDir, "compare", "index.html"),
      '<!doctype html><html><head><meta content="follow, noindex" name="robots"></head><body>Compare</body></html>',
      "utf8",
    );
    await writeFile(
      join(outDir, "launch-monitors", "foresight-gc3", "index.html"),
      "<!doctype html><html><body>GC3</body></html>",
      "utf8",
    );
    await writeFile(
      join(outDir, "vs", "foresight-gc3-vs-garmin-r50", "index.html"),
      "<!doctype html><html><body>Active VS</body></html>",
      "utf8",
    );
    await writeFile(
      join(outDir, "vs", "foresight-gc3-vs-unseeded-model", "index.html"),
      "<!doctype html><html><body>Inactive VS</body></html>",
      "utf8",
    );
    await writeFile(
      join(outDir, "guides", "low-ceiling-launch-monitors", "index.html"),
      "<!doctype html><html><body>Guide</body></html>",
      "utf8",
    );

    const garminR50 = sampleLaunchMonitor({
      slug: "garmin-r50",
      brandSlug: "garmin",
      brandName: "Garmin",
      modelName: "Approach R50",
      msrpUsd: 4999,
      summaryFact: "+/- 0.5 degree launch accuracy",
    });

    const bundle: CatalogBundle = {
      generatedAt: "2026-12-07T06:00:00.000Z",
      brands: [BRAND_FORESIGHT, BRAND_GARMIN, BRAND_GSPRO],
      categories: [],
      products: [sampleLaunchMonitor(), garminR50, sampleSoftware()],
      softwareCompatibility: [SAMPLE_COMPAT],
      retailers: [],
      curatedVsPairs: [
        {
          slug: "foresight-gc3-vs-garmin-r50",
          category: "launch-monitor",
          productASlug: "foresight-gc3",
          productBSlug: "garmin-r50",
          headline: "GC3 vs Approach R50.",
        },
        {
          slug: "foresight-gc3-vs-unseeded-model",
          category: "launch-monitor",
          productASlug: "foresight-gc3",
          productBSlug: "unseeded-model",
          headline: "Should be excluded because unseeded-model is not in bundle.products.",
        },
      ],
      guides: [
        {
          slug: "low-ceiling-launch-monitors",
          title: "Best Launch Monitors for Low Basements",
          description: "Photometric units that fit under 9-foot ceilings.",
          category: "launch-monitor",
          filterPreset: { maxCeilingMm: 2743 },
        },
      ],
      hubs: [],
      spaceRequirementPages: [],
    };

    const result = await generateOpenDataAndSeoFiles({
      bundle,
      siteUrl: "https://golfsimwiki.com",
      outDir,
      previewMode: true,
      indexNowKey: "golfsim-indexnow-key-2026",
    });

    expect(result.sitemapUrlsCount).toBe(5);
    expect(result.indexNowKeyFile).toBe("golfsim-indexnow-key-2026.txt");
    expect(await readFile(join(outDir, "golfsim-indexnow-key-2026.txt"), "utf8")).toBe("golfsim-indexnow-key-2026\n");

    const llmsTxt = await readFile(join(outDir, "llms.txt"), "utf8");
    expect(llmsTxt).toContain("https://golfsimwiki.com/launch-monitors/");
    expect(llmsTxt).toContain("https://golfsimwiki.com/vs/foresight-gc3-vs-garmin-r50/");
    expect(llmsTxt).not.toContain("foresight-gc3-vs-unseeded-model");

    const productsCsv = await readFile(join(outDir, "data", "products.csv"), "utf8");
    expect(productsCsv).toContain("'+/- 0.5 degree launch accuracy");

    const sitemapXml = await readFile(join(outDir, "sitemap.xml"), "utf8");
    expect(sitemapXml).toContain("<loc>https://golfsimwiki.com/</loc>");
    expect(sitemapXml).toContain("<loc>https://golfsimwiki.com/calculator/</loc>");
    expect(sitemapXml).toContain(
      "<loc>https://golfsimwiki.com/launch-monitors/foresight-gc3/</loc>\n    <lastmod>2026-12-01</lastmod>",
    );
    expect(sitemapXml).toContain("<loc>https://golfsimwiki.com/vs/foresight-gc3-vs-garmin-r50/</loc>");
    expect(sitemapXml).toContain("<loc>https://golfsimwiki.com/guides/low-ceiling-launch-monitors/</loc>");
    // Excluded: noindex page, un-ingested VS model pair, and unexported /builder/
    expect(sitemapXml).not.toContain("/compare/");
    expect(sitemapXml).not.toContain("foresight-gc3-vs-unseeded-model");
    expect(sitemapXml).not.toContain("/builder/");

    // IndexNow payload submission helper posts structured JSON to IndexNow endpoint
    let capturedBody: Record<string, unknown> | undefined;
    const mockFetch: typeof fetch = (_input, init) => {
      const rawBody = typeof init?.body === "string" ? init.body : "{}";
      capturedBody = JSON.parse(rawBody) as Record<string, unknown>;
      return Promise.resolve(new Response(null, { status: 200 }));
    };
    const indexNowRes = await submitIndexNowUrls({
      siteUrl: "https://golfsimwiki.com",
      indexNowKey: "golfsim-indexnow-key-2026",
      urls: result.sitemapUrls,
      fetchImpl: mockFetch,
    });
    expect(indexNowRes.submitted).toBe(true);
    expect(indexNowRes.urlCount).toBe(5);
    expect(capturedBody?.["host"]).toBe("golfsimwiki.com");
    expect(capturedBody?.["keyLocation"]).toBe("https://golfsimwiki.com/golfsim-indexnow-key-2026.txt");

    // Running verifyStaticExportDir on this generated outDir must pass with 0 errors
    const verifyReport = await verifyStaticExportDir(outDir);
    expect(verifyReport.ok).toBe(true);
  });

  it("decodes numeric HTML entities before # stripping, separates route href vs asset src/srcset, blocks same-site http://, and audits sitemap <loc>", async () => {
    expect(decodeHtmlEntities("/guides/carl&#x27;s-place&#39;s-enclosure/")).toBe("/guides/carl's-place's-enclosure/");

    const outDir = join(tempDir, "site-out");
    await mkdir(join(outDir, "calculator"), { recursive: true });
    await mkdir(join(outDir, "guides", "carl's-enclosure"), { recursive: true });
    await mkdir(join(outDir, "catalog-images"), { recursive: true });

    await writeFile(join(outDir, "catalog-images", "hero.webp"), "webp-bytes", "utf8");
    await writeFile(
      join(outDir, "index.html"),
      [
        '<!doctype html><html lang="en"><body>',
        '<a href="https://GolfSimWiki.com/calculator/">Mixed-case same-origin route</a>',
        '<a href="/guides/carl&#x27;s-enclosure/">Hex entity apostrophe route</a>',
        '<img src="/catalog-images/hero.webp" srcset="/catalog-images/hero.webp 1x, /catalog-images/hero.webp 2x" alt="ok">',
        "</body></html>",
      ].join(""),
      "utf8",
    );
    await writeFile(
      join(outDir, "calculator", "index.html"),
      '<!doctype html><html lang="en"><body><a href="/">Home</a></body></html>',
      "utf8",
    );
    await writeFile(
      join(outDir, "guides", "carl's-enclosure", "index.html"),
      '<!doctype html><html lang="en"><body>Guide</body></html>',
      "utf8",
    );

    const bundle: CatalogBundle = {
      generatedAt: "2026-12-07T06:00:00.000Z",
      brands: [BRAND_FORESIGHT],
      categories: [],
      products: [sampleLaunchMonitor()],
      softwareCompatibility: [],
      retailers: [],
      curatedVsPairs: [],
      guides: [],
      hubs: [],
      spaceRequirementPages: [],
    };

    await generateOpenDataAndSeoFiles({
      bundle,
      siteUrl: "https://golfsimwiki.com",
      outDir,
    });

    const cleanReport = await verifyStaticExportDir(outDir);
    expect(cleanReport.ok).toBe(true);
    expect(cleanReport.errors).toHaveLength(0);

    // Inject:
    // 1. Asset src pointing to a route directory (/calculator/) instead of an exact asset file
    // 2. Broken srcset candidate (/catalog-images/missing-2x.webp)
    // 3. Insecure same-site http:// link (http://GolfSimWiki.com/calculator/)
    // 4. Dead sitemap <loc> pointing to unexported /missing-from-out/
    await writeFile(
      join(outDir, "calculator", "index.html"),
      [
        '<!doctype html><html lang="en"><body>',
        '<img src="/calculator/" alt="route-not-asset">',
        '<img src="/catalog-images/hero.webp" srcset="/catalog-images/hero.webp 1x, /catalog-images/missing-2x.webp 2x" alt="bad-srcset">',
        '<a href="http://GolfSimWiki.com/calculator/">Insecure same-site link</a>',
        "</body></html>",
      ].join(""),
      "utf8",
    );

    const existingSitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
    await writeFile(
      join(outDir, "sitemap.xml"),
      existingSitemap.replace(
        "</urlset>",
        "  <url><loc>https://golfsimwiki.com/missing-from-out/</loc></url>\n</urlset>",
      ),
      "utf8",
    );

    const brokenReport = await verifyStaticExportDir(outDir);
    expect(brokenReport.ok).toBe(false);
    expect(brokenReport.errors.map((e) => e.code)).toEqual(
      expect.arrayContaining(["SITEMAP_BROKEN_LOC", "BROKEN_INTERNAL_LINK", "INSECURE_INTERNAL_LINK"]),
    );
    expect(brokenReport.brokenLinks.map((b) => b.resolvedPath)).toEqual(
      expect.arrayContaining(["/missing-from-out/", "/calculator/", "/catalog-images/missing-2x.webp", "/calculator/"]),
    );
  });

  it("flags Product JSON-LD without offers or with a $0 price so GSC product snippet errors fail the build", async () => {
    const jsonLd = (data: unknown) => `<script type="application/ld+json">${JSON.stringify(data)}</script>`;
    const breadcrumb = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [] };
    const product = (name: string, offers?: unknown) => ({
      "@context": "https://schema.org",
      "@type": "Product",
      name,
      ...(offers === undefined ? {} : { offers }),
    });

    expect(
      auditProductStructuredData(
        jsonLd(product("Optoma ZH450ST", { "@type": "Offer", price: 1999, priceCurrency: "USD" })) + jsonLd(breadcrumb),
      ),
    ).toEqual([]);
    expect(auditProductStructuredData(jsonLd(breadcrumb))).toEqual([]);
    expect(auditProductStructuredData(jsonLd(product("Optoma ZW350ST")))).toEqual([
      'Product "Optoma ZW350ST" has no offers',
    ]);
    expect(
      auditProductStructuredData(jsonLd(product("Uneekor VIEW", { "@type": "Offer", price: 0, priceCurrency: "USD" }))),
    ).toEqual(['Product "Uneekor VIEW" has no offer with a positive price and priceCurrency']);
    expect(auditProductStructuredData('<script type="application/ld+json">{oops</script>')).toEqual([
      "JSON-LD block is not valid JSON",
    ]);

    const outDir = join(tempDir, "jsonld-out");
    await mkdir(join(outDir, "projectors", "optoma-zw350st"), { recursive: true });
    await writeFile(join(outDir, "index.html"), `<!doctype html><html><body>${jsonLd(breadcrumb)}</body></html>`);
    await writeFile(
      join(outDir, "projectors", "optoma-zw350st", "index.html"),
      `<!doctype html><html><body>${jsonLd(product("Optoma ZW350ST"))}</body></html>`,
    );

    const report = await verifyStaticExportDir(outDir, { requiredFiles: [] });
    expect(report.ok).toBe(false);
    expect(report.errors).toEqual([
      expect.objectContaining({ code: "INVALID_STRUCTURED_DATA", filePath: "projectors/optoma-zw350st/index.html" }),
    ]);
  });
});
