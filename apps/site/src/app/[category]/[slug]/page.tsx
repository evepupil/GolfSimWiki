import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon, ShieldCheckIcon } from "lucide-react";
import { countUniqueProductSourceDomains, resolveProductSummaryFact } from "@golfsim/catalog";
import {
  getAllCategories,
  getAllProducts,
  getBrandBySlug,
  getCategoryById,
  getCategoryByRouteSlug,
  getCuratedVsPairs,
  getProductBySlug,
  getProductInCategory,
  getProductsByCategory,
  getRetailers,
  getSoftwareCompatibility,
  hasSpaceRequirementPage,
} from "@/lib/catalog-data";
import { formatShortFullName, getSpaceRequirementsHref } from "@/lib/content-links";
import { AvailabilityBadge } from "@/components/catalog/availability-badge";
import { ProductThumbnail } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getCategoryHref } from "@/components/catalog/catalog-links";
import { GenerationDiffCard } from "@/components/catalog/generation-diff-card";
import { ProductCard } from "@/components/catalog/product-card";
import { ProductJsonLd } from "@/components/catalog/product-json-ld";
import { ProductSpecTable } from "@/components/catalog/product-spec-table";
import { buildSpecPercentileMap } from "@/components/catalog/spec-percentiles";
import { TcoAffiliateCard } from "@/components/catalog/tco-affiliate-card";
import { Button } from "@/components/ui/button";
import { buildPageMetadata, formatProductSeoTitle } from "@/lib/seo";

export function generateStaticParams(): { category: string; slug: string }[] {
  const products = getAllProducts();
  const categories = getAllCategories();
  const routeByCatId = new Map(categories.map((c) => [c.id, c.routeSlug]));

  const paramsList = products.map((product) => ({
    category: routeByCatId.get(product.category) ?? product.category,
    slug: product.slug,
  }));

  if (paramsList.length === 0) {
    const fallbackRoute = categories[0]?.routeSlug ?? "launch-monitors";
    return [{ category: fallbackRoute, slug: "overview" }];
  }

  return paramsList;
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ category: string; slug: string }>;
}): Promise<Metadata> {
  const { category: routeSlug, slug } = await params;
  const resolved = getProductInCategory(routeSlug, slug);
  if (resolved === undefined) {
    return {
      title: "Hardware Specifications",
      robots: { index: false, follow: false },
    };
  }
  const { product, category } = resolved;
  const fullName = formatFullModelName(product);
  const softwareCompatibility = getSoftwareCompatibility();
  const summaryFact = resolveProductSummaryFact(product, category, softwareCompatibility);
  const primaryImage = product.images[0]?.publicPath;
  const baseMeta = buildPageMetadata({
    title: formatProductSeoTitle(product),
    description: summaryFact,
    canonicalPath: `/${category.routeSlug}/${product.slug}/`,
    ...(primaryImage !== undefined ? { ogImagePath: primaryImage, ogImageAlt: fullName } : { ogImageAlt: fullName }),
  });

  return {
    ...baseMeta,
    alternates: {
      ...baseMeta.alternates,
      types: {
        "text/markdown": `/md/${product.category}/${product.slug}.md`,
      },
    },
  };
}

export default async function ProductDetailPage({
  params,
}: {
  readonly params: Promise<{ category: string; slug: string }>;
}) {
  const { category: routeSlug, slug } = await params;
  const resolved = getProductInCategory(routeSlug, slug);

  if (resolved === undefined) {
    const fallbackCategory = getCategoryByRouteSlug(routeSlug) ?? getCategoryById("launch-monitor");
    return (
      <main className="mx-auto flex w-full max-w-[1280px] flex-col items-center justify-center gap-4 px-5 py-16 text-center sm:px-6">
        <h1 className="font-heading text-2xl font-bold text-foreground">Select a hardware model</h1>
        <p className="max-w-md text-sm text-muted-foreground">
          Browse verified specifications, minimum garage dimensions, and 3-year ownership costs across all categories.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {fallbackCategory !== undefined && (
            <Button asChild variant="brand" size="pill">
              <Link href={getCategoryHref(fallbackCategory)}>Browse {fallbackCategory.pluralName}</Link>
            </Button>
          )}
          <Button asChild variant="outline" size="pill">
            <Link href="/compare/">Compare Models</Link>
          </Button>
        </div>
      </main>
    );
  }

  const { product, category } = resolved;
  const fullName = formatFullModelName(product);
  const brand = getBrandBySlug(product.brandSlug);
  const categoryProducts = getProductsByCategory(category.id);
  const retailers = getRetailers();
  const softwareCompatibility = getSoftwareCompatibility();
  const summaryFact = resolveProductSummaryFact(product, category, softwareCompatibility);
  const verifiedDate = product.lastVerifiedAt.slice(0, 10);
  const sourceDomainCount = countUniqueProductSourceDomains(product);
  const mdDossierHref = `/md/${product.category}/${product.slug}.md`;

  const predecessor = product.predecessorSlug !== null ? getProductBySlug(product.predecessorSlug) : undefined;
  const successor = categoryProducts.find((item) => item.predecessorSlug === product.slug);

  const relatedVsPairs = getCuratedVsPairs().filter(
    (pair) => pair.productASlug === product.slug || pair.productBSlug === product.slug,
  );
  const peerAlternatives = categoryProducts
    .filter((item) => item.slug !== product.slug && item.availability === "current")
    .slice(0, 3);

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <ProductJsonLd product={product} category={category} summaryFact={summaryFact} />

      {/* Breadcrumb Navigation */}
      <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <Link href={getCategoryHref(category)} className="hover:text-foreground">
          {category.pluralName}
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">{fullName}</span>
      </nav>

      {/* Desktop Two-Column Layout: Left Specs + Right 360px Sticky TCO & Retailer Card */}
      <div className="flex flex-col items-start gap-6 lg:flex-row lg:gap-8">
        {/* Left Main Content Column */}
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          {/* Title & Meta Row */}
          <header className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {brand !== undefined ? (
                <Link
                  href={`/brands/${brand.slug}/`}
                  className="font-semibold tracking-wider text-muted-foreground uppercase hover:text-foreground hover:underline"
                >
                  {brand.name}
                </Link>
              ) : (
                <span className="font-semibold tracking-wider text-muted-foreground uppercase">
                  {product.brandName}
                </span>
              )}
              <span className="text-border">·</span>
              <span className="text-muted-foreground">{category.singularName}</span>
              {product.releaseYear !== null && (
                <>
                  <span className="text-border">·</span>
                  <span className="text-muted-foreground tabular-nums">{product.releaseYear}</span>
                </>
              )}
              <AvailabilityBadge availability={product.availability} />
            </div>

            <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">{fullName}</h1>
          </header>

          {/* Hero Image / Crisp Category Wireframe */}
          <ProductThumbnail
            product={product}
            priority
            className="aspect-[16/10] max-h-[380px] w-full rounded-xl border border-border"
            imgClassName="p-6"
          />

          {/* Verified Summary Fact Sentence */}
          <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-5">
            <ShieldCheckIcon className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <p className="text-base leading-[26px] text-foreground">{summaryFact}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  Verified {verifiedDate} across {String(sourceDomainCount)} official/retailer{" "}
                  {sourceDomainCount === 1 ? "source" : "sources"}
                </span>
                <a href={mdDossierHref} className="font-medium underline underline-offset-3 hover:text-foreground">
                  Plain-text spec dossier (.md)
                </a>
              </div>
            </div>
          </div>

          {hasSpaceRequirementPage(product.slug) && (
            <Link
              href={getSpaceRequirementsHref(product, getAllCategories())}
              className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-5 py-4 transition-colors hover:border-foreground/40"
            >
              <span className="min-w-0">
                <span className="block text-[15px] leading-[22px] font-semibold text-foreground group-hover:underline">
                  {formatShortFullName(product)} space requirements
                </span>
                <span className="block text-sm text-muted-foreground">
                  Room depth, width, ceiling and common rooms checked
                </span>
              </span>
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          )}

          {/* Generation Upgrade Diff Table (when predecessor or successor exists) */}
          <GenerationDiffCard product={product} predecessor={predecessor} successor={successor} category={category} />

          {/* Grouped Specification Tables */}
          <ProductSpecTable
            product={product}
            category={category}
            percentileByKey={buildSpecPercentileMap(product, category, categoryProducts)}
          />

          {/* Lightweight Spec Correction Link */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
            <span>Spot an outdated dimension, missing citation, or firmware change?</span>
            <Link
              href={`/contact/?reason=spec-correction&model=${encodeURIComponent(product.slug)}`}
              className="font-medium text-foreground underline underline-offset-3 hover:text-brand"
            >
              Report a spec correction →
            </Link>
          </div>

          {/* Curated Head-to-Head Matchups Involving This Product */}
          {relatedVsPairs.length > 0 && (
            <section aria-labelledby="product-vs-heading" className="flex flex-col gap-3 pt-2">
              <h2 id="product-vs-heading" className="font-heading text-lg font-semibold text-foreground">
                Direct Comparisons
              </h2>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {relatedVsPairs.map((pair) => (
                  <Link
                    key={pair.slug}
                    href={`/vs/${pair.slug}/`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm font-medium text-foreground transition-colors hover:border-foreground/40"
                  >
                    <span className="line-clamp-2">{pair.headline}</span>
                    <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right 360px Sticky TCO & Multi-Channel Affiliate Card */}
        <TcoAffiliateCard
          product={product}
          brand={brand}
          retailers={retailers}
          softwareCompatibility={softwareCompatibility}
        />
      </div>

      {/* Same-Category Alternatives */}
      {peerAlternatives.length > 0 && (
        <section
          aria-labelledby="alternatives-heading"
          className="mt-10 flex flex-col gap-4 border-t border-border pt-8"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="alternatives-heading" className="font-heading text-lg font-semibold text-foreground">
              Other {category.pluralName}
            </h2>
            <Link
              href={getCategoryHref(category)}
              className="text-sm font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              View all {category.pluralName.toLowerCase()} →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {peerAlternatives.map((peer) => (
              <ProductCard key={peer.slug} product={peer} category={category} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
