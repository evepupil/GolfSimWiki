import { describe, expect, it } from "vitest";
import { ROOM_PRESETS, calculateOpticsLayout, calculateSwingClearance, evaluateRoom, type RoomSpec } from "../index.js";
import { createTestCatalogBundle } from "./fixtures.js";

describe("calculateOpticsLayout & evaluateRoom", () => {
  const bundle = createTestCatalogBundle();
  const shortThrowProj = bundle.products.find((p) => p.slug === "benq-th671st") ?? null;
  const longThrowNoShift = bundle.products.find((p) => p.slug === "generic-long-throw") ?? null;
  const longThrowWithShift = bundle.products.find((p) => p.slug === "epson-lens-shift-long-throw") ?? null;
  const proWideEnclosure = bundle.products.find((p) => p.slug === "carls-pro-16x9") ?? null;

  it("distinguishes rear wall buffer, enclosure outer frame dimensions, and viewable screen size", () => {
    const room: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 3048,
    };
    const swing = calculateSwingClearance(room);
    const autoOptics = calculateOpticsLayout(room, swing);

    expect(autoOptics.rearWallBufferMm).toBe(305);
    expect(autoOptics.enclosureOuterWidthMm).toBeGreaterThan(autoOptics.screenViewableWidthMm);
    expect(autoOptics.enclosureOuterHeightMm).toBeGreaterThan(autoOptics.screenViewableHeightMm);
    expect(autoOptics.ballToScreenMm).toBeGreaterThanOrEqual(2743);
    expect(autoOptics.ballToScreenMm).toBeLessThanOrEqual(3048);

    const customEnclosureOptics = calculateOpticsLayout(room, swing, {
      enclosure: proWideEnclosure,
      projector: shortThrowProj,
    });
    expect(customEnclosureOptics.rearWallBufferMm).toBe(356);
    expect(customEnclosureOptics.enclosureOuterWidthMm).toBe(4877);
    expect(customEnclosureOptics.screenViewableWidthMm).toBe(4572);
    expect(customEnclosureOptics.shadowStatus).toBe("safe");
  });

  it("marks short-throw projector ahead of golfer as safe, long-throw behind golfer as danger, and lens-shift long-throw as warn", () => {
    const deepGarage: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      depthMm: 9000,
      ceilingMm: 2743,
    };
    const swing = calculateSwingClearance(deepGarage);

    const shortThrow = calculateOpticsLayout(deepGarage, swing, {
      enclosure: proWideEnclosure,
      projector: shortThrowProj,
    });
    expect(shortThrow.shadowStatus).toBe("safe");

    const rearDanger = calculateOpticsLayout(deepGarage, swing, {
      enclosure: proWideEnclosure,
      projector: longThrowNoShift,
    });
    expect(rearDanger.mountedBehindGolfer).toBe(true);
    expect(rearDanger.bottomRayHeightAtGolferMm).toBeLessThan(rearDanger.golferShoulderHeightMm);
    expect(rearDanger.shadowStatus).toBe("danger");

    const rearLensShiftWarn = calculateOpticsLayout(deepGarage, swing, {
      enclosure: proWideEnclosure,
      projector: longThrowWithShift,
    });
    expect(rearLensShiftWarn.mountedBehindGolfer).toBe(true);
    expect(rearLensShiftWarn.requiresHorizontalLensShift).toBe(true);
    expect(rearLensShiftWarn.shadowStatus).toBe("warn");
  });

  it("produces complete topView & sideView millimeter blueprint coordinates and 3~4 English summary pills", () => {
    const evalSingle = evaluateRoom(ROOM_PRESETS["single-garage"]);
    expect(evalSingle.blueprint.topView.viewBox.widthMm).toBe(3048);
    expect(evalSingle.blueprint.topView.viewBox.heightMm).toBe(5486);
    expect(evalSingle.blueprint.topView.hittingOffsetArrow).not.toBeNull();
    expect(evalSingle.blueprint.topView.hittingOffsetArrow?.direction).toBe("right");
    expect(evalSingle.blueprint.topView.obstacleShapes.length).toBeGreaterThan(0);

    expect(evalSingle.blueprint.sideView.viewBox.widthMm).toBe(5486);
    expect(evalSingle.blueprint.sideView.viewBox.heightMm).toBe(2743);
    expect(evalSingle.blueprint.sideView.projectorCone.points).toHaveLength(3);

    expect(evalSingle.summaryPills.length).toBeGreaterThanOrEqual(3);
    expect(evalSingle.summaryPills.length).toBeLessThanOrEqual(4);
    expect(evalSingle.summaryPills.some((pill) => pill.label.includes("Offset Needed"))).toBe(true);
    expect(evalSingle.summaryPills.some((pill) => pill.label.includes("Opener Conflict"))).toBe(true);
  });
});
