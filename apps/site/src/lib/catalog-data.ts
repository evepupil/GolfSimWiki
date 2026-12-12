import type {
  BrandRecord,
  CatalogBundle,
  CatalogProduct,
  CategoryDefinition,
  CategoryId,
  CuratedVsPair,
  GuideTopic,
  RetailerConfig,
  SoftwareCompatibilityRule,
  TopicHub,
} from "@golfsim/catalog";
import rawCatalogJson from "@/data/catalog.json";

const catalogBundle = rawCatalogJson as unknown as CatalogBundle;

export function getCatalogBundle(): CatalogBundle {
  return catalogBundle;
}

export function getAllCategories(): readonly CategoryDefinition[] {
  return catalogBundle.categories;
}

export function getCategoryById(id: CategoryId): CategoryDefinition | undefined {
  return catalogBundle.categories.find((cat) => cat.id === id);
}

export function getCategoryByRouteSlug(routeSlug: string): CategoryDefinition | undefined {
  return catalogBundle.categories.find((cat) => cat.routeSlug === routeSlug);
}

export function getAllProducts(): readonly CatalogProduct[] {
  return catalogBundle.products;
}

export function getProductsByCategory(categoryId: CategoryId): readonly CatalogProduct[] {
  return catalogBundle.products.filter((product) => product.category === categoryId);
}

export function getProductBySlug(slug: string): CatalogProduct | undefined {
  return catalogBundle.products.find((product) => product.slug === slug);
}

export function getProductInCategory(
  routeSlug: string,
  productSlug: string,
):
  | {
      readonly category: CategoryDefinition;
      readonly product: CatalogProduct;
    }
  | undefined {
  const category = getCategoryByRouteSlug(routeSlug);
  if (!category) {
    return undefined;
  }
  const product = catalogBundle.products.find((item) => item.category === category.id && item.slug === productSlug);
  if (!product) {
    return undefined;
  }
  return { category, product };
}

export function getAllBrands(): readonly BrandRecord[] {
  return catalogBundle.brands;
}

export function getBrandBySlug(brandSlug: string): BrandRecord | undefined {
  return catalogBundle.brands.find((brand) => brand.slug === brandSlug);
}

export function getProductsByBrand(brandSlug: string): readonly CatalogProduct[] {
  return catalogBundle.products.filter((product) => product.brandSlug === brandSlug);
}

export function getRetailers(): readonly RetailerConfig[] {
  return catalogBundle.retailers;
}

export function getSoftwareCompatibility(): readonly SoftwareCompatibilityRule[] {
  return catalogBundle.softwareCompatibility;
}

export function getCuratedVsPairs(): readonly CuratedVsPair[] {
  return catalogBundle.curatedVsPairs.filter((pair) => {
    const a = getProductBySlug(pair.productASlug);
    const b = getProductBySlug(pair.productBSlug);
    return a !== undefined && b !== undefined;
  });
}

export function getGuides(): readonly GuideTopic[] {
  return catalogBundle.guides;
}

export function getGuideBySlug(slug: string): GuideTopic | undefined {
  return catalogBundle.guides.find((guide) => guide.slug === slug);
}

export function getHubs(): readonly TopicHub[] {
  return catalogBundle.hubs;
}

export function getHubBySlug(slug: string): TopicHub | undefined {
  return catalogBundle.hubs.find((hub) => hub.slug === slug);
}

/** Launch monitors that have a dedicated space requirements page, in whitelist order. */
export function getSpaceRequirementProducts(): readonly CatalogProduct[] {
  return catalogBundle.spaceRequirementPages
    .map((page) => getProductBySlug(page.productSlug))
    .filter((product): product is CatalogProduct => product?.category === "launch-monitor");
}

export function hasSpaceRequirementPage(productSlug: string): boolean {
  return catalogBundle.spaceRequirementPages.some((page) => page.productSlug === productSlug);
}
