import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import {
  getAllCategories,
  getCategoryByRouteSlug,
  getCuratedVsPairs,
  getGuides,
  getProductsByCategory,
} from "@/lib/catalog-data";
import { formatFullModelName } from "@/components/catalog/catalog-links";
import { CategoryCatalogView } from "@/features/filter-list/category-catalog-view";

const SITE_ORIGIN = "https://golfsimwiki.com";

export function generateStaticParams(): { category: string }[] {
  const categories = getAllCategories();
  if (categories.length === 0) {
    return [{ category: "launch-monitors" }];
  }
  return categories.map((cat) => ({ category: cat.routeSlug }));
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category: routeSlug } = await params;
  const category = getCategoryByRouteSlug(routeSlug);
  if (category === undefined) {
    return {
      title: "Hardware Categories",
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `${category.pluralName} — Verified Specs, Room Thresholds & 3-Year Cost`,
    description: category.description,
    alternates: {
      canonical: `/${category.routeSlug}/`,
    },
  };
}

export default async function CategoryListPage({ params }: { readonly params: Promise<{ category: string }> }) {
  const { category: routeSlug } = await params;
  const allCategories = getAllCategories();
  const category = getCategoryByRouteSlug(routeSlug) ?? allCategories[0];

  if (category === undefined) {
    return (
      <main className="mx-auto w-full max-w-[1168px] px-5 py-12 sm:px-6">
        <h1 className="font-heading text-2xl font-bold">Hardware Categories</h1>
      </main>
    );
  }

  const products = getProductsByCategory(category.id);
  const categoryVsPairs = getCuratedVsPairs().filter((pair) => pair.category === category.id);
  const categoryGuides = getGuides().filter((guide) => guide.category === category.id);

  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: category.pluralName,
    description: category.description,
    numberOfItems: products.length,
    itemListElement: products.map((product, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: formatFullModelName(product),
      url: `${SITE_ORIGIN}/${category.routeSlug}/${product.slug}/`,
    })),
  };

  return (
    <main className="mx-auto w-full max-w-[1168px] px-5 py-6 sm:px-6 sm:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }} />

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">{category.pluralName}</span>
      </nav>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading {category.pluralName.toLowerCase()}...
          </div>
        }
      >
        <CategoryCatalogView
          category={category}
          allCategories={allCategories}
          products={products}
          categoryVsPairs={categoryVsPairs}
          categoryGuides={categoryGuides}
        />
      </Suspense>
    </main>
  );
}
