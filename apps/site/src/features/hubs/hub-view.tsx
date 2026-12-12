import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import type { CatalogProduct, CategoryDefinition, GuideTopic, TopicHub } from "@golfsim/catalog";
import { buildProjectorThrowProfile, resolveEditorialTokens } from "@golfsim/sim-core";
import { getProductHref } from "@/components/catalog/catalog-links";
import { AnswerBox } from "@/components/insights/answer-box";
import { ContentSection } from "@/components/insights/content-section";
import { EditorialSections } from "@/components/insights/editorial-sections";
import { FaqList } from "@/components/insights/faq-list";
import { LinkChips, type LinkChip } from "@/components/insights/link-chips";
import type { ThrowTableEntry } from "@/components/insights/throw-distance-table";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { formatShortFullName, getHubHref, getSpaceRequirementsHref } from "@/lib/content-links";
import { buildBreadcrumbJsonLd, buildFaqJsonLd } from "@/lib/seo";
import { CeilingBlock } from "./blocks/ceiling-block";
import { GarageBlock } from "./blocks/garage-block";
import type { HubModelLink } from "./blocks/hub-model-link";
import { ProjectorBlock } from "./blocks/projector-block";
import { RoomSizeBlock } from "./blocks/room-size-block";
import { HUB_RELATED_GUIDES } from "./hub-related";

export interface HubViewProps {
  readonly hub: TopicHub;
  readonly hubs: readonly TopicHub[];
  readonly guides: readonly GuideTopic[];
  readonly products: readonly CatalogProduct[];
  readonly spacePageSlugs: ReadonlySet<string>;
  readonly categories: readonly CategoryDefinition[];
}

function toModelLink(
  product: CatalogProduct,
  spacePageSlugs: ReadonlySet<string>,
  categories: readonly CategoryDefinition[],
): HubModelLink {
  return {
    product,
    name: formatShortFullName(product),
    href: spacePageSlugs.has(product.slug)
      ? getSpaceRequirementsHref(product, categories)
      : getProductHref(product, categories),
  };
}

function TopicBlock({ hub, products, spacePageSlugs, categories }: Omit<HubViewProps, "hubs" | "guides">) {
  const launchMonitors = products.filter((product) => product.category === "launch-monitor");
  switch (hub.topic) {
    case "ceiling-height":
      return <CeilingBlock launchMonitors={launchMonitors.map((p) => toModelLink(p, spacePageSlugs, categories))} />;
    case "room-size":
      return <RoomSizeBlock launchMonitors={launchMonitors.map((p) => toModelLink(p, spacePageSlugs, categories))} />;
    case "garage":
      return <GarageBlock launchMonitors={launchMonitors.map((p) => toModelLink(p, spacePageSlugs, categories))} />;
    case "projector-distance": {
      const entries: ThrowTableEntry[] = [];
      for (const product of products) {
        if (product.category !== "projector") {
          continue;
        }
        const profile = buildProjectorThrowProfile(product);
        if (profile !== null) {
          entries.push({ name: formatShortFullName(product), href: getProductHref(product, categories), profile });
        }
      }
      return <ProjectorBlock entries={entries} />;
    }
  }
}

/** Topic hub: computed answer and tables first, then the explainer and FAQ. */
export function HubView({ hub, hubs, guides, products, spacePageSlugs, categories }: HubViewProps) {
  const path = getHubHref(hub);
  const faqs = hub.faq.map((item) => ({
    question: item.question,
    answer: resolveEditorialTokens(item.answer),
  }));
  const sections = hub.sections.map((section) => ({
    heading: section.heading,
    paragraphs: section.paragraphs.map(resolveEditorialTokens),
  }));
  const guideBySlug = new Map(guides.map((guide) => [guide.slug, guide]));
  const relatedLinks: LinkChip[] = [
    ...HUB_RELATED_GUIDES[hub.topic]
      .map((slug) => guideBySlug.get(slug))
      .filter((guide): guide is GuideTopic => guide !== undefined)
      .map((guide) => ({ href: `/guides/${guide.slug}/`, label: guide.title })),
    ...hubs
      .filter((other) => other.slug !== hub.slug)
      .map((other) => ({ href: getHubHref(other), label: other.title })),
  ];

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Guides", path: "/guides/" },
      { name: hub.title, path },
    ]),
    ...(faqs.length > 0 ? [buildFaqJsonLd(faqs)] : []),
  ];

  return (
    <main
      data-page-template="hub"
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
          <span className="font-medium text-foreground">{hub.title}</span>
        </nav>
        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold break-words text-foreground sm:text-[28px] sm:leading-[34px]">
            {hub.title}
          </h1>
          <Button asChild variant="brand" size="pill" className="shrink-0">
            <Link href="/calculator/">Check your room</Link>
          </Button>
        </header>
        <AnswerBox>{resolveEditorialTokens(hub.intro)}</AnswerBox>
      </div>

      <TopicBlock hub={hub} products={products} spacePageSlugs={spacePageSlugs} categories={categories} />

      <EditorialSections sections={sections} />

      <FaqList faqs={faqs} />

      {relatedLinks.length > 0 && (
        <ContentSection id="related" heading="Related guides">
          <LinkChips links={relatedLinks} />
        </ContentSection>
      )}
    </main>
  );
}
