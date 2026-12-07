import { describe, expect, it } from "vitest";
import {
  ROOM_PRESETS,
  decodeShareState,
  encodeShareState,
  formatRedditMarkdown,
  presetToRoomSpec,
  type RoomSpec,
  type SimBuildSelection,
} from "../index.js";
import { createTestCatalogBundle } from "./fixtures.js";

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

  it("treats an empty query string as a clean initial visit without flagging partial corruption", () => {
    const cleanEmpty = decodeShareState("");
    expect(cleanEmpty.recoveredFromPartial).toBe(false);
    expect(cleanEmpty.room).toEqual(presetToRoomSpec(ROOM_PRESETS["single-garage"]));
    expect(cleanEmpty.selection).toEqual({});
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
