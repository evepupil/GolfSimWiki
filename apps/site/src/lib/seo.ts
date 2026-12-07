import type { Metadata } from "next";
import {
  formatFullProductName,
  type BrandRecord,
  type CatalogBundle,
  type CatalogProduct,
  type CategoryDefinition,
} from "@golfsim/catalog";

export const SITE_ORIGIN = "https://golfsimwiki.com";
export const SITE_NAME = "GolfSimWiki";
export const DEFAULT_OG_IMAGE_PATH = "/og-default.png";
export const BRAND_LOGO_PNG_PATH = "/brand-logo-512.png";
export const DEFAULT_OG_IMAGE_WIDTH = 1200;
export const DEFAULT_OG_IMAGE_HEIGHT = 630;

export interface PageMetadataInput {
  readonly title: string;
  readonly description: string;
  readonly canonicalPath: string;
  readonly absoluteTitle?: boolean;
  readonly ogType?: "website" | "article";
  readonly ogImagePath?: string;
  readonly ogImageAlt?: string;
  readonly noindex?: boolean;
}

export interface BreadcrumbTrailItem {
  readonly name: string;
  readonly path: string;
}

export interface FaqEntry {
  readonly question: string;
  readonly answer: string;
}

export interface ItemListEntry {
  readonly name: string;
  readonly path: string;
}

function normalizePath(path: string): string {
  if (path === "/") {
    return "/";
  }
  const withLeading = path.startsWith("/") ? path : `/${path}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

export function toAbsoluteUrl(pathOrUrl: string): string {
  if (pathOrUrl.startsWith("https://") || pathOrUrl.startsWith("http://")) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${SITE_ORIGIN}${normalized}`;
}

export function buildPageMetadata(input: PageMetadataInput): Metadata {
  const canonical = normalizePath(input.canonicalPath);
  const fullUrl = toAbsoluteUrl(canonical);
  const imagePath = input.ogImagePath ?? DEFAULT_OG_IMAGE_PATH;
  const imageUrl = toAbsoluteUrl(imagePath);
  const ogTitle = input.absoluteTitle === true ? input.title : `${input.title} | ${SITE_NAME}`;

  return {
    title: input.absoluteTitle === true ? { absolute: input.title } : input.title,
    description: input.description,
    alternates: {
      canonical,
    },
    ...(input.noindex === true ? { robots: { index: false, follow: false } } : {}),
    openGraph: {
      type: input.ogType ?? "website",
      locale: "en_US",
      siteName: SITE_NAME,
      title: ogTitle,
      description: input.description,
      url: fullUrl,
      images: [
        {
          url: imageUrl,
          width: DEFAULT_OG_IMAGE_WIDTH,
          height: DEFAULT_OG_IMAGE_HEIGHT,
          alt: input.ogImageAlt ?? input.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description: input.description,
      images: [imageUrl],
    },
  };
}

/**
 * Keeps product page <title> concise for SERPs while preserving key buyer search intent.
 */
export function formatProductSeoTitle(product: Pick<CatalogProduct, "brandName" | "modelName" | "category">): string {
  const fullName = formatFullProductName(product.brandName, product.modelName);
  if (fullName.length <= 28) {
    return product.category === "launch-monitor"
      ? `${fullName} Specs, Room Size & 3-Yr Cost`
      : `${fullName} Specs & 3-Year Cost`;
  }
  if (fullName.length <= 44) {
    return `${fullName} Specs & Cost`;
  }
  return `${fullName} Specs`;
}

/**
 * Avoids duplicated words like "Bushnell Golf Golf Simulator..." in brand page titles.
 */
export function formatBrandSeoTitle(brand: Pick<BrandRecord, "name">): string {
  const trimmed = brand.name.trim();
  if (/golf$/i.test(trimmed)) {
    return `${trimmed} Simulator Specs & 3-Yr Cost`;
  }
  return `${trimmed} Golf Simulator Specs & Cost`;
}

export function buildBreadcrumbJsonLd(items: readonly BreadcrumbTrailItem[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: toAbsoluteUrl(normalizePath(item.path)),
    })),
  };
}

export function buildWebSiteJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    description:
      "Citation-backed indoor golf simulator hardware encyclopedia, millimeter-accurate garage swing & projector optics calculator, and 3-year Total Cost of Ownership builder.",
    inLanguage: "en-US",
  };
}

export function buildOrganizationJsonLd(): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: SITE_NAME,
    url: `${SITE_ORIGIN}/`,
    logo: toAbsoluteUrl(BRAND_LOGO_PNG_PATH),
    description:
      "Independent indoor golf simulator specification encyclopedia, 2D garage room planner, and 3-year ownership cost calculator.",
  };
}

export function buildWebApplicationJsonLd(options: {
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly featureList: readonly string[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: options.name,
    url: toAbsoluteUrl(normalizePath(options.path)),
    applicationCategory: "UtilitiesApplication",
    operatingSystem: "Any",
    browserRequirements: "Requires JavaScript for live interactive modeling",
    description: options.description,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
    },
    featureList: [...options.featureList],
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    },
  };
}

export function buildFaqJsonLd(faqs: readonly FaqEntry[]): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildItemListJsonLd(options: {
  readonly name: string;
  readonly description: string;
  readonly items: readonly ItemListEntry[];
}): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: options.name,
    description: options.description,
    numberOfItems: options.items.length,
    itemListElement: options.items.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      url: toAbsoluteUrl(normalizePath(item.path)),
    })),
  };
}

export function buildDatasetJsonLd(bundle: CatalogBundle): Record<string, unknown> {
  const modifiedDate = bundle.products.reduce(
    (latest, p) => (p.lastVerifiedAt > latest ? p.lastVerifiedAt : latest),
    bundle.generatedAt.slice(0, 10),
  );

  return {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: "GolfSimWiki Indoor Golf Simulator Hardware & 3-Year TCO Open Dataset",
    description: `Citation-backed specifications for ${String(bundle.products.length)} indoor golf simulator models across ${String(bundle.categories.length)} categories and ${String(bundle.softwareCompatibility.length)} software unlock rules, stored in canonical millimeters (mm), grams (g), and USD.`,
    url: `${SITE_ORIGIN}/data/`,
    license: "https://opensource.org/licenses/MIT",
    isAccessibleForFree: true,
    dateModified: modifiedDate.slice(0, 10),
    creator: {
      "@type": "Organization",
      name: SITE_NAME,
      url: `${SITE_ORIGIN}/`,
    },
    keywords: [
      "golf simulator specifications",
      "launch monitor room dimensions",
      "golf simulator 3-year total cost",
      "short-throw golf projector throw ratio",
      "GSPro launch monitor compatibility",
    ],
    distribution: [
      {
        "@type": "DataDownload",
        encodingFormat: "text/csv",
        contentUrl: `${SITE_ORIGIN}/data/products.csv`,
        name: "Products & Spatial Thresholds CSV",
      },
      {
        "@type": "DataDownload",
        encodingFormat: "text/csv",
        contentUrl: `${SITE_ORIGIN}/data/sources.csv`,
        name: "Per-Claim Official Citations CSV",
      },
      {
        "@type": "DataDownload",
        encodingFormat: "application/json",
        contentUrl: `${SITE_ORIGIN}/data/catalog.json`,
        name: "Full Normalized Catalog Bundle JSON",
      },
    ],
  };
}

export function buildDefinedTermSetJsonLd(categories: readonly CategoryDefinition[]): Record<string, unknown> {
  const seen = new Set<string>();
  const terms: Record<string, unknown>[] = [];

  for (const cat of categories) {
    for (const param of cat.parameters) {
      const normalized = param.label.trim().toLowerCase();
      if (seen.has(normalized) || param.description.trim().length === 0) {
        continue;
      }
      seen.add(normalized);
      terms.push({
        "@type": "DefinedTerm",
        name: param.label,
        description: param.description,
        inDefinedTermSet: `${SITE_ORIGIN}/glossary/`,
      });
    }
  }

  return {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    name: "Indoor Golf Simulator Specification Glossary",
    url: `${SITE_ORIGIN}/glossary/`,
    description:
      "Plain-English definitions for launch monitor tracking, projector throw ratios, enclosure footprints, hitting mat thickness, and 3-year simulator ownership costs.",
    hasDefinedTerm: terms,
  };
}
