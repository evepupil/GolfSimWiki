import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import {
  getAllCategories,
  getAllProducts,
  getCategoryById,
  getGuideBySlug,
  getGuides,
  getProductsByCategory,
  getSoftwareCompatibility,
} from "@/lib/catalog-data";
import { matchesGuidePreset } from "@/lib/guide-matching";
import { formatFullModelName, getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { GuideDetailClient } from "@/components/catalog/guide-detail-client";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata } from "@/lib/seo";

export function generateStaticParams(): { slug: string }[] {
  const guides = getGuides();
  if (guides.length === 0) {
    return [{ slug: "overview" }];
  }
  return guides.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { readonly params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  if (guide === undefined) {
    return {
      title: "Scenario Buying Guides",
      robots: { index: false, follow: false },
    };
  }
  return buildPageMetadata({
    title: guide.title,
    description: guide.description,
    canonicalPath: `/guides/${guide.slug}/`,
  });
}

export default async function GuideDetailPage({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuideBySlug(slug);
  const allGuides = getGuides();
  const allCategories = getAllCategories();

  if (guide === undefined) {
    return (
      <main className="mx-auto flex w-full max-w-[1280px] flex-col items-center justify-center gap-4 px-5 py-16 text-center sm:px-6">
        <h1 className="font-heading text-2xl font-bold text-foreground">Select a scenario buying guide</h1>
        <Button asChild variant="brand" size="pill">
          <Link href="/guides/">Browse All Guides</Link>
        </Button>
      </main>
    );
  }

  const category = getCategoryById(guide.category) ?? allCategories[0]!;
  const categoryProducts = getProductsByCategory(guide.category);
  const allProducts = getAllProducts();
  const compatibilityRules = getSoftwareCompatibility();
  const matchedProducts = categoryProducts.filter((product) =>
    matchesGuidePreset(product, category, guide, compatibilityRules, allProducts),
  );
  const relatedGuides = allGuides.filter((item) => item.slug !== guide.slug).slice(0, 4);

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Guides", path: "/guides/" },
      { name: guide.title, path: `/guides/${guide.slug}/` },
    ]),
    buildItemListJsonLd({
      name: guide.title,
      description: guide.description,
      items: matchedProducts.map((product) => ({
        name: formatFullModelName(product),
        path: getProductHref(product, allCategories),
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
        <Link href="/guides/" className="hover:text-foreground">
          Guides
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">{guide.title}</span>
      </nav>

      <header className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1.5">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
            {guide.title}
          </h1>
          <p className="max-w-3xl text-sm leading-5 text-muted-foreground">{guide.description}</p>
        </div>
        <Button asChild variant="outline" size="pill" className="shrink-0">
          <Link href={getCategoryHref(category)}>All {category.pluralName} →</Link>
        </Button>
      </header>

      <GuideDetailClient
        guide={guide}
        category={category}
        categoryProducts={categoryProducts}
        compatibilityRules={compatibilityRules}
      />

      {relatedGuides.length > 0 && (
        <section
          aria-labelledby="other-guides-heading"
          className="mt-10 flex flex-col gap-3 border-t border-border pt-8"
        >
          <h2 id="other-guides-heading" className="font-heading text-lg font-semibold text-foreground">
            Other Room &amp; Budget Guides
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {relatedGuides.map((other) => (
              <Link
                key={other.slug}
                href={`/guides/${other.slug}/`}
                className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 transition-colors hover:border-foreground/40"
              >
                <div className="min-w-0">
                  <div className="font-medium text-foreground group-hover:underline">{other.title}</div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{other.description}</p>
                </div>
                <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
