import { STANDARD_PARAM_KEYS, type AspectRatioId, type CatalogProduct } from "@golfsim/catalog";
import { aspectRatioToNumber, getBooleanParam, getNumberParam, getStringParam } from "../param-helpers";
import { inchesToMm } from "./format";

/** A common impact-screen opening used as a fixed row in projector distance tables. */
export interface ReferenceScreen {
  readonly id: string;
  readonly label: string;
  readonly aspect: AspectRatioId;
  readonly widthMm: number;
  readonly heightMm: number;
}

export const REFERENCE_SCREENS: readonly ReferenceScreen[] = [
  { id: "8x6-4x3", label: "8' x 6' (4:3)", aspect: "4:3", widthMm: inchesToMm(96), heightMm: inchesToMm(72) },
  { id: "10x7-6-4x3", label: "10' x 7'6\" (4:3)", aspect: "4:3", widthMm: inchesToMm(120), heightMm: inchesToMm(90) },
  {
    id: "12x6-9-16x9",
    label: "12' x 6'9\" (16:9)",
    aspect: "16:9",
    widthMm: inchesToMm(144),
    heightMm: inchesToMm(81),
  },
  {
    id: "14x7-10-16x9",
    label: "14' x 7'10\" (16:9)",
    aspect: "16:9",
    widthMm: inchesToMm(168),
    heightMm: inchesToMm(94),
  },
  { id: "16x9-16x9", label: "16' x 9' (16:9)", aspect: "16:9", widthMm: inchesToMm(192), heightMm: inchesToMm(108) },
];

export interface ThrowDistanceRow {
  readonly screenId: string;
  readonly screenLabel: string;
  /** Closest lens-to-screen distance that still fills the screen (mm). */
  readonly minDistanceMm: number;
  /** Farthest lens-to-screen distance (equals min for fixed-zoom lenses) (mm). */
  readonly maxDistanceMm: number;
  /** Share of the screen opening covered by the image when aspect ratios differ (0..1). */
  readonly screenFillRatio: number;
}

export interface ProjectorThrowProfile {
  readonly productSlug: string;
  readonly throwRatioMin: number;
  readonly throwRatioMax: number;
  readonly hasZoom: boolean;
  readonly nativeAspect: AspectRatioId | null;
  readonly brightnessLumens: number | null;
  readonly horizontalLensShift: boolean | null;
  readonly verticalLensShift: boolean | null;
  readonly rows: readonly ThrowDistanceRow[];
}

function parseAspect(raw: string | null): AspectRatioId | null {
  if (raw === null) {
    return null;
  }
  const normalized = raw.trim().toLowerCase().replace("x", ":");
  if (normalized === "4:3" || normalized === "16:9" || normalized === "16:10" || normalized === "1:1") {
    return normalized;
  }
  return null;
}

/**
 * Lens-to-screen distance needed to fill a screen opening. Throw ratio is defined against the
 * chip's full native image width, so a 16:9 chip filling the height of a 4:3 screen projects a
 * wider (pillarboxed) image and must sit farther back — the same rule the calculator uses.
 */
export function calculateThrowDistanceRange(
  throwRatioMin: number,
  throwRatioMax: number,
  nativeAspect: AspectRatioId | null,
  screen: ReferenceScreen,
): { readonly minMm: number; readonly maxMm: number; readonly fillRatio: number } {
  const screenAspect = screen.widthMm / screen.heightMm;
  const chipAspect = nativeAspect !== null ? aspectRatioToNumber(nativeAspect) : screenAspect;
  const effectiveImageWidthMm = Math.max(screen.widthMm, Math.round(screen.heightMm * chipAspect));
  const fillRatio = Math.round((Math.min(screenAspect, chipAspect) / Math.max(screenAspect, chipAspect)) * 1000) / 1000;
  return {
    minMm: Math.round(throwRatioMin * effectiveImageWidthMm),
    maxMm: Math.round(throwRatioMax * effectiveImageWidthMm),
    fillRatio,
  };
}

/** Builds the per-screen distance table for one projector, or null when its throw ratio is unpublished. */
export function buildProjectorThrowProfile(
  projector: CatalogProduct,
  screens: readonly ReferenceScreen[] = REFERENCE_SCREENS,
): ProjectorThrowProfile | null {
  if (projector.category !== "projector") {
    throw new Error(`Throw profile only applies to projectors (got "${projector.category}")`);
  }
  const keys = STANDARD_PARAM_KEYS.projector;
  const rawMin = getNumberParam(projector, keys.throwRatioMin);
  if (rawMin === null || rawMin <= 0) {
    return null;
  }
  const rawMax = getNumberParam(projector, keys.throwRatioMax) ?? rawMin;
  const throwRatioMin = Math.min(rawMin, rawMax);
  const throwRatioMax = Math.max(rawMin, rawMax);
  const nativeAspect = parseAspect(getStringParam(projector, keys.nativeAspectRatio));

  const rows = screens.map((screen) => {
    const range = calculateThrowDistanceRange(throwRatioMin, throwRatioMax, nativeAspect, screen);
    return {
      screenId: screen.id,
      screenLabel: screen.label,
      minDistanceMm: range.minMm,
      maxDistanceMm: range.maxMm,
      screenFillRatio: range.fillRatio,
    };
  });

  return {
    productSlug: projector.slug,
    throwRatioMin,
    throwRatioMax,
    hasZoom: throwRatioMax - throwRatioMin > 0.005,
    nativeAspect,
    brightnessLumens: getNumberParam(projector, keys.brightnessLumens),
    horizontalLensShift: getBooleanParam(projector, keys.supportsHorizontalLensShift),
    verticalLensShift: getBooleanParam(projector, keys.supportsVerticalLensShift),
    rows,
  };
}
