import type { RetailerConfig, RetailerListing } from "./types";

export type OutboundLinkRel = "noopener noreferrer" | "sponsored nofollow noopener noreferrer";

export interface OutboundRetailerLink {
  readonly retailerId: string;
  readonly retailerName: string;
  readonly url: string;
  readonly rel: OutboundLinkRel;
  readonly isSponsored: boolean;
  readonly label: string;
}

const CLEAN_REL: OutboundLinkRel = "noopener noreferrer";
const SPONSORED_REL: OutboundLinkRel = "sponsored nofollow noopener noreferrer";
const PUBLIC_DOMAIN_HOSTNAME_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;

/**
 * Parses and strictly validates that a URL uses `https://`, contains no embedded
 * userinfo (`username` / `password`), and has a valid public domain hostname.
 */
export function parseStrictHttpsUrl(rawUrl: string, context = "URL"): URL {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    throw new Error(`${context} cannot be empty`);
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid ${context}: "${rawUrl}"`);
  }

  if (parsed.protocol !== "https:") {
    throw new Error(`${context} must use https:// protocol, received "${parsed.protocol}"`);
  }

  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new Error(`${context} must not include username or password credentials`);
  }

  const normalizedHostname = parsed.hostname.replace(/\.$/, "");
  if (!PUBLIC_DOMAIN_HOSTNAME_RE.test(normalizedHostname)) {
    throw new Error(`${context} has an invalid domain hostname "${parsed.hostname}"`);
  }

  return parsed;
}

/**
 * Checks whether `hostname` matches any domain in `allowedDomains` (exact match or `.domain` subdomain).
 * Returns `true` when `allowedDomains` is empty (e.g. direct manufacturer `official` store).
 */
export function isHostnameAllowedForDomains(hostname: string, allowedDomains: readonly string[]): boolean {
  if (allowedDomains.length === 0) {
    return true;
  }

  const normalizedHost = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (normalizedHost.length === 0) {
    return false;
  }

  for (const candidate of allowedDomains) {
    const domain = candidate
      .trim()
      .toLowerCase()
      .replace(/^\.+|\.+$/g, "");
    if (domain.length === 0) {
      continue;
    }
    if (normalizedHost === domain || normalizedHost.endsWith(`.${domain}`)) {
      return true;
    }
  }

  return false;
}

function applyUrlTemplate(template: string, cleanUrl: string, affiliateTag: string): string {
  const encodedUrl = encodeURIComponent(cleanUrl);
  const encodedTag = encodeURIComponent(affiliateTag);

  if (template.startsWith("{url}")) {
    const rawSuffix = template
      .slice("{url}".length)
      .replaceAll("{encodedUrl}", encodedUrl)
      .replaceAll("{affiliateTag}", encodedTag)
      .replaceAll("{tag}", encodedTag);

    const cleanHashIdx = cleanUrl.indexOf("#");
    const baseWithoutHash = cleanHashIdx === -1 ? cleanUrl : cleanUrl.slice(0, cleanHashIdx);
    const originalHash = cleanHashIdx === -1 ? "" : cleanUrl.slice(cleanHashIdx);

    const suffixHashIdx = rawSuffix.indexOf("#");
    let suffixBeforeHash = suffixHashIdx === -1 ? rawSuffix : rawSuffix.slice(0, suffixHashIdx);
    const suffixHash = suffixHashIdx === -1 ? "" : rawSuffix.slice(suffixHashIdx);

    if (suffixBeforeHash.startsWith("?") && baseWithoutHash.includes("?")) {
      suffixBeforeHash = `&${suffixBeforeHash.slice(1)}`;
    } else if (suffixBeforeHash.startsWith("&") && !baseWithoutHash.includes("?")) {
      suffixBeforeHash = `?${suffixBeforeHash.slice(1)}`;
    }

    const finalHash = suffixHash.length > 0 ? suffixHash : originalHash;
    return `${baseWithoutHash}${suffixBeforeHash}${finalHash}`;
  }

  let cursor = template
    .replaceAll("{encodedUrl}", encodedUrl)
    .replaceAll("{affiliateTag}", encodedTag)
    .replaceAll("{tag}", encodedTag);

  while (cursor.includes("{url}")) {
    const idx = cursor.indexOf("{url}");
    const prefix = cursor.slice(0, idx);
    const after = cursor.slice(idx + "{url}".length);
    const inQueryOrFragment = prefix.includes("?") || prefix.includes("#");
    const hasTrailingContentWithSpecials = after.length > 0 && (cleanUrl.includes("#") || cleanUrl.includes("?"));
    const replacement = inQueryOrFragment || hasTrailingContentWithSpecials ? encodedUrl : cleanUrl;
    cursor = `${prefix}${replacement}${after}`;
  }

  return cursor;
}

/**
 * Validates that a retailer `urlTemplate` has a safe `https://` or `{url}` prefix and
 * produces a valid `https://` URL when expanded with a URL containing query and hash parts.
 */
export function isSafeRetailerUrlTemplate(urlTemplate: string): boolean {
  const trimmed = urlTemplate.trim();
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("{url}")) {
    return false;
  }
  try {
    const expanded = applyUrlTemplate(trimmed, "https://example.com/products/item?variant=1#specs", "verify-tag");
    parseStrictHttpsUrl(expanded, "Expanded retailer urlTemplate");
    return true;
  } catch {
    return false;
  }
}

/**
 * Synthesizes a compliant outbound retailer link from a clean product `RetailerListing`
 * and site-wide `RetailerConfig[]`.
 *
 * - Always validates that `listing.url` is a strict `https://` URL without credentials
 *   and matches `retailer.domains` when configured.
 * - When no matching retailer exists or `affiliateTag` is empty, returns the clean URL
 *   with `rel="noopener noreferrer"` and `isSponsored: false`.
 * - When `affiliateTag` is non-empty, injects the affiliate tag via `urlTemplate` or
 *   URL query parameter (`affiliateParamName`), verifies the resulting URL is `https://`,
 *   and returns `rel="sponsored nofollow noopener noreferrer"` with `isSponsored: true`.
 */
export function buildRetailerOutboundLink(
  listing: RetailerListing,
  retailers: readonly RetailerConfig[],
): OutboundRetailerLink {
  const cleanTrimmedUrl = listing.url.trim();
  const parsedListingUrl = parseStrictHttpsUrl(cleanTrimmedUrl, "Retailer listing URL");

  const retailer = retailers.find((item) => item.id === listing.retailerId);
  if (
    retailer !== undefined &&
    retailer.domains.length > 0 &&
    !isHostnameAllowedForDomains(parsedListingUrl.hostname, retailer.domains)
  ) {
    throw new Error(
      `Retailer listing hostname "${parsedListingUrl.hostname}" is not allowed for retailer "${retailer.id}" (expected: ${retailer.domains.join(", ")})`,
    );
  }

  const retailerName = retailer?.name ?? listing.retailerId;
  const label =
    listing.label ?? (retailer !== undefined ? `Check Latest Price at ${retailer.name}` : "Check Latest Price");

  const tag = retailer?.affiliateTag.trim() ?? "";
  if (retailer === undefined || tag.length === 0) {
    return {
      retailerId: listing.retailerId,
      retailerName,
      url: cleanTrimmedUrl,
      rel: CLEAN_REL,
      isSponsored: false,
      label,
    };
  }

  const template = retailer.urlTemplate?.trim() ?? "";
  if (template.length > 0) {
    if (!template.startsWith("https://") && !template.startsWith("{url}")) {
      throw new Error(`Retailer "${retailer.id}" urlTemplate must start with "https://" or "{url}"`);
    }
    const templatedUrl = applyUrlTemplate(template, cleanTrimmedUrl, tag);
    parseStrictHttpsUrl(templatedUrl, `Synthesized outbound URL for retailer "${retailer.id}"`);

    return {
      retailerId: listing.retailerId,
      retailerName,
      url: templatedUrl,
      rel: SPONSORED_REL,
      isSponsored: true,
      label,
    };
  }

  const outboundUrl = new URL(parsedListingUrl.toString());
  const paramName =
    retailer.affiliateParamName !== undefined && retailer.affiliateParamName.trim().length > 0
      ? retailer.affiliateParamName.trim()
      : "ref";
  outboundUrl.searchParams.set(paramName, tag);

  const finalUrl = outboundUrl.toString();
  parseStrictHttpsUrl(finalUrl, `Synthesized outbound URL for retailer "${retailer.id}"`);

  return {
    retailerId: listing.retailerId,
    retailerName,
    url: finalUrl,
    rel: SPONSORED_REL,
    isSponsored: true,
    label,
  };
}
