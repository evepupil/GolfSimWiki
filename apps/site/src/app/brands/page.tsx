import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import { getAllBrands, getAllCategories, getAllProducts } from "@/lib/catalog-data";
import { extractDomainLabel } from "@/components/catalog/safe-outbound-links";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata } from "@/lib/seo";

const BRANDS_DESCRIPTION =
  "Directory of indoor golf launch monitor, projector, impact enclosure, hitting mat, and simulator software manufacturers indexed on GolfSimWiki.";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Hardware & Software Brands",
  description: BRANDS_DESCRIPTION,
  canonicalPath: "/brands/",
});

export default function BrandsDirectoryPage() {
  const brands = getAllBrands();
  const products = getAllProducts();
  const categories = getAllCategories();
  const catNameById = new Map(categories.map((c) => [c.id, c.pluralName]));

  const sortedBrands = [...brands].sort((a, b) => a.name.localeCompare(b.name));
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Brands", path: "/brands/" },
    ]),
    buildItemListJsonLd({
      name: "Golf Simulator Hardware & Software Brands",
      description: BRANDS_DESCRIPTION,
      items: sortedBrands.map((brand) => ({
        name: brand.name,
        path: `/brands/${brand.slug}/`,
      })),
    }),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Brands</span>
      </nav>

      <header className="mb-6 flex flex-col gap-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">Brands Directory</h1>
          <span className="text-sm font-medium text-muted-foreground tabular-nums">
            {String(sortedBrands.length)} verified {sortedBrands.length === 1 ? "manufacturer" : "manufacturers"}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">
          Official manufacturer profiles and indexed hardware/software lineups.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {sortedBrands.map((brand) => {
          const brandProducts = products.filter((p) => p.brandSlug === brand.slug);
          const uniqueCats = [...new Set(brandProducts.map((p) => p.category))];

          return (
            <Link
              key={brand.slug}
              href={`/brands/${brand.slug}/`}
              className="group flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/40"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-heading text-lg font-semibold text-foreground group-hover:underline">
                    {brand.name}
                  </h2>
                  {brand.country !== undefined && (
                    <Badge variant="outline" className="text-[11px]">
                      {brand.country}
                    </Badge>
                  )}
                </div>
                <span className="truncate text-xs text-muted-foreground">{extractDomainLabel(brand.websiteUrl)}</span>
                {uniqueCats.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {uniqueCats.map((catId) => (
                      <Badge key={catId} variant="secondary" className="text-[11px]">
                        {catNameById.get(catId) ?? catId}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-xs font-medium text-foreground">
                <span className="tabular-nums">
                  {String(brandProducts.length)} indexed {brandProducts.length === 1 ? "model" : "models"}
                </span>
                <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
