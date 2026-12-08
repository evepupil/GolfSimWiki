import { STANDARD_PARAM_KEYS, type CatalogBundle, type CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import {
  MAX_FOAM_NOODLE_SHORTFALL_MM,
  ROOM_PRESETS,
  calculateSwingClearance,
  recommendRoomRescues,
  type RoomSpec,
} from "../index.js";
import { createTestCatalogBundle, presentParam } from "./fixtures.js";

describe("room-rescue suggestions", () => {
  const bundle = createTestCatalogBundle();

  it("returns empty rescue list when room has no ceiling, lateral, or obstacle limits", () => {
    const idealRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 3048,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: null,
        sideClearanceLeftMm: 0,
        sideClearanceRightMm: 0,
      },
    };
    expect(recommendRoomRescues(idealRoom, bundle)).toEqual([]);
  });

  it("recommends wall-mount jackshaft opener, narrow-bay offset, and foam-noodle test for default single garage", () => {
    const single = ROOM_PRESETS["single-garage"];
    const rescues = recommendRoomRescues(single, bundle);

    const jackshaft = rescues.find((r) => r.id === "jackshaft_opener");
    expect(jackshaft).toBeDefined();
    expect(jackshaft?.recoveredMm).toBe(305);
    expect(jackshaft?.resolvesIssue).toBe(true);
    expect(jackshaft?.recommendedProductSlug).toBe("liftmaster-8500w");
    expect(jackshaft?.selectionPatch?.accessorySlug).toBe("liftmaster-8500w");

    const offset = rescues.find((r) => r.id === "narrow_offset");
    expect(offset).toBeDefined();
    expect(offset?.resolvesIssue).toBe(true);
    expect(offset?.recoveredMm).toBeGreaterThan(0);

    const foam = rescues.find((r) => r.id === "foam_noodle_test");
    expect(foam).toBeDefined();
    expect(foam?.resolvesIssue).toBe(false);
    expect(foam?.recoveredMm).toBe(0);
    expect(foam?.description.toLowerCase()).toContain("does not guarantee");

    // Default single garage preserves priority order: jackshaft opener -> narrow offset -> thinner mat -> foam noodle
    expect(rescues.map((r) => r.id)).toEqual(["jackshaft_opener", "narrow_offset", "thinner_mat", "foam_noodle_test"]);

    // Without a thinner mat (matching real catalog 41 mm min), default single garage order stays jackshaft -> offset -> foam noodle
    const noMatBundle: CatalogBundle = { ...bundle, products: bundle.products.filter((p) => p.category !== "mat") };
    expect(recommendRoomRescues(single, noMatBundle).map((r) => r.id)).toEqual([
      "jackshaft_opener",
      "narrow_offset",
      "foam_noodle_test",
    ]);
  });

  it("omits jackshaft recommendation once a jackshaft accessory is already applied", () => {
    const rescues = recommendRoomRescues(ROOM_PRESETS["single-garage"], bundle, {
      selection: { accessorySlug: "liftmaster-8500w" },
    });
    expect(rescues.some((r) => r.id === "jackshaft_opener")).toBe(false);
  });

  it("picks the thinnest real catalog mat, calculates gained mm, and marks whether driver clears", () => {
    // 1. Ceiling 2778 mm + 64 mm mat -> effective 2714 mm (< 2743 mm driver min).
    //    Thinnest fixture mat is standard-stance-mat (35 mm) -> gains 29 mm -> effective 2743 mm (clears driver!).
    const solvableByMatRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2778,
      matThicknessMm: 64,
    };
    const solvableRescues = recommendRoomRescues(solvableByMatRoom, bundle);
    const matRescue = solvableRescues.find((r) => r.id === "thinner_mat");
    expect(matRescue).toBeDefined();
    expect(matRescue?.recoveredMm).toBe(29);
    expect(matRescue?.resolvesIssue).toBe(true);
    expect(matRescue?.recommendedProductSlug).toBe("standard-stance-mat");
    expect(matRescue?.roomPatch?.matThicknessMm).toBe(35);
    expect(matRescue?.selectionPatch?.matSlug).toBe("standard-stance-mat");

    // 2. Ceiling 2743 mm + 64 mm mat -> effective 2679 mm. Switching to 35 mm mat gains 29 mm -> 2708 mm (< 2743 mm, still short).
    const partialMatRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2743,
      matThicknessMm: 64,
    };
    const partialRescues = recommendRoomRescues(partialMatRoom, bundle);
    const partialMat = partialRescues.find((r) => r.id === "thinner_mat");
    expect(partialMat).toBeDefined();
    expect(partialMat?.recoveredMm).toBe(29);
    expect(partialMat?.resolvesIssue).toBe(false);
    // Current gap is 64 mm (> 51 mm / 2 in), so foam noodle test should NOT appear yet
    expect(partialRescues.some((r) => r.id === "foam_noodle_test")).toBe(false);
  });

  it("does not recommend a mat rescue when the current mat is already thinner than all catalog mats", () => {
    const baseMat = bundle.products.find((p) => p.slug === "standard-stance-mat");
    if (!baseMat) {
      throw new Error("Missing standard-stance-mat fixture");
    }
    const thickOnlyBundle: CatalogBundle = {
      ...bundle,
      products: [
        ...bundle.products.filter((p) => p.category !== "mat"),
        {
          ...baseMat,
          slug: "thick-41mm-mat",
          parameters: {
            ...baseMat.parameters,
            [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: presentParam(41),
          },
        },
      ],
    };

    const rescues = recommendRoomRescues({ ...ROOM_PRESETS["single-garage"], matThicknessMm: 38 }, thickOnlyBundle);
    expect(rescues.some((r) => r.id === "thinner_mat")).toBe(false);
  });

  it("gates foam noodle test strictly at <= 2 in (51 mm) driver shortfall", () => {
    const driverMin = calculateSwingClearance(ROOM_PRESETS["double-garage"]).driverMinCeilingMm;
    // Exactly 51 mm short -> shows foam noodle test
    const borderlineRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      matThicknessMm: 38,
      ceilingMm: driverMin + 38 - MAX_FOAM_NOODLE_SHORTFALL_MM,
    };
    expect(recommendRoomRescues(borderlineRoom, bundle).some((r) => r.id === "foam_noodle_test")).toBe(true);

    // 52 mm short -> omits foam noodle test
    const overThresholdRoom: RoomSpec = {
      ...borderlineRoom,
      ceilingMm: driverMin + 38 - (MAX_FOAM_NOODLE_SHORTFALL_MM + 1),
    };
    expect(recommendRoomRescues(overThresholdRoom, bundle).some((r) => r.id === "foam_noodle_test")).toBe(false);
  });

  it("handles oversized mats by picking the thinnest mat that actually fits the bay dimensions", () => {
    const wideMat: CatalogProduct = {
      slug: "ultra-thin-wide-mat",
      category: "mat",
      brandSlug: "custom",
      brandName: "Custom",
      modelName: "Wide 12ft Thin Mat",
      availability: "current",
      releaseYear: 2025,
      predecessorSlug: null,
      msrpUsd: 499,
      msrpSource: null,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.mat.matWidthMm]: presentParam(3658),
        [STANDARD_PARAM_KEYS.mat.matLengthMm]: presentParam(1524),
        [STANDARD_PARAM_KEYS.mat.totalThicknessMm]: presentParam(18),
      },
    };
    const customBundle: CatalogBundle = {
      ...bundle,
      products: [...bundle.products, wideMat],
    };
    // 10' (3048 mm) wide garage cannot fit a 12' (3658 mm) wide mat -> falls back to 35 mm standard-stance-mat
    const rescues = recommendRoomRescues(
      { ...ROOM_PRESETS["single-garage"], ceilingMm: 2778, matThicknessMm: 64 },
      customBundle,
    );
    const matRescue = rescues.find((r) => r.id === "thinner_mat");
    expect(matRescue?.recommendedProductSlug).toBe("standard-stance-mat");
  });

  it("formats descriptions using metric units when unitSystem is metric", () => {
    const rescues = recommendRoomRescues(ROOM_PRESETS["single-garage"], bundle, { unitSystem: "metric" });
    const offset = rescues.find((r) => r.id === "narrow_offset");
    expect(offset?.title).toContain("cm");
    const jackshaft = rescues.find((r) => r.id === "jackshaft_opener");
    expect(jackshaft?.description).toContain("cm");
  });

  it("offers side-clearance reclaim and ceiling baffle suggestions when blocked by door clearance or low beam", () => {
    const baffleProduct: CatalogProduct = {
      slug: "ceiling-foam-baffle",
      category: "accessory",
      brandSlug: "carls-place",
      brandName: "Carl's Place",
      modelName: "Safety Baffles",
      availability: "current",
      releaseYear: 2024,
      predecessorSlug: null,
      msrpUsd: 42.5,
      msrpSource: null,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.accessory.accessoryKind]: presentParam("ceiling_baffle"),
        [STANDARD_PARAM_KEYS.accessory.solvesObstacle]: presentParam("low_beam_duct"),
      },
    };
    const squeezeAndBeamRoom: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      ceilingMm: 3048,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: 2642,
        sideClearanceLeftMm: 610,
        sideClearanceRightMm: 0,
      },
    };
    const rescues = recommendRoomRescues(squeezeAndBeamRoom, {
      ...bundle,
      products: [...bundle.products, baffleProduct],
    });
    const reclaim = rescues.find((r) => r.id === "reclaim_side_clearance");
    expect(reclaim).toBeDefined();
    expect(reclaim?.recoveredMm).toBe(610);
    expect(reclaim?.resolvesIssue).toBe(true);
    expect(reclaim?.roomPatch?.obstacles?.sideClearanceLeftMm).toBe(0);

    const baffle = rescues.find((r) => r.id === "low_beam_baffle");
    expect(baffle).toBeDefined();
    expect(baffle?.resolvesIssue).toBe(false);
    expect(baffle?.selectionPatch?.accessorySlug).toBe("ceiling-foam-baffle");
  });

  it("ranks fatal width guidance first and suppresses foam-noodle test in unplayable 6'x30'x9' rooms", () => {
    const narrow6x30NoOpener: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 1829,
      depthMm: 9144,
      ceilingMm: 2743,
      obstacles: {
        ...ROOM_PRESETS["single-garage"].obstacles,
        hasOverheadGarageOpener: false,
      },
    };
    const noOpenerRescues = recommendRoomRescues(narrow6x30NoOpener, bundle);
    expect(noOpenerRescues[0]?.id).toBe("narrow_offset");
    expect(noOpenerRescues[0]?.title).toContain("9'0\" Minimum");
    expect(noOpenerRescues[0]?.description).toContain("36 in below");
    expect(noOpenerRescues.some((r) => r.id === "foam_noodle_test")).toBe(false);

    // Even when an overhead opener and a thicker mat (driver-only limit) are present, fatal width stays first
    const narrow6x30WithOpenerAndThickMat: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 1829,
      depthMm: 9144,
      ceilingMm: 2743,
      matThicknessMm: 64,
    };
    const multiLimitRescues = recommendRoomRescues(narrow6x30WithOpenerAndThickMat, bundle);
    expect(multiLimitRescues[0]?.id).toBe("narrow_offset");
    expect(multiLimitRescues.some((r) => r.id === "foam_noodle_test")).toBe(false);

    // When 6'0" usable width is caused by side door clearance in a 9'6"+ bay, side-clearance reclaim leads
    const reclaimableNarrow: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 3048,
      depthMm: 9144,
      ceilingMm: 2743,
      obstacles: {
        ...ROOM_PRESETS["single-garage"].obstacles,
        sideClearanceLeftMm: 1219,
      },
    };
    const reclaimRescues = recommendRoomRescues(reclaimableNarrow, bundle);
    expect(reclaimRescues[0]?.id).toBe("reclaim_side_clearance");

    // Partial side-clearance reclaim in an 8'x30' room still ranks ahead of generic width notice and ceiling tips
    const partialReclaimRoom: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      widthMm: 2438,
      depthMm: 9144,
      ceilingMm: 2743,
      obstacles: {
        ...ROOM_PRESETS["single-garage"].obstacles,
        hasOverheadGarageOpener: false,
        sideClearanceLeftMm: 610,
      },
    };
    const partialReclaimRescues = recommendRoomRescues(partialReclaimRoom, bundle);
    expect(partialReclaimRescues.map((r) => r.id)).toEqual(["reclaim_side_clearance", "narrow_offset", "thinner_mat"]);
    expect(partialReclaimRescues[0]?.resolvesIssue).toBe(false);
    expect(partialReclaimRescues[0]?.description).toContain("12 in below");
  });

  it("ranks fatal iron-ceiling limits ahead of non-fatal narrow-bay offset warnings", () => {
    const tooLowForIrons: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      ceilingMm: 2515,
      matThicknessMm: 64,
      obstacles: {
        ...ROOM_PRESETS["single-garage"].obstacles,
        hasOverheadGarageOpener: false,
      },
    };
    const rescues = recommendRoomRescues(tooLowForIrons, bundle);
    expect(rescues.map((r) => r.id)).toEqual(["thinner_mat", "narrow_offset"]);
  });
});
