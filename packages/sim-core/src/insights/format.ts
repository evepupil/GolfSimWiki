import type { CatalogProduct } from "@golfsim/catalog";
import { formatFeetInches, formatMeters } from "../param-helpers";

/**
 * Formats a length in both imperial and metric units, e.g. `9'0" (2.74 m)`.
 * Content pages render both systems in static HTML so "in meters" searches are answered
 * without depending on the client-side unit toggle.
 */
export function formatDualLength(mm: number): string {
  return `${formatFeetInches(mm)} (${formatMeters(mm)})`;
}

/**
 * Formats a short length (mat thickness, offsets) as inches with one decimal plus millimeters,
 * e.g. `2.4 in (60 mm)`; feet-inches would render these as an unreadable `0'2"`.
 */
export function formatDualSmallLength(mm: number): string {
  const inches = Math.round((mm / 25.4) * 10) / 10;
  return `${String(inches)} in (${String(Math.round(mm))} mm)`;
}

/** Formats a room footprint as `W x D x H` in feet-inches followed by meters. */
export function formatDualRoomSize(widthMm: number, depthMm: number, ceilingMm: number): string {
  const imperial = `${formatFeetInches(widthMm)} W x ${formatFeetInches(depthMm)} D x ${formatFeetInches(ceilingMm)} H`;
  const metric = `${formatMeters(widthMm).replace(" m", "")} x ${formatMeters(depthMm).replace(" m", "")} x ${formatMeters(ceilingMm)}`;
  return `${imperial} (${metric})`;
}

/**
 * Prefixes "a" or "an" by sound: lengths read as "eight", "eleven", "eighteen" or "eighty"
 * take "an" ("an 8'0\" ceiling"), as do words starting with a vowel letter other than "u".
 */
export function withIndefiniteArticle(text: string): string {
  const article = /^(?:8|1[18](?!\d)|[aeio])/i.test(text) ? "an" : "a";
  return `${article} ${text}`;
}

/** Converts whole inches to millimeters (rounded), used to declare reference sizes readably. */
export function inchesToMm(inches: number): number {
  return Math.round(inches * 25.4);
}

const SOFTWARE_NAME_SUFFIXES = [/\s+golf simulator software$/i, /\s+golf simulator$/i, /\s+simulator$/i];

/**
 * Compact model label for running text ("GSPro", "BenQ AK700ST", "Square Golf OE").
 * Drops parenthetical edition notes and marketing suffixes; projectors keep brand + model code.
 */
export function formatShortModelName(product: Pick<CatalogProduct, "brandName" | "modelName" | "category">): string {
  let name = product.modelName
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (product.category === "projector") {
    const code = name.split(" ")[0] ?? name;
    return `${product.brandName} ${code}`;
  }
  if (product.category === "software") {
    for (const suffix of SOFTWARE_NAME_SUFFIXES) {
      name = name.replace(suffix, "");
    }
  }
  return name.length > 0 ? name : product.modelName;
}
