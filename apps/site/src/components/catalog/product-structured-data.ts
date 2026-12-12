import {
  formatFullProductName,
  formatParameterValue,
  type CatalogProduct,
  type CategoryDefinition,
} from "@golfsim/catalog";

const SITE_ORIGIN = "https://golfsimwiki.com";

type JsonLdObject = Record<string, unknown>;

function mapSchemaAvailability(status: CatalogProduct["availability"]): string {
  switch (status) {
    case "current":
      return "https://schema.org/InStock";
    case "upcoming":
      return "https://schema.org/PreOrder";
    case "discontinued":
      return "https://schema.org/Discontinued";
  }
}

function isPositivePrice(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Google 产品摘要只认大于 0 的报价：目录缺价（null）或免费（0）都拿不到合法 offers。
 * 先取美元标价，软件再退到年费；都没有正数价格时返回 null，调用方据此整块不输出 Product。
 */
export function resolveOfferPriceUsd(product: Pick<CatalogProduct, "msrpUsd" | "softwareAnnualUsd">): number | null {
  if (isPositivePrice(product.msrpUsd)) {
    return product.msrpUsd;
  }
  if (isPositivePrice(product.softwareAnnualUsd)) {
    return product.softwareAnnualUsd;
  }
  return null;
}

/**
 * 型号详情页的 JSON-LD：面包屑始终输出；Product 只在有合法报价时输出，
 * 宁可没有富摘要，也不给 Search Console 交一个缺 offers 或 0 元报价的无效产品块。
 */
export function buildProductPageJsonLd(
  product: CatalogProduct,
  category: CategoryDefinition,
  summaryFact: string,
): JsonLdObject[] {
  const fullName = formatFullProductName(product.brandName, product.modelName);
  const categoryUrl = `${SITE_ORIGIN}/${category.routeSlug}/`;
  const productUrl = `${categoryUrl}${product.slug}/`;

  const breadcrumbSchema: JsonLdObject = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_ORIGIN}/` },
      { "@type": "ListItem", position: 2, name: category.pluralName, item: categoryUrl },
      { "@type": "ListItem", position: 3, name: fullName, item: productUrl },
    ],
  };

  const price = resolveOfferPriceUsd(product);
  if (price === null) {
    return [breadcrumbSchema];
  }

  const additionalProperty = category.parameters.flatMap((paramDef) => {
    const rec = product.parameters[paramDef.key];
    if (rec?.status !== "present") {
      return [];
    }
    return [
      {
        "@type": "PropertyValue",
        name: paramDef.label,
        value: formatParameterValue(paramDef, rec, "imperial"),
      },
    ];
  });

  const productSchema: JsonLdObject = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: fullName,
    sku: product.slug,
    category: category.singularName,
    description: summaryFact,
    url: productUrl,
    brand: { "@type": "Brand", name: product.brandName },
  };
  if (product.images.length > 0) {
    productSchema.image = product.images.map((img) => `${SITE_ORIGIN}${img.publicPath}`);
  }
  if (additionalProperty.length > 0) {
    productSchema.additionalProperty = additionalProperty;
  }
  productSchema.offers = {
    "@type": "Offer",
    url: productUrl,
    priceCurrency: "USD",
    price,
    availability: mapSchemaAvailability(product.availability),
  };

  return [breadcrumbSchema, productSchema];
}
