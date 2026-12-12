import type { CatalogProduct, CategoryDefinition, CuratedVsPair, TopicHub } from "@golfsim/catalog";
import { formatShortModelName } from "@golfsim/sim-core";
import { formatFullModelName, getProductHref } from "@/components/catalog/catalog-links";

/** URL of a model's space requirements page (launch monitors on the whitelist only). */
export function getSpaceRequirementsHref(
  product: Pick<CatalogProduct, "category" | "slug">,
  categories: readonly CategoryDefinition[],
): string {
  return `${getProductHref(product, categories)}space-requirements/`;
}

export function getHubHref(hub: Pick<TopicHub, "slug">): string {
  return `/guides/${hub.slug}/`;
}

/** Curated comparisons that include the given model, for cross-linking from model-level pages. */
export function findPairsForProduct(pairs: readonly CuratedVsPair[], productSlug: string): readonly CuratedVsPair[] {
  return pairs.filter((pair) => pair.productASlug === productSlug || pair.productBSlug === productSlug);
}

/** "Brand Model" without edition notes or marketing suffixes, for titles and running text. */
export function formatShortFullName(product: Pick<CatalogProduct, "brandName" | "modelName" | "category">): string {
  return formatFullModelName({ brandName: product.brandName, modelName: formatShortModelName(product) });
}
