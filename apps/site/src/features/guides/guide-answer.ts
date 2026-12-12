import { formatUsd, type CatalogProduct, type CategoryDefinition } from "@golfsim/catalog";
import {
  REFERENCE_MAT_THICKNESS_MM,
  formatDualLength,
  formatFeetInches,
  maxGolferHeightForCeiling,
  withIndefiniteArticle,
} from "@golfsim/sim-core";

export interface GuideAnswerInput {
  readonly category: Pick<CategoryDefinition, "singularName" | "pluralName">;
  readonly matched: readonly CatalogProduct[];
  /** Ceiling the guide is about, if it is a ceiling scenario. */
  readonly ceilingMm: number | null;
  readonly nameOf: (product: CatalogProduct) => string;
}

function ceilingSentence(ceilingMm: number): string {
  const driver = maxGolferHeightForCeiling(ceilingMm, REFERENCE_MAT_THICKNESS_MM, "driver");
  const iron = maxGolferHeightForCeiling(ceilingMm, REFERENCE_MAT_THICKNESS_MM, "iron");
  return `Under ${withIndefiniteArticle(formatDualLength(ceilingMm))} ceiling on a 1.5 in mat, golfers up to about ${formatFeetInches(driver)} can swing a driver and up to about ${formatFeetInches(iron)} can swing irons.`;
}

function priceSentence(matched: readonly CatalogProduct[], nameOf: (product: CatalogProduct) => string): string | null {
  const priced = matched
    .filter((product): product is CatalogProduct & { msrpUsd: number } => (product.msrpUsd ?? 0) > 0)
    .sort((a, b) => a.msrpUsd - b.msrpUsd);
  const cheapest = priced[0];
  const priciest = priced[priced.length - 1];
  if (cheapest === undefined || priciest === undefined) {
    return null;
  }
  if (cheapest === priciest) {
    return `It lists at ${formatUsd(cheapest.msrpUsd)}.`;
  }
  return `List prices run from ${formatUsd(cheapest.msrpUsd)} (${nameOf(cheapest)}) to ${formatUsd(priciest.msrpUsd)} (${nameOf(priciest)}).`;
}

/** Computed opening answer for a scenario guide: the ceiling allowance (if any), match count and price span. */
export function buildGuideAnswer({ category, matched, ceilingMm, nameOf }: GuideAnswerInput): string {
  const parts: string[] = [];
  if (ceilingMm !== null) {
    parts.push(ceilingSentence(ceilingMm));
  }
  if (matched.length === 0) {
    parts.push(`No ${category.pluralName.toLowerCase()} in the catalog match these criteria yet.`);
  } else {
    const noun = matched.length === 1 ? category.singularName.toLowerCase() : category.pluralName.toLowerCase();
    const verb = matched.length === 1 ? "matches" : "match";
    parts.push(`${String(matched.length)} ${noun} in the catalog ${verb}.`);
    const price = priceSentence(matched, nameOf);
    if (price !== null) {
      parts.push(price);
    }
  }
  return parts.join(" ");
}
