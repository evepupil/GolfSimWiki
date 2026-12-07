import {
  buildRetailerOutboundLink,
  type OutboundRetailerLink,
  type RetailerConfig,
  type RetailerListing,
} from "@golfsim/catalog";

/**
 * Extracts a clean display domain label (stripping leading `www.`) from an external URL.
 */
export function extractDomainLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return rawUrl;
  }
}

/**
 * Validates that a candidate external URL is a well-formed `https://` URL with a non-empty hostname.
 */
export function isValidHttpsUrl(rawUrl: string | null | undefined): rawUrl is string {
  if (typeof rawUrl !== "string") {
    return false;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && parsed.hostname.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Safely synthesizes a compliant outbound retailer link without throwing on malformed URLs or templates.
 * Returns `null` when either the source listing URL or synthesized target URL is invalid.
 */
export function safeBuildRetailerOutboundLink(
  listing: RetailerListing,
  retailers: readonly RetailerConfig[],
): OutboundRetailerLink | null {
  if (!isValidHttpsUrl(listing.url)) {
    return null;
  }
  try {
    const normalizedListing: RetailerListing = {
      ...listing,
      url: listing.url.trim(),
    };
    const outbound = buildRetailerOutboundLink(normalizedListing, retailers);
    if (!isValidHttpsUrl(outbound.url)) {
      return null;
    }
    return outbound;
  } catch {
    return null;
  }
}

/**
 * Sorts product retailer listings by configured retailer priority ascending,
 * converts each via `safeBuildRetailerOutboundLink`, and filters out any invalid (`null`) entries.
 */
export function buildSortedSafeRetailerLinks(
  listings: readonly RetailerListing[],
  retailers: readonly RetailerConfig[],
): readonly OutboundRetailerLink[] {
  const priorityById = new Map(retailers.map((r) => [r.id, r.priority]));
  const sortedListings = [...listings].sort((a, b) => {
    const pa = priorityById.get(a.retailerId) ?? 999;
    const pb = priorityById.get(b.retailerId) ?? 999;
    return pa - pb;
  });

  const validLinks: OutboundRetailerLink[] = [];
  for (const listing of sortedListings) {
    const link = safeBuildRetailerOutboundLink(listing, retailers);
    if (link !== null) {
      validLinks.push(link);
    }
  }
  return validLinks;
}
