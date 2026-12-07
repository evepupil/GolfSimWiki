import { describe, expect, it } from "vitest";
import { buildRetailerOutboundLink } from "./affiliate";
import { compareSourcePriority, findStaleSources, formatMissingReason, pickHighestPrioritySource } from "./missing";
import type { CatalogProduct, RetailerConfig, SoftwareCompatibilityRule, SourceCitation, SourceKind } from "./types";

function makeProduct(slug: string, checkedAt: string): CatalogProduct {
  const citation: SourceCitation = {
    url: `https://example.com/products/${slug}`,
    kind: "official",
    checkedAt,
  };
  return {
    slug,
    category: "launch-monitor",
    brandSlug: "example",
    brandName: "Example",
    modelName: slug,
    availability: "current",
    releaseYear: 2025,
    predecessorSlug: null,
    msrpUsd: 1999,
    msrpSource: citation,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: checkedAt,
    images: [],
    parameters: {},
    retailerListings: [],
  };
}

describe("missing.ts & affiliate.ts", () => {
  it("maps all three missing reasons to exact display strings", () => {
    expect(formatMissingReason("not_disclosed")).toBe("Not disclosed by manufacturer");
    expect(formatMissingReason("conflicting")).toBe("Conflicting official specs");
    expect(formatMissingReason("not_applicable")).toBe("N/A");
  });

  it("orders source kinds strictly as official > manual > retailer > review", () => {
    const unordered: SourceKind[] = ["review", "retailer", "official", "manual"];
    const sorted = [...unordered].sort(compareSourcePriority);
    expect(sorted).toEqual(["official", "manual", "retailer", "review"]);

    const top = pickHighestPrioritySource([
      { url: "https://rainorshinegolf.com/p", kind: "retailer", checkedAt: "2026-12-07" },
      { url: "https://garmin.com/manual.pdf", kind: "manual", checkedAt: "2026-11-01" },
      { url: "https://garmin.com/r10", kind: "official", checkedAt: "2026-10-15" },
    ]);
    expect(top?.kind).toBe("official");
  });

  it("flags MSRP and software compatibility sources strictly older than maxAgeDays (default 30)", () => {
    const products: CatalogProduct[] = [
      makeProduct("fresh-unit", "2026-11-07"), // exactly 30 days before 2026-12-07 -> fresh
      makeProduct("stale-unit", "2026-11-06"), // 31 days before 2026-12-07 -> stale
    ];
    const softwareCompatibility: SoftwareCompatibilityRule[] = [
      {
        launchMonitorSlug: "stale-unit",
        softwareSlug: "gspro",
        supportLevel: "native",
        requiredVendorTierName: "Gold",
        requiredVendorAnnualUsd: 499,
        oneTimeUnlockUsd: 0,
        source: {
          url: "https://example.com/pricing",
          kind: "official",
          checkedAt: "2026-10-01",
        },
      },
    ];

    const stale = findStaleSources({ products, softwareCompatibility }, "2026-12-07");
    expect(stale).toHaveLength(2);
    expect(stale[0]).toMatchObject({
      kind: "product_msrp",
      productSlug: "stale-unit",
      ageDays: 31,
    });
    expect(stale[1]).toMatchObject({
      kind: "software_compatibility",
      launchMonitorSlug: "stale-unit",
      softwareSlug: "gspro",
    });
  });

  it("returns clean outbound URL when affiliateTag is empty and sponsored link when populated", () => {
    const retailers: RetailerConfig[] = [
      {
        id: "amazon",
        name: "Amazon",
        domains: ["amazon.com"],
        priority: 1,
        affiliateParamName: "tag",
        affiliateTag: "",
      },
      {
        id: "shop-indoor-golf",
        name: "Shop Indoor Golf",
        domains: ["shopindoorgolf.com"],
        priority: 2,
        affiliateParamName: "aff",
        affiliateTag: "golfsimwiki",
      },
      {
        id: "carls-place",
        name: "Carl's Place",
        domains: ["carlofet.com"],
        priority: 3,
        affiliateTag: "gsw-partner",
        urlTemplate: "https://partner.carlofet.com/track?id={tag}&dest={encodedUrl}",
      },
    ];

    const cleanAmazon = buildRetailerOutboundLink(
      {
        retailerId: "amazon",
        url: "https://www.amazon.com/dp/B098765432",
        checkedAt: "2026-12-07",
      },
      retailers,
    );
    expect(cleanAmazon).toEqual({
      retailerId: "amazon",
      retailerName: "Amazon",
      url: "https://www.amazon.com/dp/B098765432",
      rel: "noopener noreferrer",
      isSponsored: false,
      label: "Check Latest Price at Amazon",
    });

    const taggedQuery = buildRetailerOutboundLink(
      {
        retailerId: "shop-indoor-golf",
        url: "https://shopindoorgolf.com/products/bushnell-launch-pro",
        checkedAt: "2026-12-07",
      },
      retailers,
    );
    expect(taggedQuery.url).toBe("https://shopindoorgolf.com/products/bushnell-launch-pro?aff=golfsimwiki");
    expect(taggedQuery.rel).toBe("sponsored nofollow noopener noreferrer");
    expect(taggedQuery.isSponsored).toBe(true);

    const templated = buildRetailerOutboundLink(
      {
        retailerId: "carls-place",
        url: "https://shop.carlofet.com/launch-monitors",
        checkedAt: "2026-12-07",
      },
      retailers,
    );
    expect(templated.url).toBe(
      "https://partner.carlofet.com/track?id=gsw-partner&dest=https%3A%2F%2Fshop.carlofet.com%2Flaunch-monitors",
    );
    expect(templated.rel).toBe("sponsored nofollow noopener noreferrer");
    expect(templated.isSponsored).toBe(true);
  });

  it("blocks non-https schemes, embedded credentials, spoofed domains, and preserves ?query/#hash in templates", () => {
    const retailers: RetailerConfig[] = [
      {
        id: "amazon",
        name: "Amazon",
        domains: ["amazon.com"],
        priority: 1,
        affiliateParamName: "tag",
        affiliateTag: "",
      },
      {
        id: "carls-place",
        name: "Carl's Place",
        domains: ["carlofet.com"],
        priority: 2,
        affiliateTag: "gsw",
        urlTemplate: "{url}?aff={tag}",
      },
      {
        id: "wrapper-tracker",
        name: "Wrapper Tracker",
        domains: ["shopindoorgolf.com"],
        priority: 3,
        affiliateTag: "gsw",
        urlTemplate: "https://tracker.example.com/click?dest={url}&id={tag}",
      },
      {
        id: "unsafe-template",
        name: "Unsafe",
        domains: ["playbetter.com"],
        priority: 4,
        affiliateTag: "gsw",
        urlTemplate: "http://insecure.example.com/out?u={encodedUrl}",
      },
    ];

    // Dangerous schemes blocked even when affiliateTag is empty or retailer is unknown
    expect(() =>
      buildRetailerOutboundLink(
        { retailerId: "amazon", url: "javascript:alert(1)", checkedAt: "2026-12-07" },
        retailers,
      ),
    ).toThrow();
    expect(() =>
      buildRetailerOutboundLink(
        { retailerId: "unknown-store", url: "data:text/html,<h1>x</h1>", checkedAt: "2026-12-07" },
        retailers,
      ),
    ).toThrow();
    expect(() =>
      buildRetailerOutboundLink(
        { retailerId: "amazon", url: "http://www.amazon.com/dp/B098765432", checkedAt: "2026-12-07" },
        retailers,
      ),
    ).toThrow();
    expect(() =>
      buildRetailerOutboundLink(
        {
          retailerId: "amazon",
          url: "https://phish:secret@www.amazon.com/dp/B098765432",
          checkedAt: "2026-12-07",
        },
        retailers,
      ),
    ).toThrow();

    // Domain allowlist blocks phishing lookalikes
    expect(() =>
      buildRetailerOutboundLink(
        {
          retailerId: "amazon",
          url: "https://evil-amazon.com/dp/B098765432",
          checkedAt: "2026-12-07",
        },
        retailers,
      ),
    ).toThrow();

    // {url}?aff={tag} with existing ?query and #hash merges query safely before #hash
    const inPlaceWithQueryAndHash = buildRetailerOutboundLink(
      {
        retailerId: "carls-place",
        url: "https://shop.carlofet.com/enclosures?size=10x10#dimensions",
        checkedAt: "2026-12-07",
      },
      retailers,
    );
    expect(inPlaceWithQueryAndHash.url).toBe("https://shop.carlofet.com/enclosures?size=10x10&aff=gsw#dimensions");

    // Wrapper template using {url} in query encodes inner ?query and #hash without losing outer params
    const wrappedWithQueryAndHash = buildRetailerOutboundLink(
      {
        retailerId: "wrapper-tracker",
        url: "https://shopindoorgolf.com/products/sig10?mat=softy#specs",
        checkedAt: "2026-12-07",
      },
      retailers,
    );
    const parsedWrapped = new URL(wrappedWithQueryAndHash.url);
    expect(parsedWrapped.searchParams.get("dest")).toBe("https://shopindoorgolf.com/products/sig10?mat=softy#specs");
    expect(parsedWrapped.searchParams.get("id")).toBe("gsw");

    // Unsafe non-https urlTemplate rejected
    expect(() =>
      buildRetailerOutboundLink(
        {
          retailerId: "unsafe-template",
          url: "https://www.playbetter.com/products/garmin-r10",
          checkedAt: "2026-12-07",
        },
        retailers,
      ),
    ).toThrow();
  });
});
