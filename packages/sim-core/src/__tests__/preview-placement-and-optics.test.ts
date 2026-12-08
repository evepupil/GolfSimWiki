import { STANDARD_PARAM_KEYS, type CatalogBundle, type CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import {
  CUSTOM_THROW_RATIO_BOUNDS,
  ROOM_PRESETS,
  calculateOpticsLayout,
  decodeShareState,
  encodeShareState,
  evaluateRoom,
  evaluateSimBuild,
  formatRedditMarkdown,
  recommendThreeTierBuilds,
  type RoomSpec,
  type SimBuildSelection,
} from "../index.js";
import { TEST_SOURCE, createTestCatalogBundle, missingParam, presentParam } from "./fixtures.js";

function makeMonitor(
  slug: string,
  overrides: Partial<CatalogProduct> & { parameters?: CatalogProduct["parameters"] } = {},
): CatalogProduct {
  return {
    slug,
    category: "launch-monitor",
    brandSlug: "test",
    brandName: "TestLM",
    modelName: slug,
    availability: "current",
    releaseYear: 2025,
    predecessorSlug: null,
    msrpUsd: 999,
    msrpSource: TEST_SOURCE,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-08",
    images: [],
    retailerListings: [],
    ...overrides,
    parameters: {
      ...(overrides.parameters ?? {}),
    },
  };
}

function makeFixedProjector(slug: string, throwRatio: number, lensShift = false): CatalogProduct {
  return {
    slug,
    category: "projector",
    brandSlug: "testproj",
    brandName: "TestProj",
    modelName: slug,
    availability: "current",
    releaseYear: 2025,
    predecessorSlug: null,
    msrpUsd: 1199,
    msrpSource: TEST_SOURCE,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-08",
    images: [],
    retailerListings: [],
    parameters: {
      [STANDARD_PARAM_KEYS.projector.throwRatioMin]: presentParam(throwRatio),
      [STANDARD_PARAM_KEYS.projector.throwRatioMax]: presentParam(throwRatio),
      [STANDARD_PARAM_KEYS.projector.nativeAspectRatio]: presentParam("16:9"),
      [STANDARD_PARAM_KEYS.projector.nativeResolution]: presentParam("1080p"),
      [STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift]: presentParam(lensShift),
    },
  };
}

describe("Launch monitor blueprint placement, overhead collision & custom throw ratio", () => {
  const baseBundle = createTestCatalogBundle();

  it("outputs rear, side, and overhead placement geometry, distance labels, hitting zones, and side-view units", () => {
    const mlm2Pro = makeMonitor("rapsodo-mlm2pro", {
      brandName: "Rapsodo",
      modelName: "MLM2PRO",
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("behind_ball"),
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("hybrid"),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: presentParam(2438),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(1981), // 6' 6"
      },
    });

    const blpI = makeMonitor("bushnell-launch-pro-i", {
      brandName: "Bushnell",
      modelName: "Launch Pro i",
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("side_floor"),
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("photometric"),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(406), // 16"
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: presentParam(178), // 7"
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: presentParam(254), // 10"
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: presentParam(false),
      },
    });

    const falcon = makeMonitor("foresight-falcon", {
      brandName: "Foresight Sports",
      modelName: "Falcon",
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("overhead"),
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("photometric"),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm]: presentParam(3658),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: presentParam(4572),
        [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: presentParam(2896),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(1067), // 3' 6"
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: presentParam(1499), // 59"
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: presentParam(711), // 28"
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: presentParam(true),
      },
    });

    // 1. Rear radar in 18' single garage -> 6' 6" behind ball + side-view radar unit
    const rearEval = evaluateRoom(ROOM_PRESETS["single-garage"], { launchMonitor: mlm2Pro });
    const rearPlace = rearEval.blueprint.topView.launchMonitorPlacement;
    expect(rearPlace.placementKind).toBe("rear");
    expect(rearPlace.isDistanceEstimated).toBe(false);
    expect(rearPlace.distanceLabel).toBe("6' 6\" behind ball");
    expect(rearPlace.hittingZoneRect).toBeNull();
    expect(rearPlace.distanceAnchorLine).not.toBeNull();
    expect(rearEval.blueprint.sideView.launchMonitorZone).not.toBeNull();

    // 2. Side camera in single garage -> 16" beside ball + 7" x 10" hitting zone
    const sideEval = evaluateRoom(ROOM_PRESETS["single-garage"], { launchMonitor: blpI });
    const sidePlace = sideEval.blueprint.topView.launchMonitorPlacement;
    expect(sidePlace.placementKind).toBe("side");
    expect(sidePlace.isDistanceEstimated).toBe(false);
    expect(sidePlace.distanceLabel).toBe('16" beside ball');
    expect(sidePlace.hittingZoneRect?.widthMm).toBe(178);
    expect(sidePlace.hittingZoneRect?.heightMm).toBe(254);
    expect(sidePlace.hittingZoneLabel).toBe('7" × 10" Zone');
    expect(sideEval.blueprint.sideView.launchMonitorZone).toBeNull();

    // 3. Undisclosed distance prefixes with "~"
    const blpUndisclosed = makeMonitor("blp-undisclosed", {
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("side_floor"),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: missingParam("not_disclosed"),
      },
    });
    const estEval = evaluateRoom(ROOM_PRESETS["single-garage"], { launchMonitor: blpUndisclosed });
    expect(estEval.blueprint.topView.launchMonitorPlacement.isDistanceEstimated).toBe(true);
    expect(estEval.blueprint.topView.launchMonitorPlacement.distanceLabel).toMatch(/^~/);

    // 4. Overhead monitor in spacious double garage (10' ceiling) -> 3' 6" ahead / 10' 0" mount + 59" x 28" zone
    const overheadEval = evaluateRoom({ ...ROOM_PRESETS["double-garage"], ceilingMm: 3048 }, { launchMonitor: falcon });
    const overheadPlace = overheadEval.blueprint.topView.launchMonitorPlacement;
    expect(overheadPlace.placementKind).toBe("overhead");
    expect(overheadPlace.distanceLabel).toBe("3' 6\" ahead / 10' 0\" mount");
    expect(overheadPlace.hittingZoneRect?.widthMm).toBe(1499);
    expect(overheadPlace.hittingZoneRect?.heightMm).toBe(711);
    expect(overheadEval.blueprint.sideView.launchMonitorZone?.rect.yMm).toBe(0);

    // 5. Metric formatting outputs zero imperial symbols
    const metricOverhead = evaluateRoom(
      { ...ROOM_PRESETS["double-garage"], ceilingMm: 3048 },
      { launchMonitor: falcon, unitSystem: "metric" },
    );
    const metricLabel = metricOverhead.blueprint.topView.launchMonitorPlacement.distanceLabel ?? "";
    expect(metricLabel).toContain("m");
    expect(metricLabel).not.toMatch(/['"]/);
  });

  it("detects overhead monitor vs ceiling projector mount collisions (danger, warn, and clear)", () => {
    const eyeXo = makeMonitor("uneekor-eye-xo", {
      brandName: "Uneekor",
      modelName: "EYE XO",
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("overhead"),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm]: presentParam(3962),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: presentParam(4877),
        [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(1067),
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: presentParam(305),
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: presentParam(406),
      },
    });
    const ust0496 = makeFixedProjector("optoma-gt2000hdr", 0.496);
    const standardShortThrow = baseBundle.products.find((p) => p.slug === "benq-th671st");
    if (!standardShortThrow) {
      throw new Error("Missing benq-th671st fixture");
    }

    // 1. Direct overlap in 4:3 bay (single garage) -> danger in optics, summary pills, and build compatibility
    const clashEval = evaluateRoom(ROOM_PRESETS["single-garage"], {
      launchMonitor: eyeXo,
      projector: ust0496,
    });
    expect(clashEval.optics.overheadMonitorCollision?.status).toBe("danger");
    expect(clashEval.optics.overheadMonitorCollision?.gapMm).toBeLessThan(0);
    expect(clashEval.optics.overheadMonitorCollision?.zoomCanAvoid).toBe(false);
    expect(clashEval.summaryPills.some((p) => p.id === "overhead-collision" && p.status === "danger")).toBe(true);
    expect(clashEval.blueprint.sideView.annotations.some((a) => a.id === "overhead-collision")).toBe(true);

    const clashBundle: CatalogBundle = {
      ...baseBundle,
      products: [...baseBundle.products, eyeXo, ust0496],
    };
    const clashBuild = evaluateSimBuild(
      ROOM_PRESETS["single-garage"],
      { launchMonitorSlug: "uneekor-eye-xo", projectorSlug: "optoma-gt2000hdr" },
      clashBundle,
    );
    const opticsCheck = clashBuild.checks.find((c) => c.id === "optics_fit");
    expect(opticsCheck?.status).toBe("danger");
    expect(opticsCheck?.summary).toContain("collides");

    // 2. Tight clearance (< 254 mm) in 16:9 double garage with 0.496 UST -> warn
    const tightEval = evaluateRoom(ROOM_PRESETS["double-garage"], {
      launchMonitor: eyeXo,
      projector: ust0496,
    });
    expect(tightEval.optics.overheadMonitorCollision?.status).toBe("warn");
    expect(tightEval.optics.overheadMonitorCollision?.gapMm).toBeGreaterThanOrEqual(0);
    expect(tightEval.optics.overheadMonitorCollision?.gapMm).toBeLessThan(254);
    expect(tightEval.summaryPills.some((p) => p.id === "overhead-collision" && p.status === "warn")).toBe(true);

    // 3. Longer short-throw (BenQ TH671ST 0.69-0.83) clears cleanly -> safe
    const clearEval = evaluateRoom(ROOM_PRESETS["double-garage"], {
      launchMonitor: eyeXo,
      projector: standardShortThrow,
    });
    expect(clearEval.optics.overheadMonitorCollision?.status).toBe("safe");
    expect(clearEval.optics.overheadMonitorCollision?.gapMm).toBeGreaterThanOrEqual(254);
    expect(clearEval.summaryPills.some((p) => p.id === "overhead-collision")).toBe(false);

    // 4. Tier recommender avoids colliding UST projector when pairing overhead monitor
    const doubleBundle: CatalogBundle = {
      ...baseBundle,
      products: [...baseBundle.products.filter((p) => p.category !== "projector"), ust0496, standardShortThrow],
    };
    const tiers = recommendThreeTierBuilds({ ...ROOM_PRESETS["double-garage"], ceilingMm: 3048 }, doubleBundle);
    const tour = tiers.find((t) => t.tier === "tour");
    expect(tour?.available).toBe(true);
    expect(tour?.report.roomEvaluation.optics.overheadMonitorCollision?.status).not.toBe("danger");
  });

  it("applies custom throw ratio when no projector is chosen and round-trips tr query param safely", () => {
    const room: RoomSpec = ROOM_PRESETS["single-garage"];
    const customOptics = calculateOpticsLayout(room, undefined, { customThrowRatio: 0.65 });
    expect(customOptics.isCustomThrowRatio).toBe(true);
    expect(customOptics.throwRatioMin).toBe(0.65);
    expect(customOptics.throwRatioMax).toBe(0.65);
    expect(customOptics.throwMinMm).toBe(customOptics.throwMaxMm);
    expect(customOptics.throwMinMm).toBe(Math.round(0.65 * customOptics.screenViewableWidthMm));

    // When a catalog projector IS provided, projector overrides customThrowRatio
    const proj = baseBundle.products.find((p) => p.slug === "benq-th671st");
    if (!proj) {
      throw new Error("Missing benq-th671st fixture");
    }
    const overriddenOptics = calculateOpticsLayout(room, undefined, {
      projector: proj,
      customThrowRatio: 0.65,
    });
    expect(overriddenOptics.isCustomThrowRatio).toBe(false);
    expect(overriddenOptics.throwRatioMin).toBe(0.69);

    // Custom throw ratio triggers overhead collision when set too short (e.g. 0.42)
    const eyeXo2 = baseBundle.products.find((p) => p.slug === "uneekor-eye-xo2");
    if (!eyeXo2) {
      throw new Error("Missing uneekor-eye-xo2 fixture");
    }
    const customClash = evaluateRoom(
      { ...ROOM_PRESETS["double-garage"], ceilingMm: 3048 },
      { launchMonitor: eyeXo2, customThrowRatio: 0.42 },
    );
    expect(customClash.optics.isCustomThrowRatio).toBe(true);
    expect(customClash.optics.overheadMonitorCollision?.status).toBe("danger");

    // share-codec round-trip for tr
    const selection: SimBuildSelection = {
      launchMonitorSlug: "garmin-approach-r10",
      customThrowRatio: 0.65,
    };
    const encoded = encodeShareState({ room, selection });
    expect(new URLSearchParams(encoded).get("tr")).toBe("0.65");

    const decoded = decodeShareState(`https://golfsimwiki.com/calculator/?${encoded}`);
    expect(decoded.recoveredFromPartial).toBe(false);
    expect(decoded.selection.customThrowRatio).toBe(0.65);

    // Backwards compatibility with legacy share URLs omitting tr
    const legacyUrl = "?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1&lm=garmin-approach-r10";
    const legacyDecoded = decodeShareState(legacyUrl);
    expect(legacyDecoded.recoveredFromPartial).toBe(false);
    expect(legacyDecoded.selection.customThrowRatio).toBeUndefined();

    // Out-of-bounds or invalid tr triggers partial recovery without crashing
    const minTr = CUSTOM_THROW_RATIO_BOUNDS.min;
    const maxTr = CUSTOM_THROW_RATIO_BOUNDS.max;
    const invalidTrDecoded = decodeShareState(
      `?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1&tr=${String(maxTr + 1)}`,
    );
    expect(invalidTrDecoded.recoveredFromPartial).toBe(true);
    expect(invalidTrDecoded.recoveredFields).toContain("tr");
    expect(invalidTrDecoded.selection.customThrowRatio).toBeUndefined();

    const validBoundaryDecoded = decodeShareState(
      `?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1&tr=${String(minTr)}`,
    );
    expect(validBoundaryDecoded.recoveredFromPartial).toBe(false);
    expect(validBoundaryDecoded.selection.customThrowRatio).toBe(minTr);

    // Reddit Markdown prints Custom Throw when customThrowRatio is active
    const md = formatRedditMarkdown({
      room,
      selection: { customThrowRatio: 0.65 },
      bundle: baseBundle,
    });
    expect(md).toContain("| Projector | Custom Throw (0.65:1) |");
  });
});
