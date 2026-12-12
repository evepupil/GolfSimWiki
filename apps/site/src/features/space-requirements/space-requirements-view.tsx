import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import {
  resolveProductSummaryFact,
  type CatalogProduct,
  type CategoryDefinition,
  type CuratedVsPair,
  type SoftwareCompatibilityRule,
  type TopicHub,
} from "@golfsim/catalog";
import {
  REFERENCE_ROOMS,
  buildLaunchMonitorRoomFitMatrix,
  buildLaunchMonitorSetupFacts,
  buildLaunchMonitorSpaceProfile,
  buildSpaceAnswer,
  buildSpaceFaq,
  evaluateRoom,
  formatDualRoomSize,
  getReferenceRoom,
  withIndefiniteArticle,
} from "@golfsim/sim-core";
import { buildCalculatorHrefForProduct, getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { AnswerBox } from "@/components/insights/answer-box";
import { ContentSection } from "@/components/insights/content-section";
import { FactList } from "@/components/insights/fact-list";
import { FaqList } from "@/components/insights/faq-list";
import { LinkChips, type LinkChip } from "@/components/insights/link-chips";
import { ManufacturerNotes } from "@/components/insights/manufacturer-notes";
import { RoomFitMatrixTable } from "@/components/insights/room-fit-matrix-table";
import { SpaceRequirementsTable } from "@/components/insights/space-requirements-table";
import { JsonLd } from "@/components/seo/json-ld";
import { Button } from "@/components/ui/button";
import { findPairsForProduct, formatShortFullName, getHubHref } from "@/lib/content-links";
import { buildBreadcrumbJsonLd, buildFaqJsonLd } from "@/lib/seo";
import { ReferenceBlueprint } from "./reference-blueprint";

/** Hub topics worth linking from every model space page. */
const RELATED_HUB_TOPICS = new Set<TopicHub["topic"]>(["room-size", "ceiling-height", "garage"]);

/** Fallback room for the blueprint when no reference room takes a full driver swing. */
const FALLBACK_BLUEPRINT_ROOM_ID = "bonus-room" as const;

export interface SpaceRequirementsViewProps {
  readonly product: CatalogProduct;
  readonly category: CategoryDefinition;
  readonly categories: readonly CategoryDefinition[];
  readonly pairs: readonly CuratedVsPair[];
  readonly hubs: readonly TopicHub[];
  readonly compatibilityRules: readonly SoftwareCompatibilityRule[];
  readonly softwareProducts: readonly CatalogProduct[];
  readonly canonicalPath: string;
}

export function SpaceRequirementsView({
  product,
  category,
  categories,
  pairs,
  hubs,
  compatibilityRules,
  softwareProducts,
  canonicalPath,
}: SpaceRequirementsViewProps) {
  const name = formatShortFullName(product);
  const subject = { name, brandName: product.brandName };
  const profile = buildLaunchMonitorSpaceProfile(product);
  const matrix = buildLaunchMonitorRoomFitMatrix(product);
  const answer = buildSpaceAnswer(profile, matrix, subject);
  const faq = buildSpaceFaq(profile, matrix, subject);
  const summaryFact = resolveProductSummaryFact(product, category, compatibilityRules);
  const setupFacts = buildLaunchMonitorSetupFacts(product, compatibilityRules, softwareProducts);

  const blueprintRoom = getReferenceRoom(matrix.smallestFittingRoomId ?? FALLBACK_BLUEPRINT_ROOM_ID);
  const evaluation = evaluateRoom(blueprintRoom.room, { launchMonitor: product });
  const calculatorHref = buildCalculatorHrefForProduct(product, blueprintRoom.room);
  const productHref = getProductHref(product, categories);

  const relatedLinks: LinkChip[] = [
    { href: productHref, label: `${name} specs and 3-year cost` },
    ...findPairsForProduct(pairs, product.slug).map((pair) => ({ href: `/vs/${pair.slug}/`, label: pair.headline })),
    ...hubs
      .filter((hub) => RELATED_HUB_TOPICS.has(hub.topic))
      .map((hub) => ({ href: getHubHref(hub), label: hub.title })),
  ];

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: category.pluralName, path: getCategoryHref(category) },
      { name, path: productHref },
      { name: "Space Requirements", path: canonicalPath },
    ]),
    buildFaqJsonLd(faq),
  ];

  return (
    <main
      data-page-template="space-requirements"
      className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-5 py-6 sm:px-6 sm:py-8"
    >
      <JsonLd data={structuredData} />
      <div className="flex flex-col gap-4">
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <Link href={getCategoryHref(category)} className="hover:text-foreground">
            {category.pluralName}
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <Link href={productHref} className="hover:text-foreground">
            {name}
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium text-foreground">Space Requirements</span>
        </nav>

        <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold break-words text-foreground sm:text-[28px] sm:leading-[34px]">
            {name} Space Requirements
          </h1>
          <Button asChild variant="brand" size="pill" className="shrink-0">
            <Link href={calculatorHref}>Check your room</Link>
          </Button>
        </header>

        <AnswerBox>{answer}</AnswerBox>
      </div>

      <ContentSection id="requirements" heading="Room requirements">
        <SpaceRequirementsTable profile={profile} caption={`${name} room requirements`} />
      </ContentSection>

      {profile.manufacturerNotes.length > 0 && (
        <ContentSection id="manufacturer" heading={`What ${product.brandName} publishes`}>
          <ManufacturerNotes notes={profile.manufacturerNotes} />
        </ContentSection>
      )}

      <ContentSection id="setup" heading={`About the ${name}`}>
        <p className="max-w-3xl text-[15px] leading-[26px] text-foreground">{summaryFact}</p>
        <FactList items={setupFacts} />
      </ContentSection>

      <ContentSection id="rooms" heading={`Will the ${name} fit? ${String(REFERENCE_ROOMS.length)} common rooms`}>
        <RoomFitMatrixTable matrix={matrix} caption={`${name} fit in common rooms`} />
        <p className="text-xs leading-5 text-muted-foreground">
          Checked for a 5&apos;11&quot; right-handed golfer on a 1.5 in mat, with the same rules as the space
          calculator.
        </p>
      </ContentSection>

      <ContentSection id="layout" heading={`Layout in ${withIndefiniteArticle(blueprintRoom.label.toLowerCase())}`}>
        <p className="text-sm text-muted-foreground">
          {formatDualRoomSize(blueprintRoom.room.widthMm, blueprintRoom.room.depthMm, blueprintRoom.room.ceilingMm)}
        </p>
        <div className="rounded-xl border border-border bg-card p-4">
          <ReferenceBlueprint evaluation={evaluation} />
        </div>
        <div>
          <Button asChild variant="outline" size="pill">
            <Link href={calculatorHref}>Open this room in the calculator</Link>
          </Button>
        </div>
      </ContentSection>

      <FaqList faqs={faq} />

      {relatedLinks.length > 0 && (
        <ContentSection id="related" heading="Related">
          <LinkChips links={relatedLinks} />
        </ContentSection>
      )}
    </main>
  );
}
