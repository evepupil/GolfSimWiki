import type { CatalogProduct, CategoryDefinition } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import { buildProductPageJsonLd, resolveOfferPriceUsd } from "../product-structured-data";

const SOURCE = { url: "https://example.com/specs", kind: "official" as const, checkedAt: "2026-12-12" };

const PROJECTOR_CATEGORY: CategoryDefinition = {
  id: "projector",
  name: "Projectors",
  singularName: "Projector",
  pluralName: "Projectors",
  routeSlug: "projectors",
  description: "Short-throw projectors.",
  groups: [{ key: "optics", label: "Optics" }],
  parameters: [
    {
      key: "brightness_lumens",
      label: "Brightness",
      description: "ANSI lumens.",
      group: "optics",
      type: "number",
      unit: "lumens",
    },
  ],
};

function makeProduct(overrides: Partial<CatalogProduct>): CatalogProduct {
  return {
    slug: "optoma-zh450st",
    category: "projector",
    brandSlug: "optoma",
    brandName: "Optoma",
    modelName: "ZH450ST",
    availability: "current",
    releaseYear: null,
    predecessorSlug: null,
    msrpUsd: 1999,
    msrpSource: SOURCE,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-12",
    images: [],
    retailerListings: [],
    parameters: { brightness_lumens: { status: "present", value: 4200, source: SOURCE } },
    ...overrides,
  };
}

function findByType(schemas: readonly Record<string, unknown>[], type: string): Record<string, unknown> | undefined {
  return schemas.find((schema) => schema["@type"] === type);
}

describe("product page JSON-LD (GSC product snippet guard)", () => {
  it("emits a Product with a positive USD offer when the catalog has a price", () => {
    const schemas = buildProductPageJsonLd(makeProduct({}), PROJECTOR_CATEGORY, "Fixed 0.496:1 throw.");

    expect(findByType(schemas, "BreadcrumbList")).toBeDefined();
    const product = findByType(schemas, "Product");
    expect(product?.offers).toEqual({
      "@type": "Offer",
      url: "https://golfsimwiki.com/projectors/optoma-zh450st/",
      priceCurrency: "USD",
      price: 1999,
      availability: "https://schema.org/InStock",
    });
  });

  it("drops the Product block (keeps breadcrumbs) when the catalog price is missing", () => {
    const schemas = buildProductPageJsonLd(
      makeProduct({ msrpUsd: null, msrpSource: null }),
      PROJECTOR_CATEGORY,
      "No price yet.",
    );

    expect(findByType(schemas, "Product")).toBeUndefined();
    expect(findByType(schemas, "BreadcrumbList")).toBeDefined();
  });

  it("drops the Product block for free software instead of publishing a $0 offer", () => {
    const freeSoftware = makeProduct({
      slug: "uneekor-view",
      category: "software",
      brandName: "Uneekor",
      modelName: "Uneekor VIEW",
      msrpUsd: 0,
      softwareBillingMode: "free",
      softwareAnnualUsd: 0,
      softwareLifetimeUsd: null,
    });

    expect(resolveOfferPriceUsd(freeSoftware)).toBeNull();
    expect(findByType(buildProductPageJsonLd(freeSoftware, PROJECTOR_CATEGORY, "Free."), "Product")).toBeUndefined();
  });

  it("falls back to the software annual fee only when it is a positive number", () => {
    expect(resolveOfferPriceUsd({ msrpUsd: null, softwareAnnualUsd: 250 })).toBe(250);
    expect(resolveOfferPriceUsd({ msrpUsd: 0, softwareAnnualUsd: 199 })).toBe(199);
    expect(resolveOfferPriceUsd({ msrpUsd: null, softwareAnnualUsd: 0 })).toBeNull();
    expect(resolveOfferPriceUsd({ msrpUsd: Number.NaN })).toBeNull();
  });
});
