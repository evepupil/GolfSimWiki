import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildProductSummaryFact,
  computeGenerationDiff,
  computeParameterPercentile,
  formatFullProductName,
  resolveProductSummaryFact,
} from "./derived";
import { categoryDefinitionSchema } from "./schema";
import { STANDARD_PARAM_KEYS } from "./types";
import type { CatalogProduct, CategoryDefinition, SourceCitation } from "./types";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const launchMonitorCategory: CategoryDefinition = categoryDefinitionSchema.parse(
  JSON.parse(readFileSync(resolve(REPO_ROOT, "content/categories/launch-monitor.json"), "utf8")),
);
const softwareCategory: CategoryDefinition = categoryDefinitionSchema.parse(
  JSON.parse(readFileSync(resolve(REPO_ROOT, "content/categories/software.json"), "utf8")),
);

const OFFICIAL_SOURCE: SourceCitation = {
  url: "https://www.skytrakgolf.com/pages/skytrak-plus",
  kind: "official",
  checkedAt: "2026-12-07",
};

const SAME_DOMAIN_SUBPATH: SourceCitation = {
  url: "https://skytrakgolf.com/specs/skytrak-plus",
  kind: "manual",
  checkedAt: "2026-12-07",
};

function createMonitor(
  slug: string,
  depthMm: number,
  availability: CatalogProduct["availability"] = "current",
): CatalogProduct {
  return {
    slug,
    category: "launch-monitor",
    brandSlug: "skytrak",
    brandName: "SkyTrak",
    modelName: slug,
    availability,
    releaseYear: 2024,
    predecessorSlug: null,
    msrpUsd: 2995,
    msrpSource: OFFICIAL_SOURCE,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-07",
    images: [],
    parameters: {
      [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
        status: "present",
        value: "hybrid",
        source: OFFICIAL_SOURCE,
      },
      [STANDARD_PARAM_KEYS.launchMonitor.placement]: {
        status: "present",
        value: "side_floor",
        source: SAME_DOMAIN_SUBPATH,
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
        status: "present",
        value: 2743,
        source: OFFICIAL_SOURCE,
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: {
        status: "present",
        value: depthMm,
        source: OFFICIAL_SOURCE,
      },
    },
    retailerListings: [
      {
        retailerId: "rain-or-shine",
        url: "https://rainorshinegolf.com/products/skytrak-plus-launch-monitor",
        checkedAt: "2026-12-07",
      },
    ],
  };
}

describe("derived.ts - summary facts, percentiles, and generation diffs", () => {
  it("builds a complete English summary fact with deduplicated source domain count", () => {
    const product = createMonitor("SkyTrak+", 3048);
    const fact = buildProductSummaryFact(product, launchMonitorCategory);

    expect(fact).toContain("SkyTrak+ is a current-production launch monitor");
    expect(fact).toContain("$2,995");
    expect(fact).toContain("9' 0\"");
    // www.skytrakgolf.com + skytrakgolf.com deduplicate to 1, plus rainorshinegolf.com = 2 sources
    expect(fact).toContain("Verified on 2026-12-07 across 2 official/retailer sources.");

    const annualOnlySoftware: CatalogProduct = {
      slug: "gspro",
      category: "software",
      brandSlug: "gspro",
      brandName: "GSPro",
      modelName: "GSPro",
      availability: "current",
      releaseYear: 2024,
      predecessorSlug: null,
      msrpUsd: 250,
      msrpSource: OFFICIAL_SOURCE,
      baseVendorAnnualUsd: 0,
      softwareBillingMode: "annual",
      softwareAnnualUsd: 250,
      softwareLifetimeUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      parameters: {},
      retailerListings: [],
    };
    const softwareFact = buildProductSummaryFact(annualOnlySoftware, softwareCategory);
    expect(softwareFact).toContain("priced at $250/yr");
    expect(softwareFact).not.toContain("$0 one-time");
  });

  it("returns null for computeParameterPercentile when fewer than 5 current models have values", () => {
    const fourCurrentPlusDiscontinued = [
      createMonitor("m1", 3000, "current"),
      createMonitor("m2", 3500, "current"),
      createMonitor("m3", 4000, "current"),
      createMonitor("m4", 4500, "current"),
      createMonitor("m5-old", 5000, "discontinued"),
    ];

    expect(
      computeParameterPercentile(
        fourCurrentPlusDiscontinued,
        "m1",
        STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
        "lower",
      ),
    ).toBeNull();
  });

  it("computes accurate rank and percentile across >= 5 current models for lower & higher directions", () => {
    const fiveModels = [
      createMonitor("compact-1", 2800),
      createMonitor("compact-2", 3200),
      createMonitor("mid-3", 4000),
      createMonitor("deep-4", 4800),
      createMonitor("deep-5", 5500),
    ];

    const bestLower = computeParameterPercentile(
      fiveModels,
      "compact-1",
      STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
      "lower",
    );
    expect(bestLower).toEqual({
      percentile: 100,
      rank: 1,
      totalCount: 5,
      summaryText: "Ranks #1 of 5 current models (100th percentile)",
    });

    const medianLower = computeParameterPercentile(
      fiveModels,
      "mid-3",
      STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
      "lower",
    );
    expect(medianLower?.percentile).toBe(50);
    expect(medianLower?.rank).toBe(3);

    const bestHigher = computeParameterPercentile(
      fiveModels,
      "deep-5",
      STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
      "higher",
    );
    expect(bestHigher?.percentile).toBe(100);
    expect(bestHigher?.rank).toBe(1);

    // All identical values -> zero differentiation -> returns null
    const allEqualModels = [
      createMonitor("eq-1", 3000),
      createMonitor("eq-2", 3000),
      createMonitor("eq-3", 3000),
      createMonitor("eq-4", 3000),
      createMonitor("eq-5", 3000),
    ];
    expect(
      computeParameterPercentile(allEqualModels, "eq-1", STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm, "lower"),
    ).toBeNull();

    // Partial ties -> summaryText uses "Tied #..."
    const tiedModels = [
      createMonitor("tie-1", 2800),
      createMonitor("tie-2", 2800),
      createMonitor("mid-a", 3600),
      createMonitor("mid-b", 4200),
      createMonitor("deep-c", 5000),
    ];
    const tiedResult = computeParameterPercentile(
      tiedModels,
      "tie-2",
      STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm,
      "lower",
    );
    expect(tiedResult?.rank).toBe(1);
    expect(tiedResult?.summaryText).toMatch(/^Tied #1 of 5 current models/);
  });

  it("computes MSRP delta and classified parameter changes between predecessor and current model", () => {
    const originalSkyTrak: CatalogProduct = {
      ...createMonitor("skytrak-original", 3048, "discontinued"),
      modelName: "SkyTrak",
      msrpUsd: 1995,
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
          status: "present",
          value: "camera",
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: {
          status: "present",
          value: 76,
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.clubPath]: {
          status: "present",
          value: false,
          method: "unsupported",
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.weightG]: {
          status: "missing",
          reason: "not_disclosed",
        },
      },
    };

    const skyTrakPlus: CatalogProduct = {
      ...createMonitor("skytrak-plus", 3048, "current"),
      modelName: "SkyTrak+",
      predecessorSlug: "skytrak-original",
      msrpUsd: 2995,
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
          status: "present",
          value: "hybrid",
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: {
          status: "present",
          value: 120,
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.clubPath]: {
          status: "present",
          value: true,
          method: "measured",
          source: OFFICIAL_SOURCE,
        },
        [STANDARD_PARAM_KEYS.launchMonitor.weightG]: {
          status: "present",
          value: 1250,
          source: OFFICIAL_SOURCE,
        },
      },
    };

    const diff = computeGenerationDiff(skyTrakPlus, originalSkyTrak, launchMonitorCategory);
    expect(diff.msrpDeltaUsd).toBe(1000);
    expect(diff.parameterChanges).toHaveLength(3);

    const zoneChange = diff.parameterChanges.find(
      (item) => item.key === STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm,
    );
    expect(zoneChange?.numericDelta).toBe(44);
    expect(zoneChange?.direction).toBe("improved");

    const clubPathChange = diff.parameterChanges.find(
      (item) => item.key === STANDARD_PARAM_KEYS.launchMonitor.clubPath,
    );
    expect(clubPathChange?.direction).toBe("improved");

    // Metric formatting option
    const metricDiff = computeGenerationDiff(skyTrakPlus, originalSkyTrak, launchMonitorCategory, "metric");
    const metricZoneChange = metricDiff.parameterChanges.find(
      (item) => item.key === STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm,
    );
    expect(metricZoneChange?.previousFormatted).toBe("7.6 cm");
    expect(metricZoneChange?.currentFormatted).toBe("12.0 cm");

    // Unordered multi_enum equality ignores order-only changes
    const softV1: CatalogProduct = {
      slug: "soft-v1",
      category: "software",
      brandSlug: "example",
      brandName: "Example",
      modelName: "Sim v1",
      availability: "discontinued",
      releaseYear: 2023,
      predecessorSlug: null,
      msrpUsd: 200,
      msrpSource: OFFICIAL_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      parameters: {
        [STANDARD_PARAM_KEYS.software.supportedPlatforms]: {
          status: "present",
          value: ["windows", "ios"],
          source: OFFICIAL_SOURCE,
        },
      },
      retailerListings: [],
    };
    const softV2: CatalogProduct = {
      ...softV1,
      slug: "soft-v2",
      availability: "current",
      parameters: {
        [STANDARD_PARAM_KEYS.software.supportedPlatforms]: {
          status: "present",
          value: ["ios", "windows"],
          source: OFFICIAL_SOURCE,
        },
      },
    };
    expect(computeGenerationDiff(softV2, softV1, softwareCategory).parameterChanges).toHaveLength(0);

    // Cross-category inputs throw clear error
    expect(() => computeGenerationDiff(softV2, originalSkyTrak, softwareCategory)).toThrow();
  });

  it("deduplicates repeated brand prefixes in display names without dropping valid brands", () => {
    expect(formatFullProductName("Carl's Place", "Carl's Safety Baffles (Ceiling Sky-Shot Protection)")).toBe(
      "Carl's Safety Baffles (Ceiling Sky-Shot Protection)",
    );
    expect(formatFullProductName("Foresight Sports", "Foresight Falcon")).toBe("Foresight Falcon");
    expect(formatFullProductName("ProTee United", "ProTee VX")).toBe("ProTee VX");
    expect(formatFullProductName("Foresight Sports", "GC3")).toBe("Foresight Sports GC3");
    expect(formatFullProductName("The SportScreen", "Vanish 11 Retractable Golf Studio")).toBe(
      "The SportScreen Vanish 11 Retractable Golf Studio",
    );
    expect(formatFullProductName("Carl's Place", "Pro Golf Simulator Enclosure (9x12)")).toBe(
      "Carl's Place Pro Golf Simulator Enclosure (9x12)",
    );
  });

  it("reflects paid third-party unlock fees in summary facts and prefers curated summaryFact", () => {
    const blp = createMonitor("bushnell-launch-pro", 3048);
    const rules = [
      {
        launchMonitorSlug: "bushnell-launch-pro",
        softwareSlug: "gspro",
        supportLevel: "native" as const,
        requiredVendorTierName: "Foresight+ Gold",
        requiredVendorAnnualUsd: 599,
        oneTimeUnlockUsd: 0,
        source: OFFICIAL_SOURCE,
      },
    ];

    const autoFact = buildProductSummaryFact(blp, launchMonitorCategory, rules);
    expect(autoFact).not.toContain("$0 mandatory annual hardware fees");
    expect(autoFact).toContain("third-party sim software unlocks start at $599/yr");

    const withCurated: CatalogProduct = {
      ...blp,
      summaryFact: "Curated verified summary mentioning $599/yr Foresight+ Gold for GSPro.",
    };
    expect(resolveProductSummaryFact(withCurated, launchMonitorCategory, rules)).toBe(
      "Curated verified summary mentioning $599/yr Foresight+ Gold for GSPro.",
    );
    expect(resolveProductSummaryFact(blp, launchMonitorCategory, rules)).toBe(autoFact);
  });
});
