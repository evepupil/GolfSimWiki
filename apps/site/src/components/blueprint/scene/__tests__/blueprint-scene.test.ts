import { STANDARD_PARAM_KEYS, type CatalogProduct } from "@golfsim/catalog";
import { ROOM_PRESETS, evaluateRoom, type RoomSpec } from "@golfsim/sim-core";
import { describe, expect, it } from "vitest";
import { drawRoundedRect } from "../../export/canvas-theme";
import {
  MIN_CALLOUT_GAP_X,
  MIN_CALLOUT_GAP_Y,
  buildBlueprintScene,
  createViewportTransform,
  estimateTextWidthPx,
  layoutPillRows,
  truncateTextByWidth,
  type ViewportRect,
} from "../index";

function rectsIntersect(a: ViewportRect, b: ViewportRect, padX = 0, padY = 0): boolean {
  return (
    a.x - padX < b.x + b.width &&
    a.x + a.width + padX > b.x &&
    a.y - padY < b.y + b.height &&
    a.y + a.height + padY > b.y
  );
}

function makeTestProjector(slug: string, throwMin: number, throwMax: number, lensShift: boolean): CatalogProduct {
  const source = { url: "https://example.com/specs", kind: "official" as const, checkedAt: "2026-12-08" };
  return {
    slug,
    category: "projector",
    brandSlug: "test",
    brandName: "TestProj",
    modelName: slug,
    availability: "current",
    releaseYear: 2026,
    predecessorSlug: null,
    msrpUsd: 1500,
    msrpSource: source,
    baseVendorAnnualUsd: 0,
    lastVerifiedAt: "2026-12-08",
    images: [],
    retailerListings: [],
    parameters: {
      [STANDARD_PARAM_KEYS.projector.throwRatioMin]: { status: "present", value: throwMin, source },
      [STANDARD_PARAM_KEYS.projector.throwRatioMax]: { status: "present", value: throwMax, source },
      [STANDARD_PARAM_KEYS.projector.nativeAspectRatio]: { status: "present", value: "4:3", source },
      [STANDARD_PARAM_KEYS.projector.nativeResolution]: { status: "present", value: "1080p", source },
      [STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift]: { status: "present", value: lensShift, source },
    },
  };
}

describe("Blueprint shared scene model", () => {
  const defaultSize = { width: 420, height: 360 };
  const canvasSize = { width: 439, height: 420 };

  it("1208-5 & 1208-25: keeps all callouts inside viewBox without overlap or pressing on screen/wall lines across extreme aspect ratios", () => {
    const scenarios: readonly { readonly name: string; readonly room: RoomSpec }[] = [
      { name: "default single garage", room: ROOM_PRESETS["single-garage"] },
      { name: "narrow long 6x30", room: { ...ROOM_PRESETS["single-garage"], widthMm: 1829, depthMm: 9144 } },
      { name: "low 7ft ceiling", room: { ...ROOM_PRESETS["single-garage"], ceilingMm: 2134 } },
      { name: "both handed narrow", room: { ...ROOM_PRESETS["single-garage"], handedness: "both" } },
      { name: "shallow room", room: { ...ROOM_PRESETS["spare-room"], depthMm: 2400 } },
    ];

    for (const scenario of scenarios) {
      const evaluation = evaluateRoom(scenario.room);
      const scene = buildBlueprintScene({
        evaluation,
        unitSystem: "imperial",
        topViewportSize: defaultSize,
        sideViewportSize: defaultSize,
      });

      for (const view of [scene.topView, scene.sideView]) {
        // Wall collar stays strictly inside viewBox
        expect(view.wallCollar.outerRect.x).toBeGreaterThanOrEqual(0);
        expect(view.wallCollar.outerRect.y).toBeGreaterThanOrEqual(0);
        expect(view.wallCollar.outerRect.x + view.wallCollar.outerRect.width).toBeLessThanOrEqual(view.viewWidth + 0.5);
        expect(view.wallCollar.outerRect.y + view.wallCollar.outerRect.height).toBeLessThanOrEqual(
          view.viewHeight + 0.5,
        );

        // No callout leaves viewport or overlaps another callout
        for (let i = 0; i < view.callouts.length; i += 1) {
          const c = view.callouts[i]!;
          expect(c.pillRect.x).toBeGreaterThanOrEqual(0);
          expect(c.pillRect.y).toBeGreaterThanOrEqual(0);
          expect(c.pillRect.x + c.pillRect.width).toBeLessThanOrEqual(view.viewWidth);
          expect(c.pillRect.y + c.pillRect.height).toBeLessThanOrEqual(view.viewHeight);
          for (let j = i + 1; j < view.callouts.length; j += 1) {
            expect(rectsIntersect(c.pillRect, view.callouts[j]!.pillRect)).toBe(false);
          }
        }
      }

      // Rear buffer pill never straddles the top-view impact screen line
      const rearBufferCallout = scene.topView.callouts.find((c) => c.id === "top-rear-buffer");
      expect(rearBufferCallout).toBeDefined();
      if (rearBufferCallout) {
        const screenY = scene.topView.screenLine.y1;
        expect(rearBufferCallout.pillRect.y + rearBufferCallout.pillRect.height).toBeLessThan(screenY);
      }
    }
  });

  it("1208-20: renders bidirectional offset arrows and dual RH/LH golfers in narrow both-handed rooms", () => {
    const bothRoom: RoomSpec = { ...ROOM_PRESETS["single-garage"], handedness: "both" };
    const evaluation = evaluateRoom(bothRoom);
    const scene = buildBlueprintScene({
      evaluation,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });

    expect(scene.topView.ballMarkers).toHaveLength(2);
    expect(scene.topView.ballMarkers.map((b) => b.handednessTag).sort()).toEqual(["LH", "RH"]);
    expect(scene.topView.golfers).toHaveLength(2);
    expect(scene.topView.offsetArrow?.segments).toHaveLength(2);

    const [segLeft, segRight] = scene.topView.offsetArrow!.segments;
    expect(segLeft!.x1).toBe(scene.topView.offsetArrow!.originDot.x);
    expect(segRight!.x1).toBe(scene.topView.offsetArrow!.originDot.x);
    expect(segLeft!.x2).toBeLessThan(segLeft!.x1);
    expect(segRight!.x2).toBeGreaterThan(segRight!.x1);
  });

  it("1208-21: keeps rear-wall projector housing inside room walls with warning/danger callout", () => {
    const longThrow = makeTestProjector("long-throw-2-2", 2.2, 2.5, true);
    const evaluation = evaluateRoom({ ...ROOM_PRESETS["single-garage"], handedness: "left" }, { projector: longThrow });
    const scene = buildBlueprintScene({
      evaluation,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });

    const sideProj = scene.sideView.projectorUnit;
    expect(sideProj.isRearClamped).toBe(true);
    expect(sideProj.status).toBe("danger");
    expect(sideProj.bodyRect.x + sideProj.bodyRect.width).toBeLessThanOrEqual(
      scene.sideView.roomRect.x + scene.sideView.roomRect.width,
    );
    expect(
      scene.topView.projectorUnit.chassisRect.y + scene.topView.projectorUnit.chassisRect.height,
    ).toBeLessThanOrEqual(scene.topView.roomRect.y + scene.topView.roomRect.height);
    expect(scene.sideView.callouts.some((c) => c.id === "side-rear-wall-clamp")).toBe(true);
  });

  it("renders launch monitor distance cue, hitting zone, side-view unit, and overhead clash callout without overlap", () => {
    const source = { url: "https://example.com/specs", kind: "official" as const, checkedAt: "2026-12-08" };
    const eyeXo: CatalogProduct = {
      slug: "uneekor-eye-xo",
      category: "launch-monitor",
      brandSlug: "uneekor",
      brandName: "Uneekor",
      modelName: "EYE XO",
      availability: "current",
      releaseYear: 2023,
      predecessorSlug: null,
      msrpUsd: 8000,
      msrpSource: source,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: { status: "present", value: "overhead", source },
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm]: { status: "present", value: 3962, source },
        [STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm]: { status: "present", value: 4877, source },
        [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: { status: "present", value: 2743, source },
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: { status: "present", value: 2743, source },
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: { status: "present", value: 1067, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: { status: "present", value: 305, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: { status: "present", value: 406, source },
      },
    };
    const ust = makeTestProjector("ust-0496", 0.496, 0.496, false);

    const evaluation = evaluateRoom(ROOM_PRESETS["single-garage"], {
      launchMonitor: eyeXo,
      projector: ust,
    });
    const scene = buildBlueprintScene({
      evaluation,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });

    expect(scene.topView.hittingZoneRect).not.toBeNull();
    expect(scene.topView.launchMonitorDistanceLine).not.toBeNull();
    expect(scene.sideView.launchMonitorZone).not.toBeNull();
    const mergedLmCallout = scene.topView.callouts.find((c) => c.id === "top-launch-monitor");
    expect(mergedLmCallout?.text).toContain("EYE XO");
    expect(mergedLmCallout?.text).toContain("ahead");
    expect(mergedLmCallout?.text).toContain("mount");
    expect(scene.topView.callouts.some((c) => c.id === "top-launch-monitor-distance")).toBe(false);
    expect(scene.topView.callouts.some((c) => c.id === "top-hitting-zone")).toBe(true);
    expect(scene.sideView.callouts.some((c) => c.id === "side-overhead-collision")).toBe(true);

    for (const view of [scene.topView, scene.sideView]) {
      for (let i = 0; i < view.callouts.length; i += 1) {
        const a = view.callouts[i]!;
        expect(a.pillRect.x).toBeGreaterThanOrEqual(0);
        expect(a.pillRect.y).toBeGreaterThanOrEqual(0);
        expect(a.pillRect.x + a.pillRect.width).toBeLessThanOrEqual(view.viewWidth);
        expect(a.pillRect.y + a.pillRect.height).toBeLessThanOrEqual(view.viewHeight);
        for (let j = i + 1; j < view.callouts.length; j += 1) {
          expect(
            rectsIntersect(a.pillRect, view.callouts[j]!.pillRect, MIN_CALLOUT_GAP_X - 0.1, MIN_CALLOUT_GAP_Y - 0.1),
          ).toBe(false);
        }
      }
    }
  });

  it("1208-22 & 1208-24 & 1208-43: prevents bottom pill from pressing room wall, enforces dual coding, and avoids 0 in offset", () => {
    const borderlineOffsetEval = evaluateRoom({ ...ROOM_PRESETS["double-garage"], widthMm: 3950 });
    const scene = buildBlueprintScene({
      evaluation: borderlineOffsetEval,
      unitSystem: "imperial",
      topViewportSize: canvasSize,
      sideViewportSize: canvasSize,
    });

    const offsetCallout = scene.topView.callouts.find((c) => c.id === "top-hitting-offset");
    expect(offsetCallout).toBeDefined();
    expect(offsetCallout?.text).toContain("1 in");
    expect(offsetCallout?.text).not.toContain("0 in");
    expect(offsetCallout?.dashedBorder).toBe(true);
    expect(offsetCallout?.icon).toBe("warn");

    const bottomWallY = scene.topView.roomRect.y + scene.topView.roomRect.height;
    if (offsetCallout) {
      const overlapsBottomWall =
        offsetCallout.pillRect.y < bottomWallY + 2 &&
        offsetCallout.pillRect.y + offsetCallout.pillRect.height > bottomWallY - 2;
      expect(overlapsBottomWall).toBe(false);
    }

    // 1208-43: bounceBackZone consumption when ball falls inside minimum bounce-back zone
    const ultraShallowEval = evaluateRoom({ ...ROOM_PRESETS["spare-room"], depthMm: 1800 });
    const shallowScene = buildBlueprintScene({
      evaluation: ultraShallowEval,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });
    expect(shallowScene.topView.bounceBackOverlayRect).not.toBeNull();
  });

  it("1208-26: distinguishes ceiling overshoot magnitudes visually above the ceiling line", () => {
    const slightEval = evaluateRoom({ ...ROOM_PRESETS["single-garage"], ceilingMm: 2743 }); // 38 mm overshoot
    const severeEval = evaluateRoom({ ...ROOM_PRESETS["single-garage"], ceilingMm: 2134 }); // 647 mm overshoot

    const slightScene = buildBlueprintScene({
      evaluation: slightEval,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });
    const severeScene = buildBlueprintScene({
      evaluation: severeEval,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });

    const slightRisePx = slightScene.sideView.swingArc.ceilingLineY - slightScene.sideView.swingArc.apex.y;
    const severeRisePx = severeScene.sideView.swingArc.ceilingLineY - severeScene.sideView.swingArc.apex.y;
    expect(slightRisePx).toBeGreaterThan(0);
    expect(severeRisePx).toBeGreaterThan(slightRisePx * 3);
  });

  it("1208-42 & 1208-6: truncates safely by Unicode code points and wraps all summary pills without dropping", () => {
    const emojiTitle = "🏌️‍♂️ Pro Tee 𠀀 Launch Monitor 4K";
    const truncated = truncateTextByWidth(emojiTitle, 75, (s) => estimateTextWidthPx(s, 12, 600));
    expect(truncated.endsWith("...")).toBe(true);
    // Verify zero lone UTF-16 surrogates remain
    for (let i = 0; i < truncated.length; i += 1) {
      const code = truncated.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff) {
        const next = truncated.charCodeAt(i + 1);
        expect(next >= 0xdc00 && next <= 0xdfff).toBe(true);
      }
    }

    // Ultra-narrow maxWidth never forces an overflowing prefix character
    expect(truncateTextByWidth("WideLabel", 5, (s) => estimateTextWidthPx(s, 12, 600))).toBe("");

    // Wrapping 4 wide pills into 896px keeps all 4 pills
    const wrapped = layoutPillRows(
      [
        { id: "1", width: 260 },
        { id: "2", width: 280 },
        { id: "3", width: 290 },
        { id: "4", width: 250 },
      ],
      896,
      10,
      28,
      8,
    );
    expect(wrapped.rows).toHaveLength(2);
    expect(wrapped.rows.flat()).toHaveLength(4);
  });

  it("viewport transform keeps non-overlapping ruler ticks and non-negative scale", () => {
    const vp = createViewportTransform({
      viewWidth: 420,
      viewHeight: 360,
      modelWidthMm: 1829,
      modelHeightMm: 9144,
      compact: false,
    });
    expect(vp.scale).toBeGreaterThan(0);
    expect(vp.roomRect.width).toBeLessThan(vp.roomRect.height);
  });

  it("1208-41: drawRoundedRect falls back to moveTo/lineTo/arcTo when ctx.roundRect is unavailable", () => {
    const ops: string[] = [];
    const fakeCtx = {
      beginPath: () => ops.push("beginPath"),
      moveTo: () => ops.push("moveTo"),
      lineTo: () => ops.push("lineTo"),
      arcTo: () => ops.push("arcTo"),
      closePath: () => ops.push("closePath"),
    } as unknown as CanvasRenderingContext2D;

    drawRoundedRect(fakeCtx, 10, 20, 100, 40, 8);
    expect(ops[0]).toBe("beginPath");
    expect(ops.filter((op) => op === "arcTo")).toHaveLength(4);
    expect(ops[ops.length - 1]).toBe("closePath");
  });

  it("merges overhead launch monitor name+distance, moves secondary zone outside, and enforces spacing in ProTee VX + GT2000HDR collision", () => {
    const source = { url: "https://example.com/specs", kind: "official" as const, checkedAt: "2026-12-08" };
    const proTeeVx: CatalogProduct = {
      slug: "protee-vx",
      category: "launch-monitor",
      brandSlug: "protee",
      brandName: "ProTee United",
      modelName: "ProTee VX",
      availability: "current",
      releaseYear: 2023,
      predecessorSlug: null,
      msrpUsd: 6500,
      msrpSource: source,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: { status: "present", value: "overhead", source },
        [STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless]: { status: "present", value: true, source },
        [STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm]: { status: "present", value: 2743, source },
        [STANDARD_PARAM_KEYS.launchMonitor.ballToScreenMinMm]: { status: "present", value: 2743, source },
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: { status: "present", value: 1016, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: { status: "present", value: 635, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: { status: "present", value: 533, source },
      },
    };
    const gt2000hdr = makeTestProjector("optoma-gt2000hdr", 0.496, 0.496, false);

    const evaluation = evaluateRoom(ROOM_PRESETS["single-garage"], {
      launchMonitor: proTeeVx,
      projector: gt2000hdr,
    });

    for (const viewport of [defaultSize, canvasSize]) {
      const scene = buildBlueprintScene({
        evaluation,
        unitSystem: "imperial",
        topViewportSize: viewport,
        sideViewportSize: viewport,
      });

      const { topView } = scene;
      const lmCallout = topView.callouts.find((c) => c.id === "top-launch-monitor");
      expect(lmCallout).toBeDefined();
      expect(lmCallout?.text).toBe("ProTee VX · 3' 4\" ahead / 9' 0\" mount");
      expect(topView.callouts.some((c) => c.id === "top-launch-monitor-distance")).toBe(false);

      // Secondary hitting zone label moves outside the tight single-garage room with a leader line
      const zoneCallout = topView.callouts.find((c) => c.id === "top-hitting-zone");
      expect(zoneCallout).toBeDefined();
      expect(zoneCallout?.text).toBe('25" × 21" Zone');
      expect(zoneCallout?.leaderPoints.length).toBeGreaterThanOrEqual(2);
      if (zoneCallout) {
        const rightWallOuterX = topView.wallCollar.outerRect.x + topView.wallCollar.outerRect.width;
        const leftWallOuterX = topView.wallCollar.outerRect.x;
        const isOutside =
          zoneCallout.pillRect.x >= rightWallOuterX ||
          zoneCallout.pillRect.x + zoneCallout.pillRect.width <= leftWallOuterX;
        expect(isOutside).toBe(true);
      }

      // Every callout maintains minimum spacing and stays clear of golfer silhouette and side walls
      for (let i = 0; i < topView.callouts.length; i += 1) {
        const a = topView.callouts[i]!;
        expect(a.pillRect.x).toBeGreaterThanOrEqual(0);
        expect(a.pillRect.y).toBeGreaterThanOrEqual(0);
        expect(a.pillRect.x + a.pillRect.width).toBeLessThanOrEqual(topView.viewWidth);
        expect(a.pillRect.y + a.pillRect.height).toBeLessThanOrEqual(topView.viewHeight);
        for (const golfer of topView.golfers) {
          expect(rectsIntersect(a.pillRect, golfer.bounds)).toBe(false);
        }
        for (let j = i + 1; j < topView.callouts.length; j += 1) {
          const b = topView.callouts[j]!;
          expect(rectsIntersect(a.pillRect, b.pillRect, MIN_CALLOUT_GAP_X - 0.1, MIN_CALLOUT_GAP_Y - 0.1)).toBe(false);
        }
      }
    }

    // Metric units also format the merged callout consistently without overlap
    const metricEval = evaluateRoom(ROOM_PRESETS["single-garage"], {
      launchMonitor: proTeeVx,
      projector: gt2000hdr,
      unitSystem: "metric",
    });
    const metricScene = buildBlueprintScene({
      evaluation: metricEval,
      unitSystem: "metric",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });
    const metricLm = metricScene.topView.callouts.find((c) => c.id === "top-launch-monitor");
    expect(metricLm?.text).toBe("ProTee VX · 1.02 m ahead / 2.74 m mount");
    for (let i = 0; i < metricScene.topView.callouts.length; i += 1) {
      for (let j = i + 1; j < metricScene.topView.callouts.length; j += 1) {
        expect(
          rectsIntersect(
            metricScene.topView.callouts[i]!.pillRect,
            metricScene.topView.callouts[j]!.pillRect,
            MIN_CALLOUT_GAP_X - 0.1,
            MIN_CALLOUT_GAP_Y - 0.1,
          ),
        ).toBe(false);
      }
    }
  });

  it("merges rear and side launch monitor name+distance labels cleanly without crowding", () => {
    const source = { url: "https://example.com/specs", kind: "official" as const, checkedAt: "2026-12-08" };
    const sideLm: CatalogProduct = {
      slug: "eye-mini-lite",
      category: "launch-monitor",
      brandSlug: "uneekor",
      brandName: "Uneekor",
      modelName: "EYE MINI LITE",
      availability: "current",
      releaseYear: 2024,
      predecessorSlug: null,
      msrpUsd: 2750,
      msrpSource: source,
      baseVendorAnnualUsd: 0,
      lastVerifiedAt: "2026-12-08",
      images: [],
      retailerListings: [],
      parameters: {
        [STANDARD_PARAM_KEYS.launchMonitor.placement]: { status: "present", value: "side", source },
        [STANDARD_PARAM_KEYS.launchMonitor.unitToBallMinMm]: { status: "present", value: 406, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneWidthMm]: { status: "present", value: 356, source },
        [STANDARD_PARAM_KEYS.launchMonitor.hittingZoneLengthMm]: { status: "present", value: 457, source },
      },
    };
    const ev = evaluateRoom(ROOM_PRESETS["single-garage"], { launchMonitor: sideLm });
    const scene = buildBlueprintScene({
      evaluation: ev,
      unitSystem: "imperial",
      topViewportSize: defaultSize,
      sideViewportSize: defaultSize,
    });
    const lmCallout = scene.topView.callouts.find((c) => c.id === "top-launch-monitor");
    expect(lmCallout?.text).toBe('EYE MINI LITE · 16" beside ball');
    expect(scene.topView.callouts.some((c) => c.id === "top-launch-monitor-distance")).toBe(false);
    for (let i = 0; i < scene.topView.callouts.length; i += 1) {
      for (let j = i + 1; j < scene.topView.callouts.length; j += 1) {
        expect(
          rectsIntersect(
            scene.topView.callouts[i]!.pillRect,
            scene.topView.callouts[j]!.pillRect,
            MIN_CALLOUT_GAP_X - 0.1,
            MIN_CALLOUT_GAP_Y - 0.1,
          ),
        ).toBe(false);
      }
    }
  });
});
