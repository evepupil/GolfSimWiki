import { describe, expect, it } from "vitest";
import { ROOM_PRESETS, calculateSwingClearance, detectObstacleConflicts, type RoomSpec } from "../index.js";

describe("calculateSwingClearance", () => {
  it("deducts hitting mat thickness first and scales driver/iron ceiling thresholds with golfer height", () => {
    // 10' x 16' x 9'0" single garage + 6'2" (1880 mm) tall golfer + 2.5" (64 mm) thick mat
    const tallGolferRoom: RoomSpec = {
      ...ROOM_PRESETS["single-garage"],
      depthMm: 4877,
      golferHeightMm: 1880,
      matThicknessMm: 64,
    };

    const result = calculateSwingClearance(tallGolferRoom);

    expect(result.effectiveCeilingMm).toBe(2743 - 64); // 2679 mm
    // heightDelta = round((1880 - 1803) * 1.15) = round(88.55) = 89 mm
    expect(result.driverMinCeilingMm).toBe(2743 + 89); // 2832 mm
    expect(result.driverComfortCeilingMm).toBe(2896 + 89); // 2985 mm
    expect(result.ironMinCeilingMm).toBe(2832 - 203); // 2629 mm
    expect(result.canSwingDriver).toBe(false);
    expect(result.canSwingIrons).toBe(true);
    expect(result.ceilingStatus).toBe("danger");
    expect(result.driverMarginMm).toBe(2679 - 2832); // -153 mm
  });

  it("marks ceilingStatus as warn between critical min and comfort threshold, and safe above comfort", () => {
    const tightRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 2896, // 9'6" minus 38mm mat = 2858mm (between 2743 and 2896)
    };
    const tight = calculateSwingClearance(tightRoom);
    expect(tight.effectiveCeilingMm).toBe(2858);
    expect(tight.canSwingDriver).toBe(true);
    expect(tight.ceilingStatus).toBe("warn");
    expect(tight.driverMarginMm).toBe(115);

    const tallCeilingRoom: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      ceilingMm: 3048, // 10'0" minus 38mm mat = 3010mm >= 2896mm
    };
    const comfy = calculateSwingClearance(tallCeilingRoom);
    expect(comfy.canSwingDriver).toBe(true);
    expect(comfy.ceilingStatus).toBe("safe");
    expect(comfy.driverComfortMarginMm).toBeGreaterThan(0);
  });

  it("calculates exact right/left hitting offset in narrow 10' single garage and 0 offset in >= 13' room", () => {
    const rightHandSingle = calculateSwingClearance(ROOM_PRESETS["single-garage"]);
    // 10' (3048 mm) width -> center = 1524 mm, backswing left clearance = 1981 mm -> offset = 457 mm (18 in) right
    expect(rightHandSingle.recommendedOffsetMm).toBe(457);
    expect(rightHandSingle.offsetDirection).toBe("right");
    expect(rightHandSingle.lateralStatus).toBe("warn");
    expect(rightHandSingle.bothHandsCenterViable).toBe(false);

    const leftHandSingle = calculateSwingClearance({
      ...ROOM_PRESETS["single-garage"],
      handedness: "left",
    });
    expect(leftHandSingle.recommendedOffsetMm).toBe(457);
    expect(leftHandSingle.offsetDirection).toBe("left");
    expect(leftHandSingle.hittingPointXMm).toBe(3048 - 1981); // 1067 mm from left wall
    expect(leftHandSingle.lateralStatus).toBe("warn");

    const wideRoom = calculateSwingClearance(ROOM_PRESETS["double-garage"]);
    expect(wideRoom.recommendedOffsetMm).toBe(0);
    expect(wideRoom.offsetDirection).toBe("none");
    expect(wideRoom.lateralStatus).toBe("safe");
    expect(wideRoom.bothHandsCenterViable).toBe(true);
  });

  it("flags danger when usable width drops below 9 ft (2743 mm) and enforces 14 ft (4267 mm) for centered both-hands", () => {
    const ultraNarrow = calculateSwingClearance({
      ...ROOM_PRESETS["single-garage"],
      widthMm: 2600,
    });
    expect(ultraNarrow.lateralStatus).toBe("danger");

    const thirteenFootBothHands = calculateSwingClearance({
      ...ROOM_PRESETS["double-garage"],
      widthMm: 4000, // 13'1" (>= 13' single, < 14' both-hands)
      handedness: "both",
    });
    expect(thirteenFootBothHands.bothHandsCenterViable).toBe(false);
    expect(thirteenFootBothHands.requiresDualHittingPositions).toBe(true);
    expect(thirteenFootBothHands.lateralStatus).toBe("warn");

    const fourteenFootBothHands = calculateSwingClearance({
      ...ROOM_PRESETS["double-garage"],
      widthMm: 4267,
      handedness: "both",
    });
    expect(fourteenFootBothHands.bothHandsCenterViable).toBe(true);
    expect(fourteenFootBothHands.recommendedOffsetMm).toBe(0);
    expect(fourteenFootBothHands.lateralStatus).toBe("safe");
  });
});

describe("detectObstacleConflicts", () => {
  it("flags overhead garage door opener and suggests jackshaft_opener accessory", () => {
    const conflicts = detectObstacleConflicts(ROOM_PRESETS["single-garage"]);
    const openerConflict = conflicts.find((c) => c.kind === "overhead_garage_opener");
    expect(openerConflict).toBeDefined();
    expect(openerConflict?.severity).toBe("danger");
    expect(openerConflict?.suggestedAccessoryKind).toBe("jackshaft_opener");
  });

  it("detects low beam below driver arc and side door clearance squeezing bay width", () => {
    const roomWithBeamAndDoor: RoomSpec = {
      ...ROOM_PRESETS["double-garage"],
      widthMm: 4100,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: 2550,
        sideClearanceLeftMm: 600,
        sideClearanceRightMm: 0,
      },
    };
    const conflicts = detectObstacleConflicts(roomWithBeamAndDoor);
    expect(conflicts.some((c) => c.kind === "low_beam_or_duct" && c.severity === "danger")).toBe(true);
    expect(conflicts.some((c) => c.kind === "side_clearance_squeeze" && c.severity === "warn")).toBe(true);
  });
});
