import { STANDARD_PARAM_KEYS, type CatalogProduct } from "@golfsim/catalog";
import { describe, expect, it } from "vitest";
import {
  BASE_DRIVER_MIN_CEILING_MM,
  DEFAULT_REAR_WALL_BUFFER_MM,
  MIN_BALL_TO_SCREEN_MM,
  MIN_REAR_BACKSWING_DEPTH_MM,
  REFERENCE_GOLFER_HEIGHT_MM,
  REFERENCE_ROOMS,
  REFERENCE_SCREENS,
  SINGLE_HAND_CENTER_MIN_WIDTH_MM,
  buildCeilingRequirementTable,
  buildLaunchMonitorRoomFitMatrix,
  buildLaunchMonitorSpaceProfile,
  buildPairVerdicts,
  buildProjectorThrowProfile,
  calculateThrowDistanceRange,
  formatDualLength,
  maxGolferHeightForCeiling,
} from "../index.js";
import { createTestCatalogBundle, missingParam, presentParam } from "./fixtures.js";

const bundle = createTestCatalogBundle();

function product(slug: string): CatalogProduct {
  const found = bundle.products.find((item) => item.slug === slug);
  if (found === undefined) {
    throw new Error(`Missing fixture ${slug}`);
  }
  return found;
}

function bareSideCamera(): CatalogProduct {
  return {
    ...product("square-golf"),
    slug: "bare-side-camera",
    parameters: {
      [STANDARD_PARAM_KEYS.launchMonitor.trackingTech]: presentParam("photometric"),
      [STANDARD_PARAM_KEYS.launchMonitor.placement]: presentParam("side_floor"),
      [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: {
        status: "missing",
        reason: "not_disclosed",
        note: "Manual only says to leave 8 ft in front of the ball.",
      },
      [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: missingParam("not_disclosed"),
    },
  };
}

describe("formatDualLength", () => {
  it("renders feet-inches with meters", () => {
    expect(formatDualLength(2743)).toBe(`9'0" (2.74 m)`);
  });
});

describe("buildLaunchMonitorSpaceProfile", () => {
  it("keeps published figures as official with their citation", () => {
    const profile = buildLaunchMonitorSpaceProfile(product("uneekor-eye-xo2"));
    expect(profile.placement).toBe("overhead");
    expect(profile.ceiling).toMatchObject({ mm: 2896, basis: "official" });
    expect(profile.ceiling.source).not.toBeNull();
    expect(profile.roomWidth).toMatchObject({ mm: 3048, basis: "official" });
    expect(profile.officialFigureCount).toBe(5);
  });

  it("fills unpublished figures from the calculator's space model and labels them as estimates", () => {
    const profile = buildLaunchMonitorSpaceProfile(bareSideCamera());
    expect(profile.placement).toBe("side_of_ball");
    expect(profile.ballToScreen).toMatchObject({ mm: MIN_BALL_TO_SCREEN_MM, basis: "estimated", source: null });
    expect(profile.roomDepth).toMatchObject({
      mm: DEFAULT_REAR_WALL_BUFFER_MM + MIN_BALL_TO_SCREEN_MM + MIN_REAR_BACKSWING_DEPTH_MM,
      basis: "estimated",
    });
    expect(profile.roomWidth).toMatchObject({ mm: SINGLE_HAND_CENTER_MIN_WIDTH_MM, basis: "estimated" });
    expect(profile.ceiling).toMatchObject({ mm: BASE_DRIVER_MIN_CEILING_MM + 38, basis: "estimated" });
    expect(profile.manufacturerNotes).toEqual(["Manual only says to leave 8 ft in front of the ball."]);
    expect(profile.officialFigureCount).toBe(0);
  });

  it("plans rear radar depth with the unit setback even when a shorter official minimum is published", () => {
    const profile = buildLaunchMonitorSpaceProfile(product("garmin-approach-r10"));
    expect(profile.placement).toBe("behind_ball");
    expect(profile.roomDepth).toMatchObject({ mm: 4877, basis: "official" });
    // 12" buffer + 8 ft flight + (8 ft setback + half unit depth)
    expect(profile.planningDepthMm).toBe(DEFAULT_REAR_WALL_BUFFER_MM + 2438 + 2438 + 160);
  });

  it("rejects non launch monitors", () => {
    expect(() => buildLaunchMonitorSpaceProfile(product("gspro"))).toThrow();
  });
});

describe("buildLaunchMonitorRoomFitMatrix", () => {
  it("returns one verdict per reference room", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("square-golf"));
    expect(matrix.cells.map((cell) => cell.roomId)).toEqual(REFERENCE_ROOMS.map((room) => room.id));
  });

  it("rules out an 8 ft basement for a 5'11\" golfer and explains the headroom shortfall", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("square-golf"));
    const basement8 = matrix.cells.find((cell) => cell.roomId === "basement-8ft");
    expect(basement8?.verdict).toBe("no");
    expect(basement8?.reasons.some((reason) => reason.startsWith("Not enough headroom"))).toBe(true);
  });

  it("treats an 8'6\" basement as irons-only rather than a clean fit", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("square-golf"));
    const basement = matrix.cells.find((cell) => cell.roomId === "basement");
    expect(basement?.verdict).toBe("tight");
    expect(basement?.reasons.some((reason) => reason.startsWith("Irons only"))).toBe(true);
  });

  it("rejects rooms below an overhead unit's published ceiling", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("uneekor-eye-xo2"));
    const basement = matrix.cells.find((cell) => cell.roomId === "basement");
    expect(basement?.verdict).toBe("no");
    expect(matrix.cells.find((cell) => cell.roomId === "double-garage")?.verdict).not.toBe("no");
  });

  it("flags the center garage opener as a conflict that the wall-mount opener room avoids", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("square-golf"));
    const withOpener = matrix.cells.find((cell) => cell.roomId === "single-garage-opener");
    const jackshaft = matrix.cells.find((cell) => cell.roomId === "single-garage-jackshaft");
    expect(withOpener?.reasons.length).toBeGreaterThan(jackshaft?.reasons.length ?? 0);
  });

  it("reports the smallest room that fits", () => {
    const matrix = buildLaunchMonitorRoomFitMatrix(product("square-golf"));
    expect(matrix.smallestFittingRoomId).not.toBeNull();
  });
});

describe("ceiling tables", () => {
  it("adds mat thickness to the swing model's net clearance", () => {
    const [row] = buildCeilingRequirementTable(38, [REFERENCE_GOLFER_HEIGHT_MM]);
    expect(row?.driverMinRoomCeilingMm).toBe(BASE_DRIVER_MIN_CEILING_MM + 38);
    expect(row?.ironMinRoomCeilingMm).toBe(BASE_DRIVER_MIN_CEILING_MM - 203 + 38);
  });

  it("needs more ceiling for taller golfers", () => {
    const rows = buildCeilingRequirementTable(38);
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i]?.driverMinRoomCeilingMm ?? 0).toBeGreaterThan(rows[i - 1]?.driverMinRoomCeilingMm ?? 0);
    }
  });

  it("inverts the swing model to the tallest golfer a ceiling allows", () => {
    expect(maxGolferHeightForCeiling(BASE_DRIVER_MIN_CEILING_MM + 38, 38, "driver")).toBe(REFERENCE_GOLFER_HEIGHT_MM);
    expect(maxGolferHeightForCeiling(2438, 38, "iron")).toBeGreaterThan(maxGolferHeightForCeiling(2438, 38, "driver"));
  });
});

describe("projector throw tables", () => {
  it("pushes a 16:9 chip farther back to fill the height of a 4:3 screen", () => {
    const screen = REFERENCE_SCREENS.find((item) => item.aspect === "4:3" && item.widthMm === 3048);
    if (screen === undefined) {
      throw new Error("missing 10 ft 4:3 screen");
    }
    const range = calculateThrowDistanceRange(0.5, 0.5, "16:9", screen);
    expect(range.minMm).toBe(Math.round(0.5 * Math.round(screen.heightMm * (16 / 9))));
    expect(range.fillRatio).toBeCloseTo(0.75, 2);
  });

  it("returns zoom ranges per reference screen", () => {
    const profile = buildProjectorThrowProfile(product("benq-th671st"));
    expect(profile?.hasZoom).toBe(true);
    expect(profile?.rows).toHaveLength(REFERENCE_SCREENS.length);
    for (const row of profile?.rows ?? []) {
      expect(row.maxDistanceMm).toBeGreaterThan(row.minDistanceMm);
    }
  });
});

describe("buildPairVerdicts", () => {
  const ctx = { softwareCompatibility: bundle.softwareCompatibility, referenceSoftware: product("gspro") };

  it("picks the lefty-friendly and shorter-room launch monitor with numbers", () => {
    const verdicts = buildPairVerdicts(product("garmin-approach-r10"), product("square-golf"), ctx);
    const handedness = verdicts.find((item) => item.id === "handedness");
    expect(handedness?.winnerSlug).toBe("garmin-approach-r10");
    const depth = verdicts.find((item) => item.id === "room-depth");
    expect(depth?.winnerSlug).toBe("square-golf");
    expect(depth?.summary).toContain("(");
  });

  it("compares projector mounting distance and brightness", () => {
    const verdicts = buildPairVerdicts(product("benq-th671st"), product("benq-ak700st"), ctx);
    expect(verdicts.find((item) => item.id === "brightness")?.winnerSlug).toBe("benq-ak700st");
    expect(verdicts.find((item) => item.id === "mount-distance")).toBeUndefined();
    expect(verdicts.find((item) => item.id === "price")?.winnerSlug).toBe("benq-th671st");
  });

  it("returns nothing for cross-category pairs", () => {
    expect(buildPairVerdicts(product("gspro"), product("square-golf"), ctx)).toEqual([]);
  });
});
