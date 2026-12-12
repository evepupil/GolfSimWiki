import {
  computeParameterPercentile,
  type CatalogProduct,
  type CategoryDefinition,
  type ParameterPercentileResult,
} from "@golfsim/catalog";

/** Percentile rank of each numeric spec within the category, keyed by parameter key (missing when not ranked). */
export type SpecPercentileMap = Readonly<Record<string, ParameterPercentileResult>>;

/**
 * Computes every numeric spec's category percentile on the server, so the spec table ships a few numbers
 * instead of the whole category's product data.
 */
export function buildSpecPercentileMap(
  product: CatalogProduct,
  category: CategoryDefinition,
  categoryProducts: readonly CatalogProduct[],
): SpecPercentileMap {
  const map: Record<string, ParameterPercentileResult> = {};
  for (const param of category.parameters) {
    if (param.type !== "number") {
      continue;
    }
    const result = computeParameterPercentile(
      categoryProducts,
      product.slug,
      param.key,
      param.preferredDirection ?? "higher",
    );
    if (result !== null) {
      map[param.key] = result;
    }
  }
  return map;
}
