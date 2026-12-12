import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { buildLaunchMonitorRoomFitMatrix, buildLaunchMonitorSpaceProfile, buildSpaceAnswer } from "@golfsim/sim-core";
import { SpaceRequirementsView } from "@/features/space-requirements/space-requirements-view";
import {
  getAllCategories,
  getCuratedVsPairs,
  getHubs,
  getProductInCategory,
  getProductsByCategory,
  getSoftwareCompatibility,
  getSpaceRequirementProducts,
  hasSpaceRequirementPage,
} from "@/lib/catalog-data";
import { formatShortFullName, getSpaceRequirementsHref } from "@/lib/content-links";
import { buildPageMetadata } from "@/lib/seo";

export const dynamicParams = false;

export function generateStaticParams(): { category: string; slug: string }[] {
  const categories = getAllCategories();
  const routeByCategory = new Map(categories.map((category) => [category.id, category.routeSlug]));
  return getSpaceRequirementProducts().map((product) => ({
    category: routeByCategory.get(product.category) ?? product.category,
    slug: product.slug,
  }));
}

function resolve(routeSlug: string, slug: string) {
  const resolved = getProductInCategory(routeSlug, slug);
  if (resolved === undefined || !hasSpaceRequirementPage(slug)) {
    return undefined;
  }
  return resolved;
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<{ category: string; slug: string }>;
}): Promise<Metadata> {
  const { category: routeSlug, slug } = await params;
  const resolved = resolve(routeSlug, slug);
  if (resolved === undefined) {
    return { title: "Space Requirements", robots: { index: false, follow: false } };
  }
  const { product } = resolved;
  const name = formatShortFullName(product);
  const profile = buildLaunchMonitorSpaceProfile(product);
  const answer = buildSpaceAnswer(profile, buildLaunchMonitorRoomFitMatrix(product), {
    name,
    brandName: product.brandName,
  });
  const lead = answer.split(". ")[0] ?? answer;
  return buildPageMetadata({
    title: `${name} Space Requirements & Room Size`,
    description: `${lead}. Official and estimated figures, plus seven common rooms checked.`,
    canonicalPath: getSpaceRequirementsHref(product, getAllCategories()),
  });
}

export default async function SpaceRequirementsPage({
  params,
}: {
  readonly params: Promise<{ category: string; slug: string }>;
}) {
  const { category: routeSlug, slug } = await params;
  const resolved = resolve(routeSlug, slug);
  if (resolved === undefined) {
    notFound();
  }
  const categories = getAllCategories();
  return (
    <SpaceRequirementsView
      product={resolved.product}
      category={resolved.category}
      categories={categories}
      pairs={getCuratedVsPairs()}
      hubs={getHubs()}
      compatibilityRules={getSoftwareCompatibility()}
      softwareProducts={getProductsByCategory("software")}
      canonicalPath={getSpaceRequirementsHref(resolved.product, categories)}
    />
  );
}
