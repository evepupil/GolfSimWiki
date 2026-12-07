import { STANDARD_PARAM_KEYS, type CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import {
  ROOM_PRESETS,
  calculateOpticsLayout,
  calculateSwingClearance,
  calculateThreeYearTco,
  checkProductRoomFit,
  decodeShareState,
  detectObstacleConflicts,
  encodeShareState,
  evaluateRoom,
  evaluateSimBuild,
  formatRedditMarkdown,
  recommendThreeTierBuilds,
  type RoomSpec,
} from "../index.js";
import { TEST_SOURCE, createTestCatalogBundle, missingParam, presentParam } from "./fixtures.js";

describe("Code review 9-point regression suite", () => {
  const baseBundle = createTestCatalogBundle();

  it("1. scales 16:9 projector throw distance by effective full native chip width on 4:3 and 1:1 screens", () => {
    const enc4x3 = baseBundle.products.find((p) => p.slug === "carls-diy-8x8") ?? null; // viewable 2591 x 1943 (4:3)
    const proj16x9 = baseBundle.products.find((p) => p.slug === "benq-th671st") ?? null; // throw 0.69..0.83, native 16:9

    const optics = calculateOpticsLayout(ROOM_PRESETS["single-garage"], undefined, {
      enclosure: enc4x3,
      projector: proj16x9,
    });

    // Full 16:9 chip width needed to fill 1943mm vertical height = round(1943 * 16 / 9) = 3454mm (> 2591mm)
    const expectedEffectiveWidthMm = Math.round(1943 * (16 / 9));
    expect(optics.throwMinMm).toBe(Math.round(0.69 * expectedEffectiveWidthMm));
    expect(optics.throwMaxMm).toBe(Math.round(0.83 * expectedEffectiveWidthMm));
    expect(optics.throwMinMm).toBeGreaterThan(Math.round(0.69 * 2591));
  });

  it("2. keeps ballYMm inside ultra-shallow rooms, clamps lens height below low ceilings, and prevents inverted shadow polygons", () => {
    const shallowLowRoom: RoomSpec = {
      ...ROOM_PRESETS["spare-room"],
      depthMm: 1500,
      ceilingMm: 400,
    };
    const longThrowProj = baseBundle.products.find((p) => p.slug === "generic-long-throw") ?? null;
    const evalResult = evaluateRoom(shallowLowRoom, { projector: longThrowProj });

    expect(evalResult.optics.ballYMm).toBeLessThanOrEqual(shallowLowRoom.depthMm);
    expect(evalResult.optics.projectorLensHeightMm).toBeLessThanOrEqual(shallowLowRoom.ceilingMm);
    // When clamped lens X cannot sit behind ball inside shallow room, shadowZone must not invert
    if (evalResult.blueprint.sideView.projectorLensPoint.xMm <= evalResult.optics.ballYMm) {
      expect(evalResult.blueprint.sideView.shadowZone).toBeNull();
    }
  });

  it("3. clamps oversized side clearances to room width and prevents '0 in Right Offset Needed' labels", () => {
    const oversizedClearanceRoom: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 3048,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: null,
        sideClearanceLeftMm: 4500,
        sideClearanceRightMm: 2000,
      },
    };
    const evalClamped = evaluateRoom(oversizedClearanceRoom);
    expect(evalClamped.swing.usableCenterXMm).toBeLessThanOrEqual(3048);
    expect(evalClamped.swing.hittingPointXMm).toBeLessThanOrEqual(3048);
    for (const rect of evalClamped.blueprint.topView.sideClearanceZones) {
      expect(rect.xMm).toBeGreaterThanOrEqual(0);
      expect(rect.xMm + rect.widthMm).toBeLessThanOrEqual(3048);
    }

    // 3961mm width -> center rounds to 1981mm -> offset === 0 -> must be safe
    const boundaryZeroOffset = calculateSwingClearance({
      ...ROOM_PRESETS["double-garage"],
      widthMm: 3961,
    });
    expect(boundaryZeroOffset.recommendedOffsetMm).toBe(0);
    expect(boundaryZeroOffset.lateralStatus).toBe("safe");

    // 3950mm width -> center = 1975mm -> offset = 6mm (~0.24 in) -> must display "1 in", never "0 in"
    const subInchEval = evaluateRoom({
      ...ROOM_PRESETS["double-garage"],
      widthMm: 3950,
    });
    expect(subInchEval.swing.recommendedOffsetMm).toBe(6);
    const offsetPill = subInchEval.summaryPills.find((p) => p.id === "offset");
    expect(offsetPill?.label).toBe("1 in Right Offset Needed");
    expect(subInchEval.blueprint.topView.hittingOffsetArrow?.label).toContain("1 in");
  });

  it("4. expands top-view swing ellipse for both-handed play and draws symmetric dual-tee offset arrow", () => {
    const wideBothEval = evaluateRoom({
      ...ROOM_PRESETS["double-garage"],
      widthMm: 4500,
      handedness: "both",
    });
    expect(wideBothEval.blueprint.topView.swingEnvelope.radiusXMm).toBe(1981);

    const narrowBothEval = evaluateRoom({
      ...ROOM_PRESETS["single-garage"],
      handedness: "both",
    });
    const arrow = narrowBothEval.blueprint.topView.hittingOffsetArrow;
    expect(arrow).not.toBeNull();
    expect(arrow?.fromXMm).toBe(narrowBothEval.swing.usableCenterXMm - narrowBothEval.swing.recommendedOffsetMm);
    expect(arrow?.toXMm).toBe(narrowBothEval.swing.usableCenterXMm + narrowBothEval.swing.recommendedOffsetMm);
  });

  it("5. avoids treating msrpUsd as lifetime buyout on hybrid software without lifetime price and flags missing software pricing", () => {
    const square = baseBundle.products.find((p) => p.slug === "square-golf");
    if (!square) {
      throw new Error("Missing square-golf fixture");
    }

    const hybridNoLifetime: CatalogProduct = {
      slug: "hybrid-annual-only",
      category: "software",
      brandSlug: "test-sw",
      brandName: "TestSoft",
      modelName: "Hybrid Annual Only",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 250,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      softwareBillingMode: "hybrid",
      softwareAnnualUsd: 250,
      softwareLifetimeUsd: null,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {},
    };

    const hybridTco = calculateThreeYearTco({
      hardwareProducts: [square],
      softwareProduct: hybridNoLifetime,
    });
    expect(hybridTco.chosenSoftwareBillingMode).toBe("annual");
    expect(hybridTco.year1SubscriptionsUsd).toBe(250);
    expect(hybridTco.years2To3SubscriptionsUsd).toBe(500);

    const unpricedSoftware: CatalogProduct = {
      ...hybridNoLifetime,
      slug: "unpriced-sim",
      msrpUsd: null,
      softwareBillingMode: "annual",
      softwareAnnualUsd: 0,
    };
    const unpricedTco = calculateThreeYearTco({
      hardwareProducts: [square],
      softwareProduct: unpricedSoftware,
    });
    expect(unpricedTco.hasMissingMsrp).toBe(true);
    const swLine = unpricedTco.lineItems.find((i) => i.kind === "software_license");
    expect(swLine?.billingNote).not.toContain("Free simulation software");
  });

  it("6. preserves baseVendorAnnualUsd when higher than connector rule, avoids unsupported connect note, and isolates Reddit table slots by category", () => {
    const eyeXo2 = baseBundle.products.find((p) => p.slug === "uneekor-eye-xo2");
    const fsxPlay = baseBundle.products.find((p) => p.slug === "fsx-play");
    const awesomeGolf = baseBundle.products.find((p) => p.slug === "awesome-golf");
    if (!eyeXo2 || !fsxPlay || !awesomeGolf) {
      throw new Error("Missing fixtures");
    }

    // Native rule with $0 connector fee must not erase EYE XO2's $199 baseVendorAnnualUsd
    const mergedBaseTco = calculateThreeYearTco({
      hardwareProducts: [eyeXo2],
      softwareProduct: awesomeGolf,
      softwareCompatibility: [
        {
          launchMonitorSlug: "uneekor-eye-xo2",
          softwareSlug: "awesome-golf",
          supportLevel: "native",
          requiredVendorTierName: null,
          requiredVendorAnnualUsd: 0,
          oneTimeUnlockUsd: 0,
          source: TEST_SOURCE,
        },
      ],
    });
    expect(mergedBaseTco.year1SubscriptionsUsd).toBe(199 + 349);

    // Unsupported rule must fall back to baseVendorAnnualUsd without saying "to connect FSX Play"
    const unsupportedTco = calculateThreeYearTco({
      hardwareProducts: [eyeXo2],
      softwareProduct: fsxPlay,
      softwareCompatibility: [
        {
          launchMonitorSlug: "uneekor-eye-xo2",
          softwareSlug: "fsx-play",
          supportLevel: "unsupported",
          requiredVendorTierName: "Invalid Tier",
          requiredVendorAnnualUsd: 999,
          oneTimeUnlockUsd: 500,
          source: TEST_SOURCE,
        },
      ],
    });
    const vendorSubLine = unsupportedTco.lineItems.find((i) => i.kind === "vendor_subscription");
    expect(vendorSubLine?.year1SubscriptionUsd).toBe(199);
    expect(vendorSubLine?.billingNote).not.toContain("to connect");

    // Same slug across two different categories must not cross-sum in Reddit Markdown
    const baseEnc = baseBundle.products.find((p) => p.slug === "carls-diy-8x8");
    if (!baseEnc) {
      throw new Error("Missing carls-diy-8x8");
    }
    const sharedSlugEnclosure: CatalogProduct = {
      ...baseEnc,
      slug: "pro-suite",
      msrpUsd: 1200,
    };
    const sharedSlugSoftware: CatalogProduct = {
      ...awesomeGolf,
      slug: "pro-suite",
      softwareBillingMode: "one_time",
      softwareLifetimeUsd: 400,
    };
    const collisionBundle = {
      ...baseBundle,
      products: [...baseBundle.products, sharedSlugEnclosure, sharedSlugSoftware],
    };
    const md = formatRedditMarkdown({
      room: ROOM_PRESETS["double-garage"],
      selection: {
        enclosureSlug: "pro-suite",
        softwareSlug: "pro-suite",
      },
      bundle: collisionBundle,
    });
    expect(md).toContain("| Enclosure & Screen | Carl's Place DIY 8.5x8.5 4:3 Enclosure | $1,200 | $0 | $0 | $1,200 |");
    expect(md).toContain("| Sim Software | Awesome Golf Suite | $0 | $400 | $0 | $400 |");
  });

  it("7. flags ultra-thick mats blocking iron swings as danger and filters 3-tier projectors using the tier's chosen mat thickness", () => {
    const platformMat: CatalogProduct = {
      slug: "raised-platform-mat",
      category: "mat",
      brandSlug: "custom",
      brandName: "Custom",
      modelName: "12-inch Raised Platform",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 1500,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.mat.matWidthMm]: presentParam(1524),
        [STANDARD_PARAM_KEYS.mat.matLengthMm]: presentParam(1219),
        [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: presentParam(305),
        [STANDARD_PARAM_KEYS.mat.replaceableHittingStrip]: presentParam(true),
      },
    };

    // Baseline room (2800 - 20 = 2780 >= 2743) can swing driver, but 305mm mat drops effective ceiling to 2495 < 2540 (irons blocked!)
    const fit = checkProductRoomFit(platformMat, {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2800,
      matThicknessMm: 20,
    });
    expect(fit.fits).toBe(false);
    expect(fit.status).toBe("danger");

    // Projector whose rear ray clears shoulder on a 10mm mat (1597mm) but hits shoulder on a 90mm thick mat (1677mm):
    // Lens height = 3048 - 180 = 2868; ballToScreen = 3048; throw = 5350 -> rayHeight = round(3048/5350 * 2868) = 1634mm!
    const borderlineProj: CatalogProduct = {
      slug: "borderline-ray-4k",
      category: "projector",
      brandSlug: "testproj",
      brandName: "TestProj",
      modelName: "Borderline 4K",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 3200,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.projector.throwRatioMin]: presentParam(5350 / 4572),
        [STANDARD_PARAM_KEYS.projector.throwRatioMax]: presentParam(5450 / 4572),
        [STANDARD_PARAM_KEYS.projector.nativeResolution]: presentParam("4K UHD"),
        [STANDARD_PARAM_KEYS.projector.nativeAspectRatio]: presentParam("16:9"),
        [STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift]: presentParam(false),
      },
    };
    const thickTourMat: CatalogProduct = {
      ...platformMat,
      slug: "thick-90mm-tour-mat",
      msrpUsd: 1100,
      parameters: {
        ...platformMat.parameters,
        [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: presentParam(90),
      },
    };
    const customBundle = {
      ...baseBundle,
      products: [...baseBundle.products.filter((p) => p.category !== "mat"), thickTourMat, borderlineProj],
    };
    const tiers = recommendThreeTierBuilds(
      {
        ...ROOM_PRESETS["double-garage"],
        depthMm: 6096,
        ceilingMm: 3048, // 3048 - 90 = 2958 driver safe; lens = 2868 -> adjust ceiling so 10mm mat passes & 90mm fails
        matThicknessMm: 10,
      },
      customBundle,
    );
    const tour = tiers.find((t) => t.tier === "tour");
    expect(tour?.available).toBe(true);
    expect(tour?.selection.projectorSlug).toBe("benq-ak700st");
    expect(tour?.report.checks.find((c) => c.id === "optics_fit")?.status).toBe("safe");
  });

  it("8. warns when narrow-room software lacks disclosed offset aim support and ignores beam heights >= ceilingMm", () => {
    const baseSquare = baseBundle.products.find((p) => p.slug === "square-golf");
    if (!baseSquare) {
      throw new Error("Missing square-golf");
    }
    const undisclosedOffsetSw: CatalogProduct = {
      slug: "mystery-offset-sw",
      category: "software",
      brandSlug: "mystery",
      brandName: "Mystery",
      modelName: "Course Sim",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 200,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      softwareBillingMode: "annual",
      softwareAnnualUsd: 200,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.software.supportsOffsetAim]: missingParam("not_disclosed"),
      },
    };
    const undisclosedOffsetLm: CatalogProduct = {
      ...baseSquare,
      slug: "no-offset-cal-lm",
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration]: missingParam("not_disclosed"),
      },
    };

    const narrowReport = evaluateSimBuild(
      ROOM_PRESETS["single-garage"],
      {
        launchMonitorSlug: "no-offset-cal-lm",
        softwareSlug: "mystery-offset-sw",
      },
      {
        ...baseBundle,
        products: [...baseBundle.products, undisclosedOffsetSw, undisclosedOffsetLm],
      },
    );
    const offsetCheck = narrowReport.checks.find((c) => c.id === "offset_and_handedness");
    expect(offsetCheck?.status).toBe("warn");
    expect(offsetCheck?.details.some((d) => d.includes("not officially disclosed"))).toBe(true);

    // Beam at or above ceilingMm must not produce a fake low_beam_or_duct conflict
    const beamAboveCeilingConflicts = detectObstacleConflicts({
      ...ROOM_PRESETS.basement, // ceilingMm = 2591
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: 2750,
        sideClearanceLeftMm: 0,
        sideClearanceRightMm: 0,
      },
    });
    expect(beamAboveCeilingConflicts.some((c) => c.kind === "low_beam_or_duct")).toBe(false);
  });

  it("9. treats external marketing/tracking query parameters (e.g. ?utm_source=reddit) as a clean initial visit", () => {
    const utmOnly = decodeShareState(
      "https://golfsimwiki.com/calculator?utm_source=reddit&utm_medium=comment&fbclid=IwAR999",
    );
    expect(utmOnly.recoveredFromPartial).toBe(false);
    expect(utmOnly.recoveredFields).toEqual([]);

    const utmParamsObj = decodeShareState(new URLSearchParams({ utm_source: "google", gclid: "xyz" }));
    expect(utmParamsObj.recoveredFromPartial).toBe(false);

    // Full valid share link with appended social tracking parameter also decodes cleanly
    const encoded = encodeShareState({ room: ROOM_PRESETS["double-garage"] });
    const withUtm = decodeShareState(`?${encoded}&utm_source=reddit`);
    expect(withUtm.recoveredFromPartial).toBe(false);
    expect(withUtm.room.widthMm).toBe(ROOM_PRESETS["double-garage"].widthMm);
  });

  it("10. formats obstacle alerts, product elimination reasons, and build audit checks in metric (m / cm) with zero leftover imperial tokens", () => {
    const narrowGarageWithOpener = {
      ...ROOM_PRESETS["single-garage"],
      depthMm: 4267, // 14 ft (eliminates rear radar units)
    };

    const metricEval = evaluateRoom(narrowGarageWithOpener, { unitSystem: "metric" });
    expect(metricEval.obstacles.length).toBeGreaterThan(0);
    const openerConflict = metricEval.obstacles.find((c) => c.kind === "overhead_garage_opener");
    expect(openerConflict?.detail).toContain("cm");
    expect(openerConflict?.detail).toContain("m above mat");
    expect(openerConflict?.detail).not.toMatch(/\b\d+\s*in\b|\d+'\d*"/);

    const r10 = baseBundle.products.find((p) => p.slug === "garmin-approach-r10");
    expect(r10).toBeDefined();
    if (r10) {
      const metricFit = checkProductRoomFit(r10, narrowGarageWithOpener, null, "metric");
      expect(metricFit.fits).toBe(false);
      expect(metricFit.reasons.join(" ")).toContain("m");
      expect(metricFit.reasons.join(" ")).not.toMatch(/\b\d+\s*in\b|\d+'\d*"/);
    }

    const metricBuild = evaluateSimBuild(
      narrowGarageWithOpener,
      {
        launchMonitorSlug: "garmin-approach-r10",
        enclosureSlug: "carls-diy-8x8",
        projectorSlug: "benq-th671st",
        softwareSlug: "gspro",
      },
      baseBundle,
      "metric",
    );
    const imperialLengthPattern = /(?<!\$)\b\d+(?:\.\d+)?\s*in\b(?!\s+Years)|\d+'\d*"/;
    for (const check of metricBuild.checks) {
      expect(check.summary).not.toMatch(imperialLengthPattern);
      for (const line of check.details) {
        expect(line).not.toMatch(imperialLengthPattern);
      }
    }
  });

  it("11. computes 55-degree high-lofted lob wedge trajectory geometry and flags exposed ultra-short-throw ceiling projectors", () => {
    const standardEval = evaluateRoom(ROOM_PRESETS["single-garage"]);
    const wedge = standardEval.blueprint.sideView.wedgeTrajectory;
    expect(wedge.launchAngleDeg).toBe(55);
    expect(wedge.startPoint.xMm).toBe(standardEval.optics.ballYMm);
    expect(wedge.startPoint.xMm).toBeGreaterThan(wedge.endPoint.xMm);
    expect(wedge.startPoint.yMm).toBeGreaterThan(wedge.endPoint.yMm);

    // Ultra-short-throw projector mounted ~1.35 m from screen (~1.7 m ahead of ball) outside a shallow 0.6 m retractable canopy
    const shallowRetractableEnc: CatalogProduct = {
      slug: "shallow-retractable-screen",
      category: "enclosure",
      brandSlug: "test",
      brandName: "TestScreen",
      modelName: "Shallow Retractable Screen",
      availability: "current",
      releaseYear: 2026,
      predecessorSlug: null,
      msrpUsd: 1499,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.enclosure.aspectRatio]: presentParam("4:3"),
        [STANDARD_PARAM_KEYS.enclosure.outerWidthMm]: presentParam(2800),
        [STANDARD_PARAM_KEYS.enclosure.outerHeightMm]: presentParam(2400),
        [STANDARD_PARAM_KEYS.enclosure.outerDepthMm]: presentParam(450),
        [STANDARD_PARAM_KEYS.enclosure.viewableWidthMm]: presentParam(2600),
        [STANDARD_PARAM_KEYS.enclosure.viewableHeightMm]: presentParam(1950),
        [STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm]: presentParam(305),
      },
    };
    const ustCeilingProj: CatalogProduct = {
      slug: "ust-forward-proj",
      category: "projector",
      brandSlug: "testproj",
      brandName: "TestProj",
      modelName: "UST 0.36 Ceiling",
      availability: "current",
      releaseYear: 2026,
      predecessorSlug: null,
      msrpUsd: 1999,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.projector.throwRatioMin]: presentParam(0.35),
        [STANDARD_PARAM_KEYS.projector.throwRatioMax]: presentParam(0.38),
        [STANDARD_PARAM_KEYS.projector.nativeAspectRatio]: presentParam("4:3"),
        [STANDARD_PARAM_KEYS.projector.nativeResolution]: presentParam("1080p"),
        [STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift]: presentParam(false),
      },
    };

    const wedgeRiskEval = evaluateRoom(
      {
        ...ROOM_PRESETS.basement, // ceiling 2591 mm (8'6")
        depthMm: 5486,
      },
      {
        enclosure: shallowRetractableEnc,
        projector: ustCeilingProj,
      },
    );
    expect(wedgeRiskEval.optics.wedgeHitsProjector).toBe(true);
    expect(wedgeRiskEval.blueprint.sideView.wedgeTrajectory.hitsProjector).toBe(true);
  });
});
