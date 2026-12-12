import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  catalogBundleSchema,
  catalogProductSchema,
  categoryDefinitionSchema,
  curatedVsPairSchema,
  guideTopicSchema,
  spaceRequirementPageSchema,
  topicHubSchema,
  parseCatalogProductForCategory,
  retailerConfigSchema,
  siteConfigSchema,
  validateProductAgainstCategory,
  validateStandardParameterCoverage,
} from "./schema";
import { CATEGORY_IDS, STANDARD_PARAM_KEYS } from "./types";
import type { CategoryDefinition } from "./types";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

function readJsonFile(relativePath: string): unknown {
  const fullPath = resolve(REPO_ROOT, relativePath);
  return JSON.parse(readFileSync(fullPath, "utf8")) as unknown;
}

describe("schema.ts & real content/*.json validation", () => {
  it("validates content/site.json against siteConfigSchema and design requirements", () => {
    const parsed = siteConfigSchema.parse(readJsonFile("content/site.json"));
    expect(parsed.siteName).toBe("GolfSimWiki");
    expect(parsed.siteUrl).toBe("https://golfsimwiki.com");
    expect(parsed.workerName).toBe("golfsim-wiki");
    expect(parsed.defaultUnitSystem).toBe("imperial");
    expect(parsed.brandColors).toEqual({
      light: "#15803D",
      dark: "#22C55E",
    });
    expect(parsed.turnstileSiteKey).toBe("0x4AAAAAAGkbKdJktXTqY4vo");
  });

  it("validates all 6 content/categories/*.json files and verifies 100% STANDARD_PARAM_KEYS coverage", () => {
    const categories: CategoryDefinition[] = CATEGORY_IDS.map((categoryId) =>
      categoryDefinitionSchema.parse(readJsonFile(`content/categories/${categoryId}.json`)),
    );

    expect(categories).toHaveLength(6);

    for (const category of categories) {
      const coverage = validateStandardParameterCoverage(category);
      expect(coverage).toEqual({ ok: true, issues: [] });
    }
  });

  it("validates content/retailers.json, content/curated-vs.json, and content/guides.json", () => {
    const retailers = z.array(retailerConfigSchema).parse(readJsonFile("content/retailers.json"));
    const retailerIds = retailers.map((item) => item.id);
    expect(retailerIds).toEqual([
      "carls-place",
      "shop-indoor-golf",
      "rain-or-shine",
      "playbetter",
      "amazon",
      "official",
    ]);
    for (const retailer of retailers) {
      expect(retailer.affiliateTag).toBe("");
    }

    const vsPairs = z.array(curatedVsPairSchema).parse(readJsonFile("content/curated-vs.json"));
    expect(vsPairs.length).toBeGreaterThanOrEqual(10);
    expect(new Set(vsPairs.map((pair) => pair.slug)).size).toBe(vsPairs.length);

    const guides = z.array(guideTopicSchema).parse(readJsonFile("content/guides.json"));
    expect(guides.length).toBeGreaterThanOrEqual(6);
    for (const guide of guides) {
      expect(guide.intro, guide.slug).toBeDefined();
    }

    const hubs = z.array(topicHubSchema).parse(readJsonFile("content/hubs.json"));
    expect(hubs.map((hub) => hub.topic).sort()).toEqual([
      "ceiling-height",
      "garage",
      "projector-distance",
      "room-size",
    ]);
    const spacePages = z.array(spaceRequirementPageSchema).parse(readJsonFile("content/space-pages.json"));
    expect(spacePages.length).toBeGreaterThan(0);
  });

  it("validates a complete CatalogBundle assembled with real content JSON files", () => {
    const categories = CATEGORY_IDS.map((categoryId) =>
      categoryDefinitionSchema.parse(readJsonFile(`content/categories/${categoryId}.json`)),
    );
    const retailers = z.array(retailerConfigSchema).parse(readJsonFile("content/retailers.json"));
    const curatedVsPairs = z.array(curatedVsPairSchema).parse(readJsonFile("content/curated-vs.json"));
    const guides = z.array(guideTopicSchema).parse(readJsonFile("content/guides.json"));
    const hubs = z.array(topicHubSchema).parse(readJsonFile("content/hubs.json"));
    // Product whitelist is validated against the real catalog at export time; this bundle has one product.
    const spaceRequirementPages = z
      .array(spaceRequirementPageSchema)
      .parse(readJsonFile("content/space-pages.json"))
      .filter((page) => page.productSlug === "bushnell-launch-pro");

    const bundle = catalogBundleSchema.parse({
      generatedAt: "2026-12-07T06:45:00Z",
      brands: [
        {
          slug: "bushnell",
          name: "Bushnell Golf",
          country: "US",
          websiteUrl: "https://www.bushnellgolf.com",
        },
        {
          slug: "gspro",
          name: "GSPro",
          country: "US",
          websiteUrl: "https://gsprogolf.com",
        },
      ],
      categories,
      products: [
        {
          slug: "bushnell-launch-pro",
          category: "launch-monitor",
          brandSlug: "bushnell",
          brandName: "Bushnell",
          modelName: "Launch Pro",
          availability: "current",
          releaseYear: 2021,
          predecessorSlug: null,
          msrpUsd: 2999,
          msrpSource: {
            url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
            kind: "official",
            checkedAt: "2026-12-07",
          },
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [
            {
              sha256: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
              publicPath: "/images/products/bushnell-launch-pro.webp",
              width: 1200,
              height: 1200,
              alt: "Bushnell Launch Pro floor launch monitor",
              sourceUrl: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
            },
          ],
          parameters: {
            [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: {
              status: "present",
              value: "camera",
              source: {
                url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
                kind: "official",
                checkedAt: "2026-12-07",
              },
            },
            [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: {
              status: "present",
              value: 2743,
              source: {
                url: "https://www.bushnellgolf.com/products/launch-monitors/launch-pro/",
                kind: "official",
                checkedAt: "2026-12-07",
              },
            },
            [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: {
              status: "missing",
              reason: "not_disclosed",
            },
          },
          retailerListings: [
            {
              retailerId: "rain-or-shine",
              url: "https://rainorshinegolf.com/products/bushnell-launch-pro-launch-monitor",
              checkedAt: "2026-12-07",
            },
          ],
        },
      ],
      softwareCompatibility: [
        {
          launchMonitorSlug: "bushnell-launch-pro",
          softwareSlug: "gspro",
          supportLevel: "native",
          requiredVendorTierName: "Gold",
          requiredVendorAnnualUsd: 499,
          oneTimeUnlockUsd: 0,
          source: {
            url: "https://www.bushnellgolf.com/subscriptions",
            kind: "official",
            checkedAt: "2026-12-07",
          },
        },
      ],
      retailers,
      curatedVsPairs,
      guides,
      hubs,
      spaceRequirementPages,
    });

    expect(bundle.products).toHaveLength(1);
    expect(bundle.categories).toHaveLength(6);
  });

  it("rejects non-HTTPS URLs, unknown parameter keys, fractional mm values, and physical inversions", () => {
    const projectorCategory = categoryDefinitionSchema.parse(readJsonFile("content/categories/projector.json"));
    const enclosureCategory = categoryDefinitionSchema.parse(readJsonFile("content/categories/enclosure.json"));

    // Non-https URL rejected
    expect(() =>
      catalogProductSchema.parse({
        slug: "bad-url-proj",
        category: "projector",
        brandSlug: "benq",
        brandName: "BenQ",
        modelName: "AK700ST",
        availability: "current",
        releaseYear: 2025,
        predecessorSlug: null,
        msrpUsd: 2999,
        msrpSource: {
          url: "http://www.benq.com/en-us/projector/golf-simulator-projector/ak700st.html",
          kind: "official",
          checkedAt: "2026-12-07",
        },
        baseVendorAnnualUsd: 0,
        lastVerifiedAt: "2026-12-07",
        images: [],
        parameters: {},
        retailerListings: [],
      }),
    ).toThrow();

    // Unknown parameter key + inverted throw ratio rejected
    expect(() =>
      parseCatalogProductForCategory(
        {
          slug: "inverted-proj",
          category: "projector",
          brandSlug: "benq",
          brandName: "BenQ",
          modelName: "Inverted",
          availability: "current",
          releaseYear: 2025,
          predecessorSlug: null,
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [],
          parameters: {
            unknown_made_up_param: {
              status: "present",
              value: 123,
              source: {
                url: "https://www.benq.com/spec",
                kind: "official",
                checkedAt: "2026-12-07",
              },
            },
            throw_ratio_min: {
              status: "present",
              value: 0.95,
              source: {
                url: "https://www.benq.com/spec",
                kind: "official",
                checkedAt: "2026-12-07",
              },
            },
            throw_ratio_max: {
              status: "present",
              value: 0.69,
              source: {
                url: "https://www.benq.com/spec",
                kind: "official",
                checkedAt: "2026-12-07",
              },
            },
          },
          retailerListings: [],
        },
        projectorCategory,
      ),
    ).toThrow();

    // Fractional millimeter & viewable > outer enclosure width rejected
    const badEnclosure = catalogProductSchema.parse({
      slug: "bad-enclosure",
      category: "enclosure",
      brandSlug: "carls-place",
      brandName: "Carl's Place",
      modelName: "Test Enclosure",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: null,
      msrpSource: null,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      parameters: {
        outer_width_mm: {
          status: "present",
          value: 3000.5,
          source: {
            url: "https://shop.carlofet.com/spec",
            kind: "official",
            checkedAt: "2026-12-07",
          },
        },
        viewable_width_mm: {
          status: "present",
          value: 3200,
          source: {
            url: "https://shop.carlofet.com/spec",
            kind: "official",
            checkedAt: "2026-12-07",
          },
        },
      },
      retailerListings: [],
    });
    const enclosureCheck = validateProductAgainstCategory(badEnclosure, enclosureCategory);
    expect(enclosureCheck.ok).toBe(false);
    expect(enclosureCheck.issues.length).toBeGreaterThanOrEqual(2);

    // Contradictory boolean value=true with method="unsupported" rejected
    const launchMonitorCategory = categoryDefinitionSchema.parse(
      readJsonFile("content/categories/launch-monitor.json"),
    );
    const contradictoryMonitor = catalogProductSchema.parse({
      slug: "contradictory-monitor",
      category: "launch-monitor",
      brandSlug: "example",
      brandName: "Example",
      modelName: "Contradictory",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: null,
      msrpSource: null,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      parameters: {
        spin_rate: {
          status: "present",
          value: true,
          method: "unsupported",
          source: {
            url: "https://example.com/specs",
            kind: "official",
            checkedAt: "2026-12-07",
          },
        },
      },
      retailerListings: [],
    });
    const contradictionCheck = validateProductAgainstCategory(contradictoryMonitor, launchMonitorCategory);
    expect(contradictionCheck.ok).toBe(false);
    expect(contradictionCheck.issues[0]).toContain("unsupported");
  });

  it("rejects spoofed retailer domains, unsafe urlTemplates, cross-category predecessors, and predecessor cycles in catalogBundleSchema", () => {
    const categories = CATEGORY_IDS.map((categoryId) =>
      categoryDefinitionSchema.parse(readJsonFile(`content/categories/${categoryId}.json`)),
    );
    const retailers = z.array(retailerConfigSchema).parse(readJsonFile("content/retailers.json"));

    // Unsafe urlTemplate rejected by retailerConfigSchema
    expect(() =>
      retailerConfigSchema.parse({
        id: "bad-retailer",
        name: "Bad Retailer",
        domains: ["example.com"],
        priority: 1,
        affiliateTag: "tag",
        urlTemplate: "javascript:alert('{url}')",
      }),
    ).toThrow();

    // Spoofed retailer domain in bundle rejected
    expect(() =>
      catalogBundleSchema.parse({
        generatedAt: "2026-12-07T06:45:00Z",
        brands: [{ slug: "garmin", name: "Garmin", websiteUrl: "https://www.garmin.com" }],
        categories,
        products: [
          {
            slug: "garmin-approach-r10",
            category: "launch-monitor",
            brandSlug: "garmin",
            brandName: "Garmin",
            modelName: "Approach R10",
            availability: "current",
            releaseYear: 2021,
            predecessorSlug: null,
            msrpUsd: null,
            msrpSource: null,
            baseVendorAnnualUsd: 0,
            lastVerifiedAt: "2026-12-07",
            images: [],
            parameters: {},
            retailerListings: [
              {
                retailerId: "amazon",
                url: "https://phishing-amazon.com/dp/B098765432",
                checkedAt: "2026-12-07",
              },
            ],
          },
        ],
        softwareCompatibility: [],
        retailers,
        curatedVsPairs: [],
        guides: [],
        hubs: [],
        spaceRequirementPages: [],
      }),
    ).toThrow();

    // Circular predecessorSlug chain & cross-category predecessorSlug rejected
    const circularResult = catalogBundleSchema.safeParse({
      generatedAt: "2026-12-07T06:45:00Z",
      brands: [{ slug: "brand", name: "Brand", websiteUrl: "https://www.example.com" }],
      categories,
      products: [
        {
          slug: "gen-a",
          category: "launch-monitor",
          brandSlug: "brand",
          brandName: "Brand",
          modelName: "Gen A",
          availability: "discontinued",
          releaseYear: 2022,
          predecessorSlug: "gen-b",
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [],
          parameters: {},
          retailerListings: [],
        },
        {
          slug: "gen-b",
          category: "launch-monitor",
          brandSlug: "brand",
          brandName: "Brand",
          modelName: "Gen B",
          availability: "current",
          releaseYear: 2024,
          predecessorSlug: "gen-a",
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [],
          parameters: {},
          retailerListings: [],
        },
        {
          slug: "wrong-cat-succ",
          category: "projector",
          brandSlug: "brand",
          brandName: "Brand",
          modelName: "Proj",
          availability: "current",
          releaseYear: 2024,
          predecessorSlug: "gen-a",
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [],
          parameters: {},
          retailerListings: [],
        },
      ],
      softwareCompatibility: [],
      retailers,
      curatedVsPairs: [],
      guides: [],
      hubs: [],
      spaceRequirementPages: [],
    });
    expect(circularResult.success).toBe(false);
    if (!circularResult.success) {
      const messages = circularResult.error.issues.map((i) => i.message).join(" | ");
      expect(messages).toContain("Circular predecessorSlug chain");
      expect(messages).toContain("cross-category predecessor");
    }
  });

  it("rejects hub slugs that collide with guides and space pages for non launch monitors", () => {
    const guide = {
      slug: "golf-simulator-room-size",
      title: "Guide",
      description: "Guide",
      category: "launch-monitor" as const,
      filterPreset: { placement: "overhead" },
    };
    const hub = {
      slug: "golf-simulator-room-size",
      topic: "room-size" as const,
      title: "Hub",
      description: "Hub",
      intro: "Intro",
      sections: [{ heading: "H", paragraphs: ["P"] }],
      faq: [],
    };
    const result = catalogBundleSchema.safeParse({
      generatedAt: "2026-12-07",
      brands: [{ slug: "brand", name: "Brand", websiteUrl: "https://brand.example" }],
      categories: [],
      products: [
        {
          slug: "proj",
          category: "projector",
          brandSlug: "brand",
          brandName: "Brand",
          modelName: "Proj",
          availability: "current",
          releaseYear: 2024,
          predecessorSlug: null,
          msrpUsd: null,
          msrpSource: null,
          baseVendorAnnualUsd: 0,
          lastVerifiedAt: "2026-12-07",
          images: [],
          parameters: {},
          retailerListings: [],
        },
      ],
      softwareCompatibility: [],
      retailers: [],
      curatedVsPairs: [],
      guides: [guide],
      hubs: [hub, { ...hub, slug: "second-hub" }],
      spaceRequirementPages: [{ productSlug: "proj" }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const messages = result.error.issues.map((issue) => issue.message).join(" | ");
      expect(messages).toContain("collides with another hub or guide");
      expect(messages).toContain('Duplicate hub topic "room-size"');
      expect(messages).toContain("only apply to launch monitors");
    }
  });
});
