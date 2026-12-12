import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import type { CatalogProduct, CategoryDefinition, GuideTopic, TopicHub } from "@golfsim/catalog";
import { resolveEditorialTokens } from "@golfsim/sim-core";
import { getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { GuideDetailClient } from "@/components/catalog/guide-detail-client";
import { AnswerBox } from "@/components/insights/answer-box";
import { ContentSection } from "@/components/insights/content-section";
import { LinkChips } from "@/components/insights/link-chips";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { formatShortFullName, getHubHref, getSpaceRequirementsHref } from "@/lib/content-links";
import { getGuideCeilingMm } from "@/lib/guide-matching";
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from "@/lib/seo";
import { buildGuideAnswer } from "./guide-answer";
import { GuideComparisonTable, type GuideTableEntry } from "./guide-comparison-table";

export interface GuideViewProps {
  readonly guide: GuideTopic;
  readonly category: CategoryDefinition;
  readonly categories: readonly CategoryDefinition[];
  readonly matchedProducts: readonly CatalogProduct[];
  readonly relatedGuides: readonly GuideTopic[];
  readonly relatedHubs: readonly TopicHub[];
  readonly spacePageSlugs: ReadonlySet<string>;
}

/** Scenario guide: computed answer, side-by-side table, tips, then the filterable model cards. */
export function GuideView({
  guide,
  category,
  categories,
  matchedProducts,
  relatedGuides,
  relatedHubs,
  spacePageSlugs,
}: GuideViewProps) {
  const answer = buildGuideAnswer({
    category,
    matched: matchedProducts,
    ceilingMm: getGuideCeilingMm(guide),
    nameOf: formatShortFullName,
  });
  const intro = guide.intro !== undefined ? resolveEditorialTokens(guide.intro) : null;
  const tips = (guide.tips ?? []).map(resolveEditorialTokens);
  const entries: GuideTableEntry[] = matchedProducts.map((product) => ({
    product,
    name: formatShortFullName(product),
    href: spacePageSlugs.has(product.slug)
      ? getSpaceRequirementsHref(product, categories)
      : getProductHref(product, categories),
  }));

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
        name: formatShortFullName(product),
        path: getProductHref(product, categories),
      })),
    }),
  ];

  return (
    <main
      data-page-template="guide"
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-5 py-6 sm:px-6 sm:py-8"
    >
      <JsonLd data={structuredData} />
      <div className="flex flex-col gap-4">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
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

        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold break-words text-foreground sm:text-[28px] sm:leading-[34px]">
            {guide.title}
          </h1>
          <Button asChild variant="outline" size="pill" className="shrink-0">
            <Link href={getCategoryHref(category)}>All {category.pluralName} →</Link>
          </Button>
        </header>

        <AnswerBox>{answer}</AnswerBox>
        {intro !== null && <p className="max-w-3xl text-[15px] leading-[26px] text-foreground">{intro}</p>}
      </div>

      {entries.length > 0 && (
        <ContentSection id="side-by-side" heading="Side by side">
          <GuideComparisonTable category={guide.category} entries={entries} caption={guide.title} />
        </ContentSection>
      )}

      {tips.length > 0 && (
        <ContentSection id="tips" heading="Before you buy">
          <ul className="flex max-w-3xl list-disc flex-col gap-2 pl-5 text-[15px] leading-[26px] text-foreground">
            {tips.map((tip) => (
              <li key={tip}>{tip}</li>
            ))}
          </ul>
        </ContentSection>
      )}

      <ContentSection id="models" heading={`Matching ${category.pluralName.toLowerCase()}`}>
        <GuideDetailClient guide={guide} category={category} matchedProducts={matchedProducts} />
      </ContentSection>

      {relatedHubs.length > 0 && (
        <ContentSection id="related-hubs" heading="Plan the room">
          <LinkChips links={relatedHubs.map((hub) => ({ href: getHubHref(hub), label: hub.title }))} />
        </ContentSection>
      )}

      {relatedGuides.length > 0 && (
        <section aria-labelledby="other-guides-heading" className="flex flex-col gap-3 border-t border-border pt-8">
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
