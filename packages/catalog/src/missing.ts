import type { MissingReason, SourceCitation, SourceKind, CatalogBundle } from "./types";

/**
 * Human-readable English labels for the three-way missing parameter taxonomy.
 */
export const MISSING_REASON_LABELS: Readonly<Record<MissingReason, string>> = {
  not_disclosed: "Not disclosed by manufacturer",
  conflicting: "Conflicting official specs",
  not_applicable: "N/A",
};

/**
 * Numeric sort rank for source authority (lower rank = higher authority).
 * Order: official > manual > retailer > review
 */
export const SOURCE_PRIORITY_ORDER: Readonly<Record<SourceKind, number>> = {
  official: 0,
  manual: 1,
  retailer: 2,
  review: 3,
};

export type StaleSourceEntry =
  | {
      readonly kind: "product_msrp";
      readonly productSlug: string;
      readonly checkedAt: string;
      readonly ageDays: number;
      readonly source: SourceCitation;
    }
  | {
      readonly kind: "software_compatibility";
      readonly launchMonitorSlug: string;
      readonly softwareSlug: string;
      readonly checkedAt: string;
      readonly ageDays: number;
      readonly source: SourceCitation;
    };

/**
 * Returns the standardized display text for a missing parameter reason.
 */
export function formatMissingReason(reason: MissingReason): string {
  return MISSING_REASON_LABELS[reason];
}

/**
 * Comparator for sorting source kinds from highest authority to lowest authority:
 * `official` > `manual` > `retailer` > `review`.
 * Returns a negative number when `a` has higher priority than `b`, `0` when equal,
 * and a positive number when `a` has lower priority than `b`.
 */
export function compareSourcePriority(a: SourceKind, b: SourceKind): number {
  return SOURCE_PRIORITY_ORDER[a] - SOURCE_PRIORITY_ORDER[b];
}

/**
 * Picks the highest-priority citation from a list (breaking ties by most recent `checkedAt`).
 */
export function pickHighestPrioritySource(sources: readonly SourceCitation[]): SourceCitation | null {
  if (sources.length === 0) {
    return null;
  }
  const sorted = [...sources].sort((left, right) => {
    const priorityDiff = compareSourcePriority(left.kind, right.kind);
    if (priorityDiff !== 0) {
      return priorityDiff;
    }
    return right.checkedAt.localeCompare(left.checkedAt);
  });
  return sorted[0] ?? null;
}

const MS_PER_DAY = 86_400_000;
const ISO_DATE_PREFIX_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/;

function parseIsoDateToUtcDayMs(isoDate: string, fieldName: string): number {
  const trimmed = isoDate.trim();
  const match = ISO_DATE_PREFIX_RE.exec(trimmed);
  if (!match) {
    throw new Error(`Invalid ISO date for ${fieldName}: "${isoDate}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    throw new Error(`Out-of-range calendar date for ${fieldName}: "${isoDate}"`);
  }
  return utcMs;
}

/**
 * Scans product MSRP citations and software compatibility pricing citations
 * to find entries whose `checkedAt` age in days strictly exceeds `maxAgeDays` (default: 30).
 */
export function findStaleSources(
  bundle: Pick<CatalogBundle, "products" | "softwareCompatibility">,
  asOfIsoDate: string,
  maxAgeDays = 30,
): StaleSourceEntry[] {
  if (!Number.isFinite(maxAgeDays) || maxAgeDays < 0) {
    throw new RangeError(`maxAgeDays must be a non-negative finite number, received ${String(maxAgeDays)}`);
  }

  const asOfUtcMs = parseIsoDateToUtcDayMs(asOfIsoDate, "asOfIsoDate");
  const staleEntries: StaleSourceEntry[] = [];

  for (const product of bundle.products) {
    if (product.msrpSource !== null) {
      const checkedUtcMs = parseIsoDateToUtcDayMs(
        product.msrpSource.checkedAt,
        `products[${product.slug}].msrpSource.checkedAt`,
      );
      const ageDays = Math.floor((asOfUtcMs - checkedUtcMs) / MS_PER_DAY);
      if (ageDays > maxAgeDays) {
        staleEntries.push({
          kind: "product_msrp",
          productSlug: product.slug,
          checkedAt: product.msrpSource.checkedAt,
          ageDays,
          source: product.msrpSource,
        });
      }
    }
  }

  for (const rule of bundle.softwareCompatibility) {
    const checkedUtcMs = parseIsoDateToUtcDayMs(
      rule.source.checkedAt,
      `softwareCompatibility[${rule.launchMonitorSlug}->${rule.softwareSlug}].source.checkedAt`,
    );
    const ageDays = Math.floor((asOfUtcMs - checkedUtcMs) / MS_PER_DAY);
    if (ageDays > maxAgeDays) {
      staleEntries.push({
        kind: "software_compatibility",
        launchMonitorSlug: rule.launchMonitorSlug,
        softwareSlug: rule.softwareSlug,
        checkedAt: rule.source.checkedAt,
        ageDays,
        source: rule.source,
      });
    }
  }

  return staleEntries;
}
