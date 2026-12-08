import { describe, expect, it } from "vitest";
import {
  ROOM_DIMENSION_BOUNDS,
  ROOM_PRESETS,
  decodeShareState,
  encodeShareState,
  extractExternalQueryEntries,
  formatRedditMarkdown,
  getLowBeamHeightBounds,
  getSideClearanceBounds,
  hasShareQueryParams,
  mergeShareQueryWithExternalParams,
  presetToRoomSpec,
  type RoomSpec,
  type SimBuildSelection,
} from "../index.js";
import { createTestCatalogBundle } from "./fixtures.js";

describe("room-bounds", () => {
  it("keeps minMm <= maxMm for dynamic low-beam and side-clearance bounds even for extreme rooms", () => {
    const normalBeam = getLowBeamHeightBounds(2743);
    expect(normalBeam.minMm).toBe(ROOM_DIMENSION_BOUNDS.lowBeamHeightMm.minMm);
    expect(normalBeam.maxMm).toBe(2743);

    const ultraLowCeilingBeam = getLowBeamHeightBounds(1800);
    expect(ultraLowCeilingBeam.minMm).toBeLessThanOrEqual(ultraLowCeilingBeam.maxMm);
    expect(ultraLowCeilingBeam.minMm).toBe(1800);
    expect(ultraLowCeilingBeam.maxMm).toBe(1800);

    const tallCeilingBeam = getLowBeamHeightBounds(6000);
    expect(tallCeilingBeam.maxMm).toBe(ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm);

    const narrowSide = getSideClearanceBounds(1200);
    expect(narrowSide.minMm).toBe(0);
    expect(narrowSide.maxMm).toBe(1200);
    expect(narrowSide.minMm).toBeLessThanOrEqual(narrowSide.maxMm);
  });
});

describe("encodeShareState & decodeShareState", () => {
  it("losslessly round-trips full room parameters, obstacles, and all 6 build slots", () => {
    const customRoom: RoomSpec = {
      widthMm: 3810,
      depthMm: 5182,
      ceilingMm: 2921,
      golferHeightMm: 1854,
      handedness: "both",
      matThicknessMm: 64,
      targetAspectRatio: "16:10",
      obstacles: {
        hasOverheadGarageOpener: true,
        openerDropMm: 330,
        lowBeamHeightMm: 2650,
        sideClearanceLeftMm: 250,
        sideClearanceRightMm: 180,
      },
    };
    const selection: SimBuildSelection = {
      launchMonitorSlug: "uneekor-eye-xo2",
      enclosureSlug: "carls-diy-8x8",
      projectorSlug: "benq-ak700st",
      matSlug: "sigpro-softy",
      softwareSlug: "gspro",
      accessorySlug: "liftmaster-8500w",
    };

    const query = encodeShareState({ room: customRoom, selection });
    const decoded = decodeShareState(`https://golfsimwiki.com/builder?${query}#top`);

    expect(decoded.recoveredFromPartial).toBe(false);
    expect(decoded.recoveredFields).toEqual([]);
    expect(decoded.room).toEqual(customRoom);
    expect(decoded.selection).toEqual(selection);
  });

  it("round-trips exact minimum and maximum room dimension bounds", () => {
    const minRoom: RoomSpec = {
      widthMm: ROOM_DIMENSION_BOUNDS.widthMm.minMm,
      depthMm: ROOM_DIMENSION_BOUNDS.depthMm.minMm,
      ceilingMm: ROOM_DIMENSION_BOUNDS.ceilingMm.minMm,
      golferHeightMm: ROOM_DIMENSION_BOUNDS.golferHeightMm.minMm,
      handedness: "left",
      matThicknessMm: ROOM_DIMENSION_BOUNDS.matThicknessMm.minMm,
      targetAspectRatio: "1:1",
      obstacles: {
        hasOverheadGarageOpener: true,
        openerDropMm: ROOM_DIMENSION_BOUNDS.openerDropMm.minMm,
        lowBeamHeightMm: getLowBeamHeightBounds(ROOM_DIMENSION_BOUNDS.ceilingMm.minMm).minMm,
        sideClearanceLeftMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.minMm,
        sideClearanceRightMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.minMm,
      },
    };
    const decodedMin = decodeShareState(`?${encodeShareState({ room: minRoom })}`);
    expect(decodedMin.recoveredFromPartial).toBe(false);
    expect(decodedMin.room).toEqual(minRoom);

    const maxRoom: RoomSpec = {
      widthMm: ROOM_DIMENSION_BOUNDS.widthMm.maxMm,
      depthMm: ROOM_DIMENSION_BOUNDS.depthMm.maxMm,
      ceilingMm: ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm,
      golferHeightMm: ROOM_DIMENSION_BOUNDS.golferHeightMm.maxMm,
      handedness: "right",
      matThicknessMm: ROOM_DIMENSION_BOUNDS.matThicknessMm.maxMm,
      targetAspectRatio: "16:9",
      obstacles: {
        hasOverheadGarageOpener: true,
        openerDropMm: ROOM_DIMENSION_BOUNDS.openerDropMm.maxMm,
        lowBeamHeightMm: getLowBeamHeightBounds(ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm).maxMm,
        sideClearanceLeftMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.maxMm,
        sideClearanceRightMm: ROOM_DIMENSION_BOUNDS.sideClearanceMm.maxMm,
      },
    };
    const decodedMax = decodeShareState(`?${encodeShareState({ room: maxRoom })}`);
    expect(decodedMax.recoveredFromPartial).toBe(false);
    expect(decodedMax.room).toEqual(maxRoom);
  });

  it("omits opd when overhead garage opener is disabled (op=0) even if openerDropMm remains on room", () => {
    const base = presetToRoomSpec(ROOM_PRESETS["single-garage"]);
    const openerDisabled: RoomSpec = {
      ...base,
      obstacles: {
        ...base.obstacles,
        hasOverheadGarageOpener: false,
        openerDropMm: 305,
      },
    };

    const query = encodeShareState({ room: openerDisabled });
    const params = new URLSearchParams(query);
    expect(params.get("op")).toBe("0");
    expect(params.has("opd")).toBe(false);

    const decoded = decodeShareState(`?${query}`);
    expect(decoded.recoveredFromPartial).toBe(false);
    expect(decoded.room.obstacles.hasOverheadGarageOpener).toBe(false);
    expect(decoded.room.obstacles.openerDropMm).toBeUndefined();
  });

  it("treats an empty query string as a clean initial visit without flagging partial corruption", () => {
    const cleanEmpty = decodeShareState("");
    expect(cleanEmpty.recoveredFromPartial).toBe(false);
    expect(cleanEmpty.room).toEqual(presetToRoomSpec(ROOM_PRESETS["single-garage"]));
    expect(cleanEmpty.selection).toEqual({});
  });

  it("flags out-of-bounds room dimensions and beam height > ceilingMm using shared room-bounds", () => {
    const lowCeilingUrl = "?w=3048&d=5486&h=1800&gh=1803&hand=r&mt=38&ar=4%3A3&op=0";
    const decodedLowH = decodeShareState(lowCeilingUrl);
    expect(decodedLowH.recoveredFromPartial).toBe(true);
    expect(decodedLowH.recoveredFields).toContain("h");
    expect(decodedLowH.room.ceilingMm).toBe(ROOM_PRESETS["single-garage"].ceilingMm);

    const beamAboveCeiling = "?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=0&bm=3000";
    const decodedBeam = decodeShareState(beamAboveCeiling);
    expect(decodedBeam.recoveredFromPartial).toBe(true);
    expect(decodedBeam.recoveredFields).toContain("bm");
    expect(decodedBeam.room.obstacles.lowBeamHeightMm).toBeNull();
  });

  it("detects truncated or keyless raw query strings as partial links for recovery banner", () => {
    const trailingAmp = decodeShareState("?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1&");
    expect(trailingAmp.recoveredFromPartial).toBe(true);
    expect(trailingAmp.recoveredFields).toContain("syntax");

    const keylessToken = decodeShareState("?badpair");
    expect(keylessToken.recoveredFromPartial).toBe(true);
    expect(keylessToken.recoveredFields).toContain("syntax");

    const corruptPercent = decodeShareState("?w=3048&d=5486&h=2743&gh=1803&hand=r&mt=38&ar=4%3A3&op=1&%ZZ");
    expect(corruptPercent.recoveredFromPartial).toBe(true);
    expect(corruptPercent.recoveredFields).toContain("syntax");
  });

  it("never throws on truncated, out-of-range, XSS-like, or malformed percent-encoded query strings", () => {
    const truncated = decodeShareState("?w=3658&d=invalid&h=-999&ar=99:9&lm=<script>alert(1)</script>&sw=gspro");
    expect(truncated.recoveredFromPartial).toBe(true);
    expect(truncated.room.widthMm).toBe(3658); // preserved valid width
    expect(truncated.room.depthMm).toBe(ROOM_PRESETS["single-garage"].depthMm); // fallback
    expect(truncated.room.ceilingMm).toBe(ROOM_PRESETS["single-garage"].ceilingMm); // fallback
    expect(truncated.selection.launchMonitorSlug).toBeUndefined(); // sanitized away invalid slug
    expect(truncated.selection.softwareSlug).toBe("gspro"); // preserved valid slug

    const malformedUri = decodeShareState("?w=%E0%A4%A&%%%bad===");
    expect(malformedUri.recoveredFromPartial).toBe(true);
    expect(malformedUri.room).toEqual(presetToRoomSpec(ROOM_PRESETS["single-garage"]));
  });

  it("preserves external attribution parameters while replacing simulator query state", () => {
    const existing = "?utm_source=reddit&utm_medium=comment&w=3048&op=1&opd=305&fbclid=IwAR123&%ZZ";
    expect(extractExternalQueryEntries(existing)).toEqual([
      ["utm_source", "reddit"],
      ["utm_medium", "comment"],
      ["fbclid", "IwAR123"],
    ]);

    const doubleGarage = presetToRoomSpec(ROOM_PRESETS["double-garage"]);
    const shareQuery = encodeShareState({ room: doubleGarage });
    const merged = mergeShareQueryWithExternalParams(shareQuery, existing);
    const mergedParams = new URLSearchParams(merged);

    expect(mergedParams.get("w")).toBe(String(doubleGarage.widthMm));
    expect(mergedParams.get("op")).toBe("0");
    expect(mergedParams.has("opd")).toBe(false);
    expect(mergedParams.get("utm_source")).toBe("reddit");
    expect(mergedParams.get("utm_medium")).toBe("comment");
    expect(mergedParams.get("fbclid")).toBe("IwAR123");

    expect(hasShareQueryParams("?utm_source=reddit&gclid=abc")).toBe(false);
    expect(hasShareQueryParams("")).toBe(false);
    expect(hasShareQueryParams("?utm_source=reddit&w=3048")).toBe(true);
    expect(hasShareQueryParams("?badpair")).toBe(true);
  });
});

describe("formatRedditMarkdown", () => {
  it("generates an authentic r/Golfsimulator Markdown post with geometry, 6-slot table, Year-1 vs 3-Year TCO, and subtle footer", () => {
    const bundle = createTestCatalogBundle();
    const room = presetToRoomSpec(ROOM_PRESETS["single-garage"]);
    const selection: SimBuildSelection = {
      launchMonitorSlug: "bushnell-launch-pro",
      enclosureSlug: "carls-diy-8x8",
      projectorSlug: "benq-th671st",
      matSlug: "standard-stance-mat",
      softwareSlug: "gspro",
      accessorySlug: "liftmaster-8500w",
    };
    const shareUrl = `https://golfsimwiki.com/builder?${encodeShareState({ room, selection })}`;

    const md = formatRedditMarkdown({
      room,
      selection,
      bundle,
      shareUrl,
    });

    expect(md).toContain("### Golf Simulator Room & Build Check");
    expect(md).toContain("10'0\"");
    expect(md).toContain("Right of center");
    expect(md).toContain("| Launch Monitor | Bushnell Launch Pro |");
    expect(md).toContain("| Sim Software | GSPro Golf Simulator |");
    expect(md).toContain("Year-1:");
    expect(md).toContain("5-Point Compatibility Check");
    expect(md).toContain(shareUrl);
  });
});
