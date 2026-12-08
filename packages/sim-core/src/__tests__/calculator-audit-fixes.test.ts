import { STANDARD_PARAM_KEYS, formatLength, type CatalogBundle, type CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import {
  DEPTH_ESTIMATED_NOTE,
  ROOM_PRESETS,
  calculateOpticsLayout,
  calculateSwingClearance,
  calculateThreeYearTco,
  checkProductRoomFit,
  detectObstacleConflicts,
  evaluateRoom,
  evaluateSimBuild,
  formatDimensionByUnit,
  formatInchesSigned,
  formatSmallLengthByUnit,
  normalizeRoomSpec,
  recommendThreeTierBuilds,
  type RoomSpec,
} from "../index.js";
import { TEST_SOURCE, createTestCatalogBundle, missingParam, presentParam } from "./fixtures.js";

describe("2026-12-08 calculator audit kernel fixes", () => {
  const baseBundle = createTestCatalogBundle();

  it("1208-10 & 1208-38: avoids +0.0 in for negative margins and unifies metric formatting near 1 m", () => {
    expect(formatInchesSigned(-1)).toBe("-0.0 in");
    expect(formatInchesSigned(-1).startsWith("-")).toBe(true);
    expect(formatInchesSigned(-2)).toBe("-0.1 in");
    expect(formatInchesSigned(0)).toBe("+0.0 in");

    const oneMmShortRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2743 + 38 - 1, // driverMarginMm === -1
    };
    const evalShort = evaluateRoom(oneMmShortRoom);
    expect(evalShort.swing.driverMarginMm).toBe(-1);
    const ceilingPill = evalShort.summaryPills.find((p) => p.id === "ceiling");
    expect(ceilingPill?.label).toBe("Irons Only (-0.0 in Driver)");

    expect(formatLength(996, "metric")).toBe("99.6 cm");
    expect(formatDimensionByUnit(996, "metric")).toBe("99.6 cm");
    expect(formatSmallLengthByUnit(996, 1, "metric")).toBe("99.6 cm");
    expect(formatSmallLengthByUnit(996, 0, "metric")).toBe("1.00 m");
    expect(formatDimensionByUnit(999.6, "metric")).toBe("1.00 m");
    expect(formatSmallLengthByUnit(999.6, 1, "metric")).toBe("1.00 m");
    expect(formatLength(1000, "metric")).toBe("1.00 m");
    expect(formatDimensionByUnit(1000, "metric")).toBe("1.00 m");
  });

  it("1208-27: normalizeRoomSpec sanitizes NaN, Infinity, negative golfer height/mat thickness, and screenPlane depth", () => {
    const dirtyRoom: RoomSpec = {
      widthMm: Number.NaN,
      depthMm: 200,
      ceilingMm: 0,
      golferHeightMm: -600,
      handedness: "right",
      matThicknessMm: -50,
      targetAspectRatio: "4:3",
      obstacles: {
        hasOverheadGarageOpener: true,
        openerDropMm: Number.POSITIVE_INFINITY,
        lowBeamHeightMm: Number.NaN,
        sideClearanceLeftMm: -120,
        sideClearanceRightMm: Number.NaN,
      },
    };

    const normalized = normalizeRoomSpec(dirtyRoom);
    expect(Number.isFinite(normalized.widthMm)).toBe(true);
    expect(normalized.golferHeightMm).toBeGreaterThanOrEqual(1200);
    expect(normalized.matThicknessMm).toBe(0);
    expect(normalized.obstacles.sideClearanceLeftMm).toBe(0);
    expect(normalized.obstacles.sideClearanceRightMm).toBe(0);
    expect(normalized.obstacles.lowBeamHeightMm).toBeNull();

    const evaluated = evaluateRoom(dirtyRoom);
    expect(evaluated.swing.canSwingDriver).toBe(false);
    expect(evaluated.swing.canSwingIrons).toBe(false);
    expect(evaluated.swing.ceilingStatus).toBe("danger");
    expect(evaluated.optics.screenPlaneYMm).toBeLessThanOrEqual(evaluated.room.depthMm);
    expect(evaluated.optics.ballYMm).toBeLessThanOrEqual(evaluated.room.depthMm);
    expect(Number.isNaN(evaluated.blueprint.topView.hittingBallPoint.xMm)).toBe(false);

    // Even if an enclosure asks for a huge rear buffer, screenPlaneYMm stays inside room.depthMm
    const baseEnc = baseBundle.products.find((p) => p.category === "enclosure");
    if (!baseEnc) {
      throw new Error("Missing enclosure fixture");
    }
    const hugeBufferEnclosure: CatalogProduct = {
      ...baseEnc,
      slug: "huge-buffer-enc",
      parameters: {
        ...baseEnc.parameters,
        [STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm]: presentParam(1200),
      },
    };
    const shallowOptics = calculateOpticsLayout({ ...ROOM_PRESETS["single-garage"], depthMm: 200 }, undefined, {
      enclosure: hugeBufferEnclosure,
    });
    expect(shallowOptics.screenPlaneYMm).toBeLessThanOrEqual(shallowOptics.ballYMm);
    expect(shallowOptics.ballYMm).toBeLessThanOrEqual(600);
  });

  it("1208-9, 1208-33, 1208-35: keeps both-hand offset continuous across 3962 mm, clamps both-hand ellipse, and aligns obstacles with swing", () => {
    const w3962 = calculateSwingClearance({ ...ROOM_PRESETS["double-garage"], widthMm: 3962, handedness: "both" });
    const w3961 = calculateSwingClearance({ ...ROOM_PRESETS["double-garage"], widthMm: 3961, handedness: "both" });
    const w3960 = calculateSwingClearance({ ...ROOM_PRESETS["double-garage"], widthMm: 3960, handedness: "both" });
    const w4266 = calculateSwingClearance({ ...ROOM_PRESETS["double-garage"], widthMm: 4266, handedness: "both" });

    expect(w3962.recommendedOffsetMm).toBe(153);
    expect(w3961.recommendedOffsetMm).toBe(153);
    expect(w3960.recommendedOffsetMm).toBe(154);
    expect(w4266.requiresDualHittingPositions).toBe(true);
    expect(w4266.recommendedOffsetMm).toBeGreaterThan(0);

    // Monotonic from 4267 down to 3201
    let prevOffset = 0;
    for (let w = 4267; w >= 3201; w -= 37) {
      const sw = calculateSwingClearance({ ...ROOM_PRESETS["double-garage"], widthMm: w, handedness: "both" });
      expect(sw.recommendedOffsetMm).toBeGreaterThanOrEqual(prevOffset);
      if (w < 4267) {
        expect(sw.recommendedOffsetMm).toBeGreaterThan(0);
      }
      prevOffset = sw.recommendedOffsetMm;
    }

    // 1208-33: both-handed envelope in 2800 mm playable narrow room must not cross walls
    const narrowBoth2800 = evaluateRoom({ ...ROOM_PRESETS["single-garage"], widthMm: 2800, handedness: "both" });
    const env = narrowBoth2800.blueprint.topView.swingEnvelope;
    expect(env.centerXMm - env.radiusXMm).toBeGreaterThanOrEqual(0);
    expect(env.centerXMm + env.radiusXMm).toBeLessThanOrEqual(2800);

    // 1208-35: usable width 3961 mm is safe for right-handed swing -> obstacles must not emit side_clearance_squeeze
    const borderSideClearanceRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      widthMm: 4061,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: null,
        sideClearanceLeftMm: 100,
        sideClearanceRightMm: 0,
      },
    };
    const swingBorder = calculateSwingClearance(borderSideClearanceRoom);
    expect(swingBorder.usableWidthMm).toBe(3961);
    expect(swingBorder.lateralStatus).toBe("safe");
    expect(swingBorder.recommendedOffsetMm).toBe(0);
    const conflictsBorder = detectObstacleConflicts(borderSideClearanceRoom, swingBorder);
    expect(conflictsBorder.some((c) => c.kind === "side_clearance_squeeze")).toBe(false);
  });

  it("1208-19, 1208-20, 1208-26: mirrors left-hand lens shift, outputs dual hitting ball points, and preserves driver overshoot + proportional swing arc", () => {
    const longThrowWithShift = baseBundle.products.find((p) => p.slug === "epson-lens-shift-long-throw") ?? null;
    if (!longThrowWithShift) {
      throw new Error("Missing epson-lens-shift-long-throw fixture");
    }
    const deepRoomBase: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      depthMm: 9000,
      ceilingMm: 2743,
    };

    const rightEval = evaluateRoom({ ...deepRoomBase, handedness: "right" }, { projector: longThrowWithShift });
    const leftEval = evaluateRoom({ ...deepRoomBase, handedness: "left" }, { projector: longThrowWithShift });
    const rightLensX = rightEval.blueprint.topView.projectorCone.points[0]?.xMm;
    const leftLensX = leftEval.blueprint.topView.projectorCone.points[0]?.xMm;
    expect(rightLensX).toBeGreaterThan(rightEval.swing.usableCenterXMm);
    expect(leftLensX).toBeLessThan(leftEval.swing.usableCenterXMm);

    // 1208-20: both-handed dual ball points and bidirectional arrow
    const narrowBoth = evaluateRoom({ ...ROOM_PRESETS["single-garage"], handedness: "both" });
    expect(narrowBoth.blueprint.topView.hittingBallPoints).toHaveLength(2);
    expect(narrowBoth.blueprint.topView.hittingBallPoints.map((p) => p.handedness)).toEqual(["left", "right"]);
    expect(narrowBoth.blueprint.topView.hittingOffsetArrow?.isBidirectional).toBe(true);
    expect(narrowBoth.blueprint.topView.hittingOffsetArrow?.fromXMm).toBe(narrowBoth.swing.leftHandedPointXMm);
    expect(narrowBoth.blueprint.topView.hittingOffsetArrow?.toXMm).toBe(narrowBoth.swing.rightHandedPointXMm);

    const wideBoth = evaluateRoom({ ...ROOM_PRESETS["double-garage"], widthMm: 4500, handedness: "both" });
    expect(wideBoth.blueprint.topView.hittingBallPoints).toHaveLength(1);
    expect(wideBoth.blueprint.topView.hittingOffsetArrow).toBeNull();

    // 1208-26: driverPeakYMm retains true ceiling overshoot and shallow arc control points scale proportionally
    const low7ftEval = evaluateRoom({ ...ROOM_PRESETS["single-garage"], ceilingMm: 2134 });
    const border9ftEval = evaluateRoom({ ...ROOM_PRESETS["single-garage"], ceilingMm: 2743 });
    expect(low7ftEval.blueprint.sideView.swingArc.peakYMm).toBeLessThan(
      border9ftEval.blueprint.sideView.swingArc.peakYMm,
    );
    expect(low7ftEval.blueprint.sideView.swingArc.ceilingOvershootMm).toBe(Math.abs(low7ftEval.swing.driverMarginMm));
    expect(border9ftEval.blueprint.sideView.swingArc.ceilingOvershootMm).toBe(38);

    const shallowArcEval = evaluateRoom({ ...ROOM_PRESETS["spare-room"], depthMm: 1500 });
    const arc = shallowArcEval.blueprint.sideView.swingArc;
    expect(arc.startPoint.xMm).toBeLessThanOrEqual(arc.controlPoints[1].xMm);
    expect(arc.controlPoints[1].xMm).toBeLessThanOrEqual(arc.apexPoint.xMm);
    expect(arc.apexPoint.xMm).toBeLessThanOrEqual(arc.controlPoints[2].xMm);
    expect(arc.controlPoints[2].xMm).toBeLessThanOrEqual(arc.endPoint.xMm);
  });

  it("1208-4 & 1208-17: keeps fit, optics, and blueprint consistent for rear radars and gives safe + guideline note for undisclosed side units", () => {
    const mevoPlus: CatalogProduct = {
      slug: "flightscope-mevo-plus",
      category: "launch-monitor",
      brandSlug: "flightscope",
      brandName: "FlightScope",
      modelName: "Mevo+",
      availability: "current",
      releaseYear: 2023,
      predecessorSlug: null,
      msrpUsd: 1099,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("hybrid"),
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("behind_ball"),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: missingParam("not_disclosed"),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: presentParam(2438),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(2134),
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: presentParam(true),
        [STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration]: presentParam(true),
      },
    };

    const gc3Undisclosed: CatalogProduct = {
      slug: "foresight-gc3",
      category: "launch-monitor",
      brandSlug: "foresight-sports",
      brandName: "Foresight Sports",
      modelName: "GC3",
      availability: "current",
      releaseYear: 2022,
      predecessorSlug: null,
      msrpUsd: 3999,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-07",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("camera"),
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("side_floor"),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: missingParam("not_disclosed"),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: missingParam("not_disclosed"),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: missingParam("not_disclosed"),
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: presentParam(false),
        [STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration]: presentParam(true),
      },
    };

    const room16ft: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      depthMm: 4877,
      ceilingMm: 3048,
    };

    // 16' room: Mevo+ needs 305 + 2438 + 2134 + 160 = 5037 mm -> all three layers must agree it does NOT fit
    const mevoFit16 = checkProductRoomFit(mevoPlus, room16ft);
    const mevoEval16 = evaluateRoom(room16ft, { launchMonitor: mevoPlus });
    expect(mevoFit16.fits).toBe(false);
    expect(mevoFit16.status).toBe("danger");
    expect(mevoEval16.optics.depthStatus).toBe("danger");
    expect(mevoEval16.blueprint.topView.launchMonitorZone.status).toBe("danger");

    // 17' room (5182 mm): Mevo+ fits cleanly and radar box stays inside room depth
    const room17ft: RoomSpec = { ...room16ft, depthMm: 5182 };
    const mevoFit17 = checkProductRoomFit(mevoPlus, room17ft);
    const mevoEval17 = evaluateRoom(room17ft, { launchMonitor: mevoPlus });
    expect(mevoFit17.fits).toBe(true);
    expect(mevoEval17.optics.depthStatus).not.toBe("danger");
    expect(mevoEval17.blueprint.topView.launchMonitorZone.status).toBe("safe");
    const zone = mevoEval17.blueprint.topView.launchMonitorZone.rect;
    expect(zone.yMm + zone.heightMm).toBeLessThanOrEqual(5182);

    // 1208-17: undisclosed side monitor in 16' room gets safe + estimation notice (and does not fail space_fit in build)
    const gc3Fit16 = checkProductRoomFit(gc3Undisclosed, room16ft);
    expect(gc3Fit16.fits).toBe(true);
    expect(gc3Fit16.status).toBe("safe");
    expect(gc3Fit16.isDepthEstimated).toBe(true);
    expect(gc3Fit16.depthEstimateNote).toBe(DEPTH_ESTIMATED_NOTE);
    expect(gc3Fit16.reasons).toContain(DEPTH_ESTIMATED_NOTE);

    const gc3Build16 = evaluateSimBuild(
      room16ft,
      { launchMonitorSlug: "foresight-gc3" },
      { ...baseBundle, products: [...baseBundle.products, gc3Undisclosed] },
    );
    expect(gc3Build16.checks.find((c) => c.id === "space_fit")?.status).toBe("safe");

    // Too shallow (< 305 + 2438 + 1524 = 4267 mm) -> undisclosed side monitor still fails
    const gc3Fit13 = checkProductRoomFit(gc3Undisclosed, { ...room16ft, depthMm: 3962 });
    expect(gc3Fit13.fits).toBe(false);
    expect(gc3Fit13.status).toBe("danger");
  });

  it("1208-3, 1208-11, 1208-12: picks enclosure/mat first, isolates room limitations vs product conflicts, ignores unpriced as $0, and pairs only generic software for unruled monitors", () => {
    // 1208-3: 3048x3048x2743 is too shallow for indoor play -> all 3 tiers unavailable
    const tinySquareTiers = recommendThreeTierBuilds(
      { ...ROOM_PRESETS["single-garage"], widthMm: 3048, depthMm: 3048, ceilingMm: 2743 },
      baseBundle,
    );
    expect(tinySquareTiers.every((t) => !t.available)).toBe(true);

    // 1208-3: 3300x4877x3048 with sportscreen-vanish-10 (406 mm buffer) + shotscope-lm1 (needs 406 + 2438 + 2134 + 160 = 5138 mm)
    const shotscopeLm1: CatalogProduct = {
      slug: "shotscope-lm1",
      category: "launch-monitor",
      brandSlug: "shot-scope",
      brandName: "Shot Scope",
      modelName: "LM1",
      availability: "current",
      releaseYear: 2026,
      predecessorSlug: null,
      msrpUsd: 199.99,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("behind_ball"),
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("radar"),
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: missingParam("not_disclosed"),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: missingParam("conflicting"),
      },
    };
    const sportscreenVanish10: CatalogProduct = {
      slug: "sportscreen-vanish-10",
      category: "enclosure",
      brandSlug: "sportscreen",
      brandName: "SportScreen",
      modelName: "Vanish 10",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 2799.99,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.enclosure.outerWidthMm]: presentParam(3264),
        [STANDARD_PARAM_KEYS.enclosure.outerHeightMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.enclosure.outerDepthMm]: presentParam(1524),
        [STANDARD_PARAM_KEYS.enclosure.viewableWidthMm]: presentParam(3048),
        [STANDARD_PARAM_KEYS.enclosure.viewableHeightMm]: presentParam(2286),
        [STANDARD_PARAM_KEYS.enclosure.aspectRatio]: presentParam("4:3"),
        [STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm]: presentParam(406),
        [STANDARD_PARAM_KEYS.enclosure.screenLayers]: presentParam(2),
      },
    };
    const baseProj = baseBundle.products.find((p) => p.slug === "benq-th671st");
    if (!baseProj) {
      throw new Error("Missing benq-th671st fixture");
    }
    const unpricedProjector: CatalogProduct = {
      ...baseProj,
      slug: "optoma-zh450st",
      brandSlug: "optoma",
      brandName: "Optoma",
      modelName: "ZH450ST",
      msrpUsd: null,
      msrpSource: null,
    };
    const proteeVx9ft: CatalogProduct = {
      slug: "protee-vx",
      category: "launch-monitor",
      brandSlug: "protee",
      brandName: "ProTee",
      modelName: "VX",
      availability: "current",
      releaseYear: 2024,
      predecessorSlug: null,
      msrpUsd: 6500,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("overhead"),
        [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("camera"),
        [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: presentParam(2743),
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: presentParam(1016),
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: presentParam(true),
        [STANDARD_PARAM_KEYS.launchMonitor.supportsOffsetCalibration]: presentParam(true),
      },
    };
    const uneekorViewFree: CatalogProduct = {
      slug: "uneekor-view",
      category: "software",
      brandSlug: "uneekor",
      brandName: "Uneekor",
      modelName: "VIEW",
      availability: "current",
      releaseYear: 2023,
      predecessorSlug: null,
      msrpUsd: 0,
      msrpSource: TEST_SOURCE,
      baseVendorAnnualUsd: 0,
      softwareBillingMode: "free",
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {},
    };

    const extendedBundle: CatalogBundle = {
      ...baseBundle,
      products: [
        ...baseBundle.products.filter((p) => p.slug !== "sig10-enclosure"),
        shotscopeLm1,
        proteeVx9ft,
        sportscreenVanish10,
        unpricedProjector,
        uneekorViewFree,
      ],
    };

    const room3300: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 3300,
      depthMm: 4877,
      ceilingMm: 3048,
      obstacles: { ...ROOM_PRESETS["single-garage"].obstacles, hasOverheadGarageOpener: false },
    };
    const tiers3300 = recommendThreeTierBuilds(room3300, extendedBundle);
    const budget3300 = tiers3300.find((t) => t.tier === "budget");
    expect(budget3300?.available).toBe(true);
    expect(budget3300?.productConflicts).toEqual([]);
    // Must NOT combine shotscope-lm1 with 406 mm buffer enclosure
    expect(
      budget3300?.selection.launchMonitorSlug === "shotscope-lm1" &&
        budget3300.selection.enclosureSlug === "sportscreen-vanish-10",
    ).toBe(false);
    // 1208-12: unpriced optoma-zh450st must not beat priced benq-th671st ($799) in budget
    expect(budget3300?.selection.projectorSlug).toBe("benq-th671st");

    // 1208-3 important rule: single-garage (9'0" + 38 mm mat -> irons only) remains available=true with roomLimitedReasons
    const singleGarageTiers = recommendThreeTierBuilds(ROOM_PRESETS["single-garage"], extendedBundle);
    for (const tier of singleGarageTiers) {
      expect(tier.available).toBe(true);
      expect(tier.productConflicts).toEqual([]);
      expect(tier.roomLimitedReasons.some((r) => r.includes("Irons only"))).toBe(true);
    }

    // 1208-11: unruled shotscope-lm1 in single garage must NOT pick uneekor-view ($0 brand-bound software)
    const budgetSingle = singleGarageTiers.find((t) => t.tier === "budget");
    expect(budgetSingle?.selection.launchMonitorSlug).toBe("shotscope-lm1");
    expect(budgetSingle?.selection.softwareSlug).not.toBe("uneekor-view");
    expect(budgetSingle?.selection.softwareSlug).toBe("awesome-golf");

    // 1208-11: if NO generic unbound software exists for an unruled monitor, softwareSlug is omitted
    const onlyBrandLockedSoftwareBundle: CatalogBundle = {
      ...extendedBundle,
      products: extendedBundle.products.filter((p) => p.category !== "software" || p.slug === "uneekor-view"),
    };
    const noGenericTiers = recommendThreeTierBuilds(ROOM_PRESETS["single-garage"], onlyBrandLockedSoftwareBundle);
    const noGenericBudget = noGenericTiers.find((t) => t.tier === "budget");
    expect(noGenericBudget?.available).toBe(true);
    expect(noGenericBudget?.selection.softwareSlug).toBeUndefined();
  });

  it("1208-34, 1208-36, 1208-37, 1208-44: fixes check summaries, accessory clearance, mat baseline independence, and USD cent rounding", () => {
    // 1208-34a: space_fit warn summary when BOTH ceiling and offset are warn must mention ceiling
    const tightCeilingNarrowRoom: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      ceilingMm: 2850, // effective 2812 (warn: between 2743 and 2896) + 3048 width (warn: 18 in offset)
      obstacles: { ...ROOM_PRESETS["single-garage"].obstacles, hasOverheadGarageOpener: false },
    };
    const tightNarrowReport = evaluateSimBuild(
      tightCeilingNarrowRoom,
      { launchMonitorSlug: "square-golf", softwareSlug: "gspro" },
      baseBundle,
    );
    const spaceCheck = tightNarrowReport.checks.find((c) => c.id === "space_fit");
    expect(spaceCheck?.status).toBe("warn");
    expect(spaceCheck?.summary.toLowerCase()).toContain("ceiling");
    expect(spaceCheck?.summary).not.toContain("Fits room height & depth");

    // 1208-34b: both-handed split tees with seamless monitor + gspro (offset supported) must not ask to verify software offset aim
    const splitSeamlessReport = evaluateSimBuild(
      { ...ROOM_PRESETS["double-garage"], ceilingMm: 3048, widthMm: 4000, handedness: "both" },
      { launchMonitorSlug: "uneekor-eye-xo2", softwareSlug: "gspro" },
      baseBundle,
    );
    const offsetCheck = splitSeamlessReport.checks.find((c) => c.id === "offset_and_handedness");
    expect(offsetCheck?.status).toBe("warn");
    expect(offsetCheck?.summary).toContain("Split RH/LH");
    expect(offsetCheck?.summary).not.toContain("verify software offset aim");

    // 1208-36: accessory side mounting clearance actually triggers when exceeding side space
    const baseAcc = baseBundle.products.find((p) => p.category === "accessory");
    if (!baseAcc) {
      throw new Error("Missing accessory fixture");
    }
    const wideSideAccessory: CatalogProduct = {
      ...baseAcc,
      slug: "wide-side-opener",
      parameters: {
        ...baseAcc.parameters,
        [STANDARD_PARAM_KEYS.accessory.requiredSideClearanceMm]: presentParam(500),
      },
    };
    const accFitDefault = checkProductRoomFit(wideSideAccessory, ROOM_PRESETS["single-garage"]);
    expect(accFitDefault.fits).toBe(false);
    expect(accFitDefault.status).toBe("danger");

    // 1208-37: mat clearance verdict does not depend on room's previous mat thickness
    const baseMat = baseBundle.products.find((p) => p.category === "mat");
    if (!baseMat) {
      throw new Error("Missing mat fixture");
    }
    const mat60: CatalogProduct = {
      ...baseMat,
      slug: "mat-60mm",
      parameters: {
        ...baseMat.parameters,
        [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: presentParam(60),
      },
    };
    const fitOnThinPrev = checkProductRoomFit(mat60, {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2780,
      matThicknessMm: 12,
    });
    const fitOnThickPrev = checkProductRoomFit(mat60, {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2780,
      matThicknessMm: 50,
    });
    expect(fitOnThinPrev.status).toBe("warn");
    expect(fitOnThickPrev.status).toBe("warn");
    expect(fitOnThinPrev).toEqual(fitOnThickPrev);

    // 1208-44: TCO avoids IEEE-754 float tails across fractional MSRPs & subscriptions
    const baseSq = baseBundle.products.find((p) => p.slug === "square-golf");
    const baseCarls = baseBundle.products.find((p) => p.slug === "carls-diy-8x8");
    const baseAwesome = baseBundle.products.find((p) => p.slug === "awesome-golf");
    if (!baseSq || !baseCarls || !baseAwesome) {
      throw new Error("Missing TCO fixtures");
    }
    const lmFrac: CatalogProduct = { ...baseSq, msrpUsd: 599.99 };
    const encFrac: CatalogProduct = { ...baseCarls, msrpUsd: 1149.95 };
    const swFrac: CatalogProduct = { ...baseAwesome, softwareBillingMode: "annual", softwareAnnualUsd: 159.99 };
    const fracTco = calculateThreeYearTco({
      hardwareProducts: [lmFrac, encFrac],
      softwareProduct: swFrac,
    });
    expect(fracTco.upfrontHardwareUsd).toBe(1749.94);
    expect(fracTco.years2To3SubscriptionsUsd).toBe(319.98);
    expect(fracTco.threeYearTotalUsd).toBe(2229.91);
  });

  it("1208-43: emits complete topView and sideView canonical annotations consumed by blueprint scenes", () => {
    const singleEval = evaluateRoom(ROOM_PRESETS["single-garage"]);
    const topIds = singleEval.blueprint.topView.annotations.map((a) => a.id);
    expect(topIds).toContain("rear-buffer");
    expect(topIds).toContain("ball-to-screen");
    expect(topIds).toContain("hitting-offset");
    expect(topIds).toContain("launch-monitor");
    expect(topIds).toContain("obs-overhead_garage_opener");

    const sideIds = singleEval.blueprint.sideView.annotations.map((a) => a.id);
    expect(sideIds).toContain("effective-ceiling");
    expect(sideIds).toContain("throw-zone");
    expect(sideIds).toContain("obs-overhead_garage_opener");

    const lowCeilingEval = evaluateRoom({ ...ROOM_PRESETS["single-garage"], ceilingMm: 2134 });
    const ceilingAnnotation = lowCeilingEval.blueprint.sideView.annotations.find((a) => a.id === "effective-ceiling");
    expect(ceilingAnnotation?.yMm).toBe(lowCeilingEval.blueprint.sideView.swingArc.peakYMm);
    expect((ceilingAnnotation?.yMm ?? 0) < 0).toBe(true);
  });
});
