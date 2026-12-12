import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon, ScaleIcon } from "lucide-react";
import {
  getAllCategories,
  getAllProducts,
  getCategoryById,
  getCuratedVsPairs,
  getProductBySlug,
  getSoftwareCompatibility,
  hasSpaceRequirementPage,
} from "@/lib/catalog-data";
import { formatFullModelName, getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { resolveProductSummaryFact } from "@golfsim/catalog";
import { buildPairVerdicts } from "@golfsim/sim-core";
import { CompareMatrix } from "@/features/compare/compare-matrix";
import { VsExtraBlock } from "@/features/compare/vs-extra-block";
import { ContentSection } from "@/components/insights/content-section";
import { LinkChips, type LinkChip } from "@/components/insights/link-chips";
import { PairVerdictList } from "@/components/insights/pair-verdict-list";
import { formatShortFullName, getSpaceRequirementsHref } from "@/lib/content-links";
import { Button } from "@/components/ui/button";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata } from "@/lib/seo";

/** Third-party simulator software used for launch monitor 3-year cost verdicts. */
const REFERENCE_SOFTWARE_SLUG = "gspro";

export function generateStaticParams(): { pair: string }[] {
  const pairs = getCuratedVsPairs();
  if (pairs.length === 0) {
    return [{ pair: "overview" }];
  }
  return pairs.map((item) => ({ pair: item.slug }));
}

export async function generateMetadata({ params }: { readonly params: Promise<{ pair: string }> }): Promise<Metadata> {
  const { pair: pairSlug } = await params;
  const match = getCuratedVsPairs().find((item) => item.slug === pairSlug);
  const productA = match !== undefined ? getProductBySlug(match.productASlug) : undefined;
  const productB = match !== undefined ? getProductBySlug(match.productBSlug) : undefined;
  if (match === undefined || productA === undefined || productB === undefined) {
    return {
      title: "Select Models to Compare",
      robots: { index: false, follow: false },
    };
  }
  const nameA = formatFullModelName(productA);
  const nameB = formatFullModelName(productB);
  const shortPairTitle = `${nameA} vs. ${nameB}: Specs & 3-Yr Cost`;
  const seoTitle = match.headline.length <= 52 ? match.headline : shortPairTitle;

  return buildPageMetadata({
    title: seoTitle,
    description: `${match.headline}. Compare minimum room dimensions, verified specifications, and 3-year ownership cost side-by-side.`,
    canonicalPath: `/vs/${match.slug}/`,
  });
}

export default async function CuratedVsPairPage({ params }: { readonly params: Promise<{ pair: string }> }) {
  const { pair: pairSlug } = await params;
  const allCategories = getAllCategories();
  const curatedPairs = getCuratedVsPairs();
  const matchedPair = curatedPairs.find((item) => item.slug === pairSlug);

  const productA = matchedPair !== undefined ? getProductBySlug(matchedPair.productASlug) : undefined;
  const productB = matchedPair !== undefined ? getProductBySlug(matchedPair.productBSlug) : undefined;
  const category =
    matchedPair !== undefined ? (getCategoryById(matchedPair.category) ?? allCategories[0]) : allCategories[0];

  if (matchedPair === undefined || productA === undefined || productB === undefined || category === undefined) {
    const sampleProducts = getAllProducts().slice(0, 6);

    return (
      <main className="mx-auto w-full max-w-[1280px] px-5 py-10 sm:px-6">
        <div className="flex flex-col items-center justify-center gap-5 rounded-xl border border-border bg-card px-6 py-12 text-center">
          <ScaleIcon className="size-8 text-brand" aria-hidden="true" />
          <div className="flex flex-col gap-1.5">
            <h1 className="font-heading text-2xl font-bold text-foreground">Select models to compare</h1>
            <p className="max-w-md text-sm text-muted-foreground">
              Choose any 2 to 4 hardware or software models in the interactive comparison tool to view side-by-side room
              requirements and 3-year true cost.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button asChild variant="brand" size="pill">
              <Link href="/compare/">Open Interactive Compare</Link>
            </Button>
            <Button asChild variant="outline" size="pill">
              <Link href="/calculator/">Space Calculator</Link>
            </Button>
          </div>

          {sampleProducts.length > 0 && (
            <div className="mt-2 flex flex-wrap justify-center gap-2 border-t border-border pt-5">
              {sampleProducts.map((item) => (
                <Link
                  key={item.slug}
                  href={getProductHref(item, allCategories)}
                  className="rounded-full border border-border bg-secondary/40 px-3 py-1 text-xs font-medium text-foreground hover:border-foreground"
                >
                  {formatFullModelName(item)}
                </Link>
              ))}
            </div>
          )}
        </div>
      </main>
    );
  }

  const verdicts = buildPairVerdicts(productA, productB, {
    softwareCompatibility: getSoftwareCompatibility(),
    referenceSoftware: getProductBySlug(REFERENCE_SOFTWARE_SLUG) ?? null,
  });
  const nameBySlug = new Map([
    [productA.slug, formatShortFullName(productA)],
    [productB.slug, formatShortFullName(productB)],
  ]);
  const compatibilityRules = getSoftwareCompatibility();
  const modelSummaries = [productA, productB].map((product) => ({
    product,
    name: formatShortFullName(product),
    fact: resolveProductSummaryFact(product, category, compatibilityRules),
    href: getProductHref(product, allCategories),
  }));
  const spaceLinks: LinkChip[] = [productA, productB]
    .filter((product) => hasSpaceRequirementPage(product.slug))
    .map((product) => ({
      href: getSpaceRequirementsHref(product, allCategories),
      label: `${formatShortFullName(product)} space requirements`,
    }));

  const otherPairs = curatedPairs
    .filter((item) => item.slug !== matchedPair.slug && item.category === matchedPair.category)
    .slice(0, 4);

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: category.pluralName, path: getCategoryHref(category) },
      { name: `${productA.modelName} vs. ${productB.modelName}`, path: `/vs/${matchedPair.slug}/` },
    ]),
    buildItemListJsonLd({
      name: matchedPair.headline,
      description: `Side-by-side comparison of ${formatFullModelName(productA)} and ${formatFullModelName(productB)}.`,
      items: [
        { name: formatFullModelName(productA), path: getProductHref(productA, allCategories) },
        { name: formatFullModelName(productB), path: getProductHref(productB, allCategories) },
      ],
    }),
  ];

  return (
    <main data-page-template="vs" className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <Link href={getCategoryHref(category)} className="hover:text-foreground">
          {category.pluralName}
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">
          {productA.modelName} vs. {productB.modelName}
        </span>
      </nav>

      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
          {matchedPair.headline}
        </h1>
        <Button asChild variant="outline" size="pill" className="shrink-0">
          <Link href={`/compare/?models=${encodeURIComponent(`${productA.slug},${productB.slug}`)}`}>
            <span>+ Add 3rd or 4th Model</span>
          </Link>
        </Button>
      </div>

      {verdicts.length > 0 && (
        <div className="mb-8">
          <ContentSection id="verdicts" heading="Which one to pick">
            <PairVerdictList verdicts={verdicts} nameBySlug={nameBySlug} />
            <LinkChips links={spaceLinks} />
          </ContentSection>
        </div>
      )}

      <div className="mb-8">
        <ContentSection id="about-models" heading="About each model">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {modelSummaries.map((item) => (
              <div key={item.product.slug} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
                <Link
                  href={item.href}
                  className="text-[15px] leading-[22px] font-semibold text-foreground hover:underline"
                >
                  {item.name}
                </Link>
                <p className="text-sm leading-6 break-words text-muted-foreground">{item.fact}</p>
              </div>
            ))}
          </div>
        </ContentSection>
      </div>

      <div className="mb-8 empty:hidden">
        <VsExtraBlock
          products={[productA, productB]}
          categories={allCategories}
          allProducts={getAllProducts()}
          compatibilityRules={compatibilityRules}
        />
      </div>

      <CompareMatrix products={[productA, productB]} category={category} />

      {otherPairs.length > 0 && (
        <section aria-labelledby="more-vs-heading" className="mt-8 flex flex-col gap-3 border-t border-border pt-6">
          <h2 id="more-vs-heading" className="font-heading text-lg font-semibold text-foreground">
            More {category.singularName} Comparisons
          </h2>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {otherPairs.map((pair) => (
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
    </main>
  );
}
