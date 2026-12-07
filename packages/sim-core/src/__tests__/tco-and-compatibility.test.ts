import { describe, expect, it } from "vitest";
import {
  COMPATIBILITY_CHECK_IDS,
  ROOM_PRESETS,
  calculateThreeYearTco,
  evaluateSimBuild,
  recommendThreeTierBuilds,
  type RoomSpec,
} from "../index.js";
import { createTestCatalogBundle, missingParam } from "./fixtures.js";

describe("calculateThreeYearTco", () => {
  const bundle = createTestCatalogBundle();
  const blp = bundle.products.find((p) => p.slug === "bushnell-launch-pro");
  const square = bundle.products.find((p) => p.slug === "square-golf");
  const gspro = bundle.products.find((p) => p.slug === "gspro");
  const awesomeGolf = bundle.products.find((p) => p.slug === "awesome-golf");
  const fsxPlay = bundle.products.find((p) => p.slug === "fsx-play");

  it("exposes mandatory Bushnell Gold ($599/yr) + GSPro ($250/yr) 3-year total vs $0-vendor-fee monitor", () => {
    if (!blp || !square || !gspro) {
      throw new Error("Missing test products");
    }

    const blpTco = calculateThreeYearTco({
      hardwareProducts: [blp],
      softwareProduct: gspro,
      softwareCompatibility: bundle.softwareCompatibility,
    });

    expect(blpTco.upfrontHardwareUsd).toBe(1999);
    expect(blpTco.year1SubscriptionsUsd).toBe(599 + 250); // 849
    expect(blpTco.year1TotalUsd).toBe(2848);
    expect(blpTco.years2To3SubscriptionsUsd).toBe((599 + 250) * 2); // 1698
    expect(blpTco.threeYearTotalUsd).toBe(4546);

    const squareTco = calculateThreeYearTco({
      hardwareProducts: [square],
      softwareProduct: gspro,
      softwareCompatibility: bundle.softwareCompatibility,
    });

    expect(squareTco.upfrontHardwareUsd).toBe(699);
    expect(squareTco.year1SubscriptionsUsd).toBe(250);
    expect(squareTco.years2To3SubscriptionsUsd).toBe(500);
    expect(squareTco.threeYearTotalUsd).toBe(1449);
  });

  it("includes one-time hardware unlock fees and picks cheaper 3-year option for hybrid software", () => {
    if (!blp || !square || !awesomeGolf || !fsxPlay) {
      throw new Error("Missing test products");
    }

    // Bushnell Launch Pro ($1999) + FSX Play ($1500 lifetime buyout) + $1500 club unlock + $599/yr Gold
    const fsxTco = calculateThreeYearTco({
      hardwareProducts: [blp],
      softwareProduct: fsxPlay,
      softwareCompatibility: bundle.softwareCompatibility,
    });
    expect(fsxTco.oneTimeUnlockUsd).toBe(1500);
    expect(fsxTco.upfrontHardwareUsd).toBe(1999 + 1500); // 3499
    expect(fsxTco.year1SubscriptionsUsd).toBe(599 + 1500); // Gold Yr1 + FSX one-time license
    expect(fsxTco.years2To3SubscriptionsUsd).toBe(599 * 2); // FSX years 2-3 = $0!
    expect(fsxTco.threeYearTotalUsd).toBe(3499 + 2099 + 1198); // 6796

    // Hybrid Awesome Golf: $160/yr ($480 over 3 yrs) vs $349 lifetime -> selects $349 one_time!
    const hybridTco = calculateThreeYearTco({
      hardwareProducts: [square],
      softwareProduct: awesomeGolf,
      softwareCompatibility: bundle.softwareCompatibility,
    });
    expect(hybridTco.chosenSoftwareBillingMode).toBe("one_time");
    expect(hybridTco.year1SubscriptionsUsd).toBe(349);
    expect(hybridTco.years2To3SubscriptionsUsd).toBe(0);
    expect(hybridTco.threeYearTotalUsd).toBe(699 + 349);
  });
});

describe("evaluateSimBuild & recommendThreeTierBuilds", () => {
  const bundle = createTestCatalogBundle();

  it("flags rear radar depth failure, thick mat ceiling shortfall, and unsupported software in 10'x16'x9' garage", () => {
    const shortSingleGarage: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      depthMm: 4877, // 16'0" — too shallow for 12" buffer + 8' flight + 8' Garmin R10 rear radar (5181 mm)!
      golferHeightMm: 1880, // 6'2"
      obstacles: {
        ...ROOM_PRESETS["single-garage"].obstacles,
        hasOverheadGarageOpener: false,
      },
    };

    const report = evaluateSimBuild(
      shortSingleGarage,
      {
        launchMonitorSlug: "garmin-approach-r10",
        enclosureSlug: "sig10-enclosure", // 10'8" wide — too wide for 10'0" garage!
        projectorSlug: "benq-ak700st", // 4K projector -> triggers 4K dGPU reminder
        matSlug: "sigpro-softy", // 64mm thick mat -> pushes 6'2" golfer below driver ceiling
        softwareSlug: "gspro",
      },
      bundle,
    );

    expect(report.checks.map((c) => c.id)).toEqual(COMPATIBILITY_CHECK_IDS);
    expect(report.overallStatus).toBe("danger");

    const spaceCheck = report.checks.find((c) => c.id === "space_fit");
    expect(spaceCheck?.status).toBe("danger");
    expect(spaceCheck?.details.some((d) => d.includes("Rear radar requires"))).toBe(true);
    expect(spaceCheck?.details.some((d) => d.includes("Enclosure outer width"))).toBe(true);

    const pcCheck = report.checks.find((c) => c.id === "pc_and_budget");
    expect(pcCheck?.status).toBe("warn");
    expect(pcCheck?.summary).toContain("4K dGPU PC needed");
  });

  it("flags unsupported software combinations and resolves overhead opener when jackshaft accessory is selected", () => {
    const reportUnsupported = evaluateSimBuild(
      ROOM_PRESETS["single-garage"],
      {
        launchMonitorSlug: "square-golf",
        enclosureSlug: "carls-diy-8x8",
        projectorSlug: "benq-th671st",
        matSlug: "standard-stance-mat",
        softwareSlug: "fsx-play", // unsupported on Square Golf + lacks offset aim!
        accessorySlug: "liftmaster-8500w",
      },
      bundle,
    );

    const swCheck = reportUnsupported.checks.find((c) => c.id === "software_link");
    expect(swCheck?.status).toBe("danger");

    const spaceCheck = reportUnsupported.checks.find((c) => c.id === "space_fit");
    expect(spaceCheck?.details.some((d) => d.includes("resolved by LiftMaster"))).toBe(true);
  });

  it("recommends 3 distinct fitting tiers in a spacious double garage and gracefully omits overhead tour tier in an 8'6\" basement", () => {
    const spaciousGarage: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 3048,
    };
    const doubleTiers = recommendThreeTierBuilds(spaciousGarage, bundle);
    expect(doubleTiers).toHaveLength(3);
    expect(doubleTiers.every((t) => t.available)).toBe(true);

    const monitorSlugs = doubleTiers.map((t) => t.selection.launchMonitorSlug);
    expect(new Set(monitorSlugs).size).toBe(3);
    expect(doubleTiers.find((t) => t.tier === "tour")?.selection.launchMonitorSlug).toBe("uneekor-eye-xo2");

    // In 8'6" (2591 mm) basement, EYE XO2 requires 9'6" (2896 mm) ceiling, so tour tier is gracefully marked unavailable
    const basementTiers = recommendThreeTierBuilds(ROOM_PRESETS.basement, bundle);
    const budgetTier = basementTiers.find((t) => t.tier === "budget");
    const midTier = basementTiers.find((t) => t.tier === "mid");
    const tourTier = basementTiers.find((t) => t.tier === "tour");

    expect(budgetTier?.available).toBe(true);
    // In 16' basement, Garmin R10 (needs 17' with buffer) is automatically filtered out in favor of Square Golf!
    expect(budgetTier?.selection.launchMonitorSlug).toBe("square-golf");
    expect(midTier?.available).toBe(true);
    expect(tourTier?.available).toBe(false);
    expect(tourTier?.unavailableReason).toContain("ceiling height");
  });

  it("handles both-handed side-monitor warnings, baseVendorAnnualUsd without 3rd-party software, missing depth specs, and unplayable tiny rooms", () => {
    const eyeXo2 = bundle.products.find((p) => p.slug === "uneekor-eye-xo2");
    if (!eyeXo2) {
      throw new Error("Missing uneekor-eye-xo2");
    }

    // No 3rd-party software selected -> uses baseVendorAnnualUsd ($199/yr)
    const baseTco = calculateThreeYearTco({
      hardwareProducts: [eyeXo2],
    });
    expect(baseTco.year1SubscriptionsUsd).toBe(199);
    expect(baseTco.years2To3SubscriptionsUsd).toBe(398);
    expect(baseTco.threeYearTotalUsd).toBe(11000 + 597);

    // Side floor monitor in a both-handed double garage triggers reposition warning
    const bothHandsSideReport = evaluateSimBuild(
      { ...ROOM_PRESETS["double-garage"], ceilingMm: 3048, handedness: "both" },
      { launchMonitorSlug: "bushnell-launch-pro", softwareSlug: "gspro" },
      bundle,
    );
    const offsetCheck = bothHandsSideReport.checks.find((c) => c.id === "offset_and_handedness");
    expect(offsetCheck?.status).toBe("warn");
    expect(offsetCheck?.summary).toContain("manual repositioning");

    // Product with conflicting min_room_depth_mm and undisclosed MSRP triggers cautious warn
    const bundleWithMissing = {
      ...bundle,
      products: [
        ...bundle.products,
        {
          ...eyeXo2,
          slug: "mystery-monitor",
          msrpUsd: null,
          parameters: {
            min_room_depth_mm: missingParam("conflicting"),
          },
        },
      ],
    };
    const mysteryReport = evaluateSimBuild(
      { ...ROOM_PRESETS["double-garage"], ceilingMm: 3048 },
      { launchMonitorSlug: "mystery-monitor" },
      bundleWithMissing,
    );
    expect(mysteryReport.tco.hasMissingMsrp).toBe(true);
    expect(mysteryReport.checks.find((c) => c.id === "space_fit")?.status).toBe("warn");
    expect(mysteryReport.checks.find((c) => c.id === "pc_and_budget")?.status).toBe("warn");

    // Ultra-tiny unplayable closet (7' W x 10' D x 7'6" H) -> all 3 tiers gracefully unavailable with explanation
    const closetTiers = recommendThreeTierBuilds(
      {
        ...ROOM_PRESETS["spare-room"],
        widthMm: 2134,
        depthMm: 3048,
        ceilingMm: 2286,
      },
      bundle,
    );
    expect(closetTiers).toHaveLength(3);
    expect(closetTiers.every((t) => !t.available && t.unavailableReason !== null)).toBe(true);
  });
});
