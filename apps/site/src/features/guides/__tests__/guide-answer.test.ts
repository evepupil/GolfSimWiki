import type { CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import { buildGuideAnswer } from "../guide-answer";

function model(slug: string, msrpUsd: number | null): CatalogProduct {
  return {
    slug,
    category: "launch-monitor",
    brandSlug: "brand",
    brandName: "Brand",
    modelName: slug.toUpperCase(),
    availability: "current",
    releaseYear: 2025,
    predecessorSlug: null,
    msrpUsd,
    msrpSource: null,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-12",
    images: [],
    parameters: {},
    retailerListings: [],
  };
}

const category = { singularName: "Launch Monitor", pluralName: "Launch Monitors" };
const nameOf = (product: CatalogProduct): string => product.modelName;

describe("buildGuideAnswer", () => {
  it("states the ceiling allowance first for ceiling scenarios", () => {
    const answer = buildGuideAnswer({ category, matched: [model("a", 500)], ceilingMm: 2438, nameOf });
    expect(answer.startsWith(`Under an 8'0" (2.44 m) ceiling`)).toBe(true);
    expect(answer).toContain("can swing irons");
    expect(answer).toContain("1 launch monitor in the catalog matches.");
  });

  it("spans prices from cheapest to most expensive and skips unpriced models", () => {
    const answer = buildGuideAnswer({
      category,
      matched: [model("mid", 1500), model("low", 499.99), model("none", null), model("high", 3000)],
      ceilingMm: null,
      nameOf,
    });
    expect(answer).toBe("4 launch monitors in the catalog match. List prices run from $499.99 (LOW) to $3,000 (HIGH).");
  });

  it("says so when nothing matches", () => {
    expect(buildGuideAnswer({ category, matched: [], ceilingMm: null, nameOf })).toBe(
      "No launch monitors in the catalog match these criteria yet.",
    );
  });
});
