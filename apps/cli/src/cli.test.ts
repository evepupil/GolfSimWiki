import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { STANDARD_PARAM_KEYS } from "@golfsim/catalog";
import type { CategoryDefinition } from "@golfsim/catalog";
import { openCatalogDatabase, type DatabaseStatusSummary } from "@golfsim/storage";
import { runCli, type CliIoOptions } from "./main.js";
import { buildDeployWranglerConfig } from "./commands/deploy.js";
import { loadProjectEnv, parseDotEnvText } from "./env-loader.js";
import { parseCliArgs } from "./types.js";

interface CapturedRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function execTestCli(argv: readonly string[], baseIo: CliIoOptions): Promise<CapturedRun> {
  let outBuf = "";
  let errBuf = "";
  const code = await runCli(argv, {
    ...baseIo,
    stdout: (text) => {
      outBuf += text;
    },
    stderr: (text) => {
      errBuf += text;
    },
  });
  return { code, stdout: outBuf, stderr: errBuf };
}

const ENCLOSURE_CATEGORY_DEF: CategoryDefinition = {
  id: "enclosure",
  name: "Enclosures",
  singularName: "Enclosure",
  pluralName: "Enclosures",
  routeSlug: "enclosures",
  description: "Impact screens and enclosures.",
  groups: [{ key: "dimensions", label: "Dimensions" }],
  parameters: [
    {
      key: STANDARD_PARAM_KEYS.enclosure.outerWidthMm,
      label: "Outer Width",
      description: "Total outer frame width.",
      group: "dimensions",
      type: "number",
      unit: "mm",
    },
    {
      key: STANDARD_PARAM_KEYS.enclosure.viewableWidthMm,
      label: "Viewable Width",
      description: "Viewable screen width.",
      group: "dimensions",
      type: "number",
      unit: "mm",
    },
  ],
};

describe("parseCliArgs deploy flags", () => {
  it("defaults IndexNow to new + updated URLs and accepts --indexnow-new-only", () => {
    expect(parseCliArgs(["deploy", "--confirm"]).indexNowNewOnly).toBe(false);
    const parsed = parseCliArgs(["deploy", "--confirm", "--indexnow-new-only"]);
    expect(parsed.indexNowNewOnly).toBe(true);
    expect(parsed.confirm).toBe(true);
  });
});

describe("@golfsim/cli end-to-end subcommands", () => {
  let tempRoot = "";
  let baseIo: CliIoOptions;

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), "golfsim-cli-test-"));
    baseIo = {
      cwd: tempRoot,
      dbPath: join(tempRoot, "workspace-data", "catalog.sqlite"),
      backupDir: join(tempRoot, "workspace-data", "backups"),
      seedBundlePath: join(tempRoot, "content", "seed", "seed-bundle.json"),
      contentDir: join(tempRoot, "content"),
      outCatalogJsonPath: join(tempRoot, "apps", "site", "src", "data", "catalog.json"),
      outImagesDir: join(tempRoot, "apps", "site", "public", "catalog-images"),
      siteOutDir: join(tempRoot, "apps", "site", "out"),
      siteUrl: "https://golfsimwiki.com",
      nowIsoDate: "2026-12-07",
      allowLiveDeploy: false,
    };

    await mkdir(join(tempRoot, "content", "seed"), { recursive: true });
    const seedBundle = {
      brands: [
        {
          slug: "garmin",
          name: "Garmin",
          country: "US",
          websiteUrl: "https://www.garmin.com",
        },
        {
          slug: "gspro",
          name: "GSPro",
          country: "US",
          websiteUrl: "https://gsprogolf.com",
        },
      ],
      products: [
        {
          slug: "garmin-approach-r50",
          category: "launch-monitor",
          brandSlug: "garmin",
          brandName: "Garmin",
          modelName: "Approach R50",
          availability: "current",
          releaseYear: 2024,
          predecessorSlug: "garmin-approach-r10",
          msrpUsd: 4999,
          msrpSource: {
            url: "https://www.garmin.com/en-US/p/1226074",
            kind: "official",
            checkedAt: "2026-10-01",
            excerpt: "$4,999.99 USD",
          },
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-10-01",
          images: [],
          parameters: {
            [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
              status: "present",
              value: "photometric",
              source: {
                url: "https://www.garmin.com/en-US/p/1226074",
                kind: "official",
                checkedAt: "2026-10-01",
              },
            },
            [STANDARD_PARAM_KEYS.launchMonitor.placement]: {
              status: "present",
              value: "side_floor",
              source: {
                url: "https://www.garmin.com/en-US/p/1226074",
                kind: "official",
                checkedAt: "2026-10-01",
              },
            },
            [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
              status: "missing",
              reason: "not_disclosed",
            },
          },
          retailerListings: [],
        },
        {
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
          lastVerifiedAt: "2026-12-02",
          images: [],
          parameters: {
            [STANDARD_PARAM_KEYS.software.supportedPlatforms]: {
              status: "present",
              value: ["windows_pc"],
              source: {
                url: "https://gsprogolf.com",
                kind: "official",
                checkedAt: "2026-12-02",
              },
            },
            [STANDARD_PARAM_KEYS.software.courseCount]: {
              status: "present",
              value: 1500,
              source: {
                url: "https://gsprogolf.com",
                kind: "official",
                checkedAt: "2026-12-02",
              },
            },
          },
          retailerListings: [],
        },
      ],
      softwareCompatibility: [
        {
          launchMonitorSlug: "garmin-approach-r50",
          softwareSlug: "gspro",
          supportLevel: "native",
          requiredVendorTierName: null,
          requiredVendorAnnualUsd: 0,
          oneTimeUnlockUsd: 0,
          source: {
            url: "https://www.garmin.com/en-US/p/1226074",
            kind: "official",
            checkedAt: "2026-12-02",
          },
        },
      ],
    };

    await writeFile(join(tempRoot, "content", "seed", "seed-bundle.json"), JSON.stringify(seedBundle, null, 2), "utf8");
  });

  afterEach(async () => {
    if (tempRoot !== "") {
      await rm(tempRoot, { recursive: true, force: true });
    }
  });

  it("runs seed, status, source-age, facts (--dry-run and live), backup, and remove", async () => {
    const seedRes = await execTestCli(["seed"], baseIo);
    expect(seedRes.code).toBe(0);
    expect(seedRes.stdout).toContain("2 brands, 2 products, 1 software compatibility rules");

    const statusJsonRes = await execTestCli(["status", "--format", "json"], baseIo);
    expect(statusJsonRes.code).toBe(0);
    const parsedStatus = JSON.parse(statusJsonRes.stdout) as DatabaseStatusSummary;
    expect(parsedStatus.totalProducts).toBe(2);
    expect(parsedStatus.byCategory).toHaveLength(6);

    const statusMdRes = await execTestCli(["status"], baseIo);
    expect(statusMdRes.code).toBe(0);
    expect(statusMdRes.stdout).toContain("| launch-monitor | 1 |");
    expect(statusMdRes.stdout).toContain("| software | 1 |");

    const staleRes = await execTestCli(["source-age", "--days", "30"], baseIo);
    expect(staleRes.code).toBe(0);
    expect(staleRes.stdout).toContain("garmin-approach-r50");

    const factsFile = join(tempRoot, "patch-facts.json");
    await writeFile(
      factsFile,
      JSON.stringify(
        {
          slug: "garmin-approach-r50",
          parameters: {
            [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
              status: "present",
              value: { raw: "9 ft 0 in", unit: "ft_in" },
              source: {
                url: "https://www.garmin.com/en-US/p/1226074",
                kind: "official",
                checkedAt: "2026-12-05",
              },
            },
          },
        },
        null,
        2,
      ),
      "utf8",
    );

    const dryFactsRes = await execTestCli(["facts", "--file", factsFile, "--dry-run"], baseIo);
    expect(dryFactsRes.code).toBe(0);
    expect(dryFactsRes.stdout).toContain("DRY-RUN");
    expect(dryFactsRes.stdout).toContain("replaced=1");

    const liveFactsRes = await execTestCli(["facts", "--file", factsFile], baseIo);
    expect(liveFactsRes.code).toBe(0);
    expect(liveFactsRes.stdout).toContain("APPLIED");

    const backupRes = await execTestCli(["backup"], baseIo);
    expect(backupRes.code).toBe(0);
    expect(backupRes.stdout).toContain("Backup written to:");

    const removeRes = await execTestCli(["remove", "--slug", "garmin-approach-r50"], baseIo);
    expect(removeRes.code).toBe(0);
    expect(removeRes.stdout).toContain("Pre-remove backup created:");
    expect(removeRes.stdout).toContain("Removed product: garmin-approach-r50");

    const backupFiles = await readdir(join(tempRoot, "workspace-data", "backups"));
    expect(backupFiles.length).toBeGreaterThanOrEqual(2);
  });

  it("validates inbox submissions (blocking http://, absolute outside image paths, and physical rule violations) and parses fractional imperial lengths", async () => {
    await mkdir(join(tempRoot, "content", "categories"), { recursive: true });
    await writeFile(
      join(tempRoot, "content", "categories", "enclosure.json"),
      JSON.stringify(ENCLOSURE_CATEGORY_DEF, null, 2),
      "utf8",
    );

    const inboxDir = join(tempRoot, "inbox", "mat", "sigpro");
    await mkdir(inboxDir, { recursive: true });

    const imgBuf = await sharp({
      create: {
        width: 400,
        height: 300,
        channels: 3,
        background: { r: 240, g: 248, b: 240 },
      },
    })
      .png()
      .toBuffer();
    await writeFile(join(inboxDir, "hero.png"), imgBuf);

    const outsideImgPath = join(tempRoot, "outside-hero.png");
    await writeFile(outsideImgPath, imgBuf);

    // 1. Reject insecure http:// URL, absolute image path escape, and enclosure viewable > outer physical violation
    const badEnclosureFile = join(tempRoot, "bad-enclosure.json");
    await writeFile(
      badEnclosureFile,
      JSON.stringify({
        slug: "bad-enclosure",
        category: "enclosure",
        brandSlug: "carls-place",
        brandName: "Carl's Place",
        modelName: "Impossible Enclosure",
        availability: "current",
        releaseYear: 2025,
        msrpUsd: 1299,
        msrpSource: {
          url: "http://shop.carlofet.com/enclosure",
          kind: "official",
          checkedAt: "2026-12-05",
        },
        baseVendorAnnualUsd: 0,
        lastVerifiedAt: "2026-12-05",
        images: [
          {
            path: outsideImgPath,
            alt: "Escaped image",
            sourceUrl: "https://shop.carlofet.com/enclosure.png",
          },
        ],
        parameters: {
          [STANDARD_PARAM_KEYS.enclosure.outerWidthMm]: {
            status: "present",
            value: 2500,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          [STANDARD_PARAM_KEYS.enclosure.viewableWidthMm]: {
            status: "present",
            value: 3000,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          unknown_illegal_param: {
            status: "present",
            value: "nope",
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
        },
      }),
      "utf8",
    );

    const badEnclosingDir = join(tempRoot, "sub-check");
    await mkdir(badEnclosingDir, { recursive: true });
    const escapedImgCheckFile = join(badEnclosingDir, "escaped.json");
    await writeFile(
      escapedImgCheckFile,
      JSON.stringify({
        slug: "escaped-enclosure",
        category: "enclosure",
        brandSlug: "carls-place",
        brandName: "Carl's Place",
        modelName: "Impossible Enclosure",
        availability: "current",
        releaseYear: 2025,
        msrpUsd: 1299,
        msrpSource: {
          url: "https://shop.carlofet.com/enclosure",
          kind: "official",
          checkedAt: "2026-12-05",
        },
        baseVendorAnnualUsd: 0,
        lastVerifiedAt: "2026-12-05",
        images: [
          {
            path: outsideImgPath,
            alt: "Absolute path outside sub-check",
            sourceUrl: "https://shop.carlofet.com/enclosure.png",
          },
        ],
        parameters: {
          [STANDARD_PARAM_KEYS.enclosure.outerWidthMm]: {
            status: "present",
            value: 2500,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          [STANDARD_PARAM_KEYS.enclosure.viewableWidthMm]: {
            status: "present",
            value: 3000,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          unknown_param_key: {
            status: "present",
            value: 1,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
        },
      }),
      "utf8",
    );

    const badCheck = await execTestCli(["check", "--file", badEnclosureFile], baseIo);
    expect(badCheck.code).toBe(1);
    expect(badCheck.stderr).toContain("https://");

    const escapeAndSchemaCheck = await execTestCli(["check", "--file", escapedImgCheckFile], baseIo);
    expect(escapeAndSchemaCheck.code).toBe(1);
    expect(escapeAndSchemaCheck.stderr).toContain("escapes base directory");

    const schemaViolationFile = join(tempRoot, "sub-check", "schema-bad.json");
    await writeFile(
      schemaViolationFile,
      JSON.stringify({
        slug: "schema-bad-enclosure",
        category: "enclosure",
        brandSlug: "carls-place",
        brandName: "Carl's Place",
        modelName: "Bad Dimensions Enclosure",
        availability: "current",
        releaseYear: 2025,
        msrpUsd: 1299,
        msrpSource: {
          url: "https://shop.carlofet.com/enclosure",
          kind: "official",
          checkedAt: "2026-12-05",
        },
        baseVendorAnnualUsd: 0,
        lastVerifiedAt: "2026-12-05",
        images: [],
        parameters: {
          [STANDARD_PARAM_KEYS.enclosure.outerWidthMm]: {
            status: "present",
            value: 2500,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          [STANDARD_PARAM_KEYS.enclosure.viewableWidthMm]: {
            status: "present",
            value: 3000,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
          unknown_param_key: {
            status: "present",
            value: 1,
            source: {
              url: "https://shop.carlofet.com/enclosure",
              kind: "official",
              checkedAt: "2026-12-05",
            },
          },
        },
      }),
      "utf8",
    );

    const schemaBadRes = await execTestCli(["check", "--file", schemaViolationFile], baseIo);
    expect(schemaBadRes.code).toBe(1);
    expect(schemaBadRes.stderr).toContain("unknown parameter key");
    expect(schemaBadRes.stderr).toContain("cannot exceed outer_width_mm");

    // 2. Valid mat submission using fractional imperial "2 3/8 in" (60 mm) and local image
    await writeFile(
      join(inboxDir, "product.json"),
      JSON.stringify(
        {
          slug: "sigpro-softy-4x7",
          category: "mat",
          brandSlug: "sigpro",
          brandName: "SIGPRO",
          brandWebsiteUrl: "https://shopindoorgolf.com",
          modelName: "SIGPRO Softy 4x7 Hitting Mat",
          availability: "current",
          releaseYear: 2023,
          msrpUsd: 999,
          msrpSource: {
            url: "https://shopindoorgolf.com/products/sigpro-softy-4x7-golf-mat",
            kind: "official",
            checkedAt: "2026-12-05",
          },
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-05",
          images: [
            {
              path: "hero.png",
              alt: "SIGPRO Softy 4x7 mat",
              sourceUrl: "https://shopindoorgolf.com/products/sigpro-softy-4x7-golf-mat",
            },
          ],
          parameters: {
            [STANDARD_PARAM_KEYS.mat.matWidthMm]: {
              status: "present",
              value: { raw: "4 ft 0 in", unit: "ft_in" },
              source: {
                url: "https://shopindoorgolf.com/products/sigpro-softy-4x7-golf-mat",
                kind: "official",
                checkedAt: "2026-12-05",
              },
            },
            [STANDARD_PARAM_KEYS.mat.matLengthMm]: {
              status: "present",
              value: "7 ft 0 in",
              source: {
                url: "https://shopindoorgolf.com/products/sigpro-softy-4x7-golf-mat",
                kind: "official",
                checkedAt: "2026-12-05",
              },
            },
            [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: {
              status: "present",
              value: { raw: "2 3/8 in", unit: "in" },
              source: {
                url: "https://shopindoorgolf.com/products/sigpro-softy-4x7-golf-mat",
                kind: "official",
                checkedAt: "2026-12-05",
              },
            },
          },
          retailerListings: [],
        },
        null,
        2,
      ),
      "utf8",
    );

    const goodCheck = await execTestCli(["check", "--dir", join(tempRoot, "inbox")], baseIo);
    expect(goodCheck.code).toBe(0);
    expect(goodCheck.stdout).toContain("1 passed, 0 failed");

    const ingestRes = await execTestCli(["ingest", "--dir", join(tempRoot, "inbox")], baseIo);
    expect(ingestRes.code).toBe(0);
    expect(ingestRes.stdout).toContain("1 saved, 0 failed");

    const db = openCatalogDatabase(join(tempRoot, "workspace-data", "catalog.sqlite"), { readonly: true });
    try {
      const mat = db.readFullCatalogSnapshot().products.find((p) => p.slug === "sigpro-softy-4x7");
      const thickness = mat?.parameters[STANDARD_PARAM_KEYS.mat.totalThicknessMm];
      expect(thickness).toMatchObject({ status: "present", value: 60, rawText: "2 3/8 in" });
    } finally {
      db.close();
    }
  });

  it("ingests homogeneous root-array files in topological order even when compatibility.json sorts first, and resolves workspace root from subdirectories", async () => {
    // Write pnpm-workspace.yaml at tempRoot so findWorkspaceRoot discovers tempRoot from nested subdirectories
    await writeFile(join(tempRoot, "pnpm-workspace.yaml"), 'packages:\n  - "apps/*"\n', "utf8");
    const subCwd = join(tempRoot, "apps", "site");
    const batchDir = join(subCwd, "batch-inbox");
    await mkdir(batchDir, { recursive: true });

    // 00-compatibility.json sorts BEFORE 01-products.json and 02-brands.json!
    await writeFile(
      join(batchDir, "00-compatibility.json"),
      JSON.stringify([
        {
          launchMonitorSlug: "garmin-approach-r50",
          softwareSlug: "gspro",
          supportLevel: "native",
          requiredVendorTierName: null,
          requiredVendorAnnualUsd: 0,
          oneTimeUnlockUsd: 0,
          source: {
            url: "https://www.garmin.com/en-US/p/1226074",
            kind: "official",
            checkedAt: "2026-12-05",
          },
        },
      ]),
      "utf8",
    );

    await writeFile(
      join(batchDir, "01-products.json"),
      JSON.stringify([
        {
          slug: "garmin-approach-r50",
          category: "launch-monitor",
          brandSlug: "garmin",
          brandName: "Garmin",
          modelName: "Approach R50",
          availability: "current",
          releaseYear: 2024,
          msrpUsd: 4999,
          msrpSource: {
            url: "https://www.garmin.com/en-US/p/1226074",
            kind: "official",
            checkedAt: "2026-12-05",
          },
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-05",
          parameters: {},
        },
        {
          slug: "gspro",
          category: "software",
          brandSlug: "gspro",
          brandName: "GSPro",
          modelName: "GSPro",
          availability: "current",
          releaseYear: 2021,
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          softwareBillingMode: "annual",
          softwareAnnualUsd: 250,
          lastVerifiedAt: "2026-12-05",
          parameters: {},
        },
      ]),
      "utf8",
    );

    await writeFile(
      join(batchDir, "02-brands.json"),
      JSON.stringify([
        {
          slug: "garmin",
          name: "Garmin Official",
          country: "US",
          websiteUrl: "https://www.garmin.com",
        },
        {
          slug: "gspro",
          name: "GSPro Official",
          country: "US",
          websiteUrl: "https://gsprogolf.com",
        },
      ]),
      "utf8",
    );

    // Invoke CLI from nested apps/site subdirectory using relative --dir batch-inbox and NO explicit dbPath override!
    const subRun = await execTestCli(["ingest", "--dir", "batch-inbox"], {
      cwd: subCwd,
      nowIsoDate: "2026-12-07",
    });

    expect(subRun.code).toBe(0);
    expect(subRun.stdout).toContain("3 saved, 0 failed");

    // Verify default database was created at workspace root (tempRoot/workspace-data/catalog.sqlite), NOT apps/site/workspace-data!
    const rootDbPath = join(tempRoot, "workspace-data", "catalog.sqlite");
    expect(existsSync(rootDbPath)).toBe(true);
    expect(existsSync(join(subCwd, "workspace-data", "catalog.sqlite"))).toBe(false);

    const db = openCatalogDatabase(rootDbPath, { readonly: true });
    try {
      const snap = db.readFullCatalogSnapshot();
      expect(snap.brands.map((b) => b.name)).toEqual(["Garmin Official", "GSPro Official"]);
      expect(snap.products).toHaveLength(2);
      expect(snap.softwareCompatibility).toHaveLength(1);
    } finally {
      db.close();
    }
  });

  it("runs export, postbuild, deploy --dry-run, and refuses unauthorized live deploy", async () => {
    const exportRes = await execTestCli(["export"], baseIo);
    expect(exportRes.code).toBe(0);
    expect(exportRes.stdout).toContain("Exported 2 product(s)");

    const siteOut = join(tempRoot, "apps", "site", "out");
    await mkdir(siteOut, { recursive: true });
    await writeFile(
      join(siteOut, "index.html"),
      '<!doctype html><html lang="en"><body><a href="/llms.txt">LLMs</a><a href="/data/products.csv">CSV</a></body></html>',
      "utf8",
    );

    const postbuildRes = await execTestCli(["postbuild"], baseIo);
    expect(postbuildRes.code).toBe(0);
    expect(postbuildRes.stdout).toContain("brokenLinks=0");
    expect(existsSync(join(siteOut, "sitemap.xml"))).toBe(true);
    expect(existsSync(join(siteOut, "llms-full.txt"))).toBe(true);

    const dryDeployRes = await execTestCli(["deploy", "--dry-run", "--preview"], baseIo);
    expect(dryDeployRes.code).toBe(0);
    expect(dryDeployRes.stdout).toContain("Dry-run pre-flight check passed");
    const headersText = await readFile(join(siteOut, "_headers"), "utf8");
    expect(headersText).toContain("X-Robots-Tag: noindex");

    const unconfirmedDeploy = await execTestCli(["deploy"], baseIo);
    expect(unconfirmedDeploy.code).toBe(1);
    expect(unconfirmedDeploy.stderr).toContain("Refusing automatic live deployment");
  });

  it("builds Wrangler config with Worker contact route, send_email binding, and non-local Turnstile hostnames", async () => {
    const workerEntry = join(tempRoot, "apps", "worker", "src", "index.ts");
    await mkdir(join(tempRoot, "apps", "worker", "src"), { recursive: true });
    await writeFile(workerEntry, "export default {};\n", "utf8");

    const prodConfig = buildDeployWranglerConfig({
      workerName: "golfsim-wiki",
      siteUrl: "https://golfsimwiki.com",
      siteOutDir: join(tempRoot, "apps", "site", "out"),
      workerMainPath: workerEntry,
      preview: false,
      contactFromEmail: "noreply@golfsimwiki.com",
      contactToEmail: "owner@example.com",
    });

    expect(prodConfig.main).toBe(workerEntry);
    expect(prodConfig.assets.binding).toBe("ASSETS");
    expect(prodConfig.assets.run_worker_first).toEqual(["/api/*"]);
    expect(prodConfig.send_email).toEqual([{ name: "EMAIL", destination_address: "owner@example.com" }]);
    expect(prodConfig.vars?.TURNSTILE_HOSTNAMES).toBe(
      "golfsimwiki.com,www.golfsimwiki.com,golfsim-wiki.yeton92479.workers.dev",
    );
    expect(prodConfig.vars?.TURNSTILE_HOSTNAMES).not.toContain("localhost");
    expect(prodConfig.vars?.TURNSTILE_HOSTNAMES).not.toContain("127.0.0.1");

    const previewConfig = buildDeployWranglerConfig({
      workerName: "golfsim-wiki",
      siteUrl: "https://golfsimwiki.com",
      siteOutDir: join(tempRoot, "apps", "site", "out"),
      workerMainPath: workerEntry,
      preview: true,
    });
    expect(previewConfig.vars?.TURNSTILE_HOSTNAMES).toContain("preview-golfsim-wiki.yeton92479.workers.dev");
  });

  it("loads root .env and .env.local with shell precedence and wires INDEXNOW_KEY into postbuild", async () => {
    const parsed = parseDotEnvText(
      [
        "# comment line",
        "INDEXNOW_KEY=abc12345def67890",
        'export QUOTED_VAL="hello=world"',
        "SINGLE_VAL='single-quoted' ",
        "INLINE_COMMENT=token123 # trailing note",
      ].join("\n"),
    );
    expect(parsed).toEqual({
      INDEXNOW_KEY: "abc12345def67890",
      QUOTED_VAL: "hello=world",
      SINGLE_VAL: "single-quoted",
      INLINE_COMMENT: "token123",
    });

    await writeFile(join(tempRoot, ".env"), "INDEXNOW_KEY=from-dotenv-123456\nSHARED=from-dotenv\n", "utf8");
    await writeFile(join(tempRoot, ".env.local"), "SHARED=from-local\n", "utf8");

    const merged = loadProjectEnv(tempRoot, { SHARED: "from-shell" });
    expect(merged["INDEXNOW_KEY"]).toBe("from-dotenv-123456");
    expect(merged["SHARED"]).toBe("from-shell");

    const outDir = join(tempRoot, "apps", "site", "out");
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, "index.html"), "<!doctype html><html><body>Home</body></html>", "utf8");

    const postRes = await execTestCli(["postbuild"], baseIo);
    expect(postRes.code).toBe(0);
    expect(existsSync(join(outDir, "from-dotenv-123456.txt"))).toBe(true);
    expect(await readFile(join(outDir, "from-dotenv-123456.txt"), "utf8")).toBe("from-dotenv-123456\n");
  });
});
