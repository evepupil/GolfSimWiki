import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideView } from "@/features/guides/guide-view";
import { findHubsForGuide, pickRelatedGuides } from "@/features/guides/guide-related";
import { HubView } from "@/features/hubs/hub-view";
import {
  getAllCategories,
  getAllProducts,
  getCategoryById,
  getGuideBySlug,
  getGuides,
  getHubBySlug,
  getHubs,
  getProductsByCategory,
  getSoftwareCompatibility,
  getSpaceRequirementProducts,
} from "@/lib/catalog-data";
import { getHubHref } from "@/lib/content-links";
import { matchesGuidePreset } from "@/lib/guide-matching";
import { buildPageMetadata } from "@/lib/seo";

export const dynamicParams = false;

/** Topic hubs and scenario guides share /guides/<slug>/; the schema rejects slug collisions. */
export function generateStaticParams(): { slug: string }[] {
  return [...getHubs().map((hub) => ({ slug: hub.slug })), ...getGuides().map((guide) => ({ slug: guide.slug }))];
}

export async function generateMetadata({ params }: { readonly params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const hub = getHubBySlug(slug);
  if (hub !== undefined) {
    return buildPageMetadata({ title: hub.title, description: hub.description, canonicalPath: getHubHref(hub) });
  }
  const guide = getGuideBySlug(slug);
  if (guide === undefined) {
    return { title: "Guides", robots: { index: false, follow: false } };
  }
  return buildPageMetadata({
    title: guide.title,
    description: guide.description,
    canonicalPath: `/guides/${guide.slug}/`,
  });
}

function spacePageSlugSet(): ReadonlySet<string> {
  return new Set(getSpaceRequirementProducts().map((product) => product.slug));
}

export default async function GuideOrHubPage({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const categories = getAllCategories();
  const hubs = getHubs();

  const hub = getHubBySlug(slug);
  if (hub !== undefined) {
    return (
      <HubView
        hub={hub}
        hubs={hubs}
        guides={getGuides()}
        products={getAllProducts()}
        spacePageSlugs={spacePageSlugSet()}
        categories={categories}
      />
    );
  }

  const guide = getGuideBySlug(slug);
  const category = guide !== undefined ? getCategoryById(guide.category) : undefined;
  if (guide === undefined || category === undefined) {
    notFound();
  }
  const allProducts = getAllProducts();
  const compatibilityRules = getSoftwareCompatibility();
  const matchedProducts = getProductsByCategory(guide.category).filter((product) =>
    matchesGuidePreset(product, category, guide, compatibilityRules, allProducts),
  );

  return (
    <GuideView
      guide={guide}
      category={category}
      categories={categories}
      matchedProducts={matchedProducts}
      relatedGuides={pickRelatedGuides(guide, getGuides())}
      relatedHubs={findHubsForGuide(guide, hubs)}
      spacePageSlugs={spacePageSlugSet()}
    />
  );
}
