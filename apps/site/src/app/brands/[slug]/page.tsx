import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import { getAllBrands, getAllCategories, getBrandBySlug, getProductsByBrand } from "@/lib/catalog-data";
import { formatFullModelName, getProductHref } from "@/components/catalog/catalog-links";
import { ProductCard } from "@/components/catalog/product-card";
import { extractDomainLabel, isValidHttpsUrl } from "@/components/catalog/safe-outbound-links";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata, formatBrandSeoTitle } from "@/lib/seo";

export function generateStaticParams(): { slug: string }[] {
  const brands = getAllBrands();
  if (brands.length === 0) {
    return [{ slug: "overview" }];
  }
  return brands.map((b) => ({ slug: b.slug }));
}

export async function generateMetadata({ params }: { readonly params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const brand = getBrandBySlug(slug);
  if (brand === undefined) {
    return {
      title: "Manufacturer Profile",
      robots: { index: false, follow: false },
    };
  }
  return buildPageMetadata({
    title: formatBrandSeoTitle(brand),
    description: `Verified specifications, minimum garage room dimensions, and 3-year ownership costs for ${brand.name} indoor golf products.`,
    canonicalPath: `/brands/${brand.slug}/`,
  });
}

export default async function BrandDetailPage({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const brand = getBrandBySlug(slug);
  const categories = getAllCategories();

  if (brand === undefined) {
    return (
      <main className="mx-auto flex w-full max-w-[1280px] flex-col items-center justify-center gap-4 px-5 py-16 text-center sm:px-6">
        <h1 className="font-heading text-2xl font-bold text-foreground">Select a manufacturer</h1>
        <Button asChild variant="brand" size="pill">
          <Link href="/brands/">View All Brands</Link>
        </Button>
      </main>
    );
  }

  const brandProducts = getProductsByBrand(brand.slug);
  const categoriesWithProducts = categories
    .map((cat) => ({
      category: cat,
      items: brandProducts.filter((p) => p.category === cat.id),
    }))
    .filter((group) => group.items.length > 0);
  const hasSafeWebsiteUrl = isValidHttpsUrl(brand.websiteUrl);
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Brands", path: "/brands/" },
      { name: brand.name, path: `/brands/${brand.slug}/` },
    ]),
    buildItemListJsonLd({
      name: `${brand.name} Indexed Models`,
      description: `Verified ${brand.name} indoor golf simulator products indexed on GolfSimWiki.`,
      items: brandProducts.map((product) => ({
        name: formatFullModelName(product),
        path: getProductHref(product, categories),
      })),
    }),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <Link href="/brands/" className="hover:text-foreground">
          Brands
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">{brand.name}</span>
      </nav>

      <header className="mb-8 flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-6 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">{brand.name}</h1>
            {brand.country !== undefined && <Badge variant="outline">{brand.country}</Badge>}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {String(brandProducts.length)} verified {brandProducts.length === 1 ? "model" : "models"} indexed on
            GolfSimWiki
          </p>
        </div>

        {hasSafeWebsiteUrl && (
          <Button asChild variant="outline" size="pill">
            <a href={brand.websiteUrl.trim()} target="_blank" rel="noopener noreferrer">
              <span>{extractDomainLabel(brand.websiteUrl)}</span>
              <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
            </a>
          </Button>
        )}
      </header>

      {categoriesWithProducts.length > 0 ? (
        <div className="flex flex-col gap-8">
          {categoriesWithProducts.map(({ category, items }) => (
            <section key={category.id} aria-labelledby={`brand-cat-${category.id}`} className="flex flex-col gap-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 id={`brand-cat-${category.id}`} className="font-heading text-xl font-semibold text-foreground">
                  {category.pluralName}
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {String(items.length)} {items.length === 1 ? "model" : "models"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((product) => (
                  <ProductCard key={product.slug} product={product} category={category} />
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No models are currently exported under {brand.name}.
        </div>
      )}
    </main>
  );
}
