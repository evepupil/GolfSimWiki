import type { CatalogProduct, CategoryDefinition } from "@golfsim/catalog";
import { JsonLd } from "@/components/seo/json-ld";
import { buildProductPageJsonLd } from "@/components/catalog/product-structured-data";

export interface ProductJsonLdProps {
  readonly product: CatalogProduct;
  readonly category: CategoryDefinition;
  readonly summaryFact: string;
}

export function ProductJsonLd({ product, category, summaryFact }: ProductJsonLdProps) {
  return <JsonLd data={buildProductPageJsonLd(product, category, summaryFact)} />;
}
