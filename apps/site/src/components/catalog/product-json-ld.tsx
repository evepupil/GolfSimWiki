import { formatParameterValue, type CatalogProduct, type CategoryDefinition } from "@golfsim/catalog";
import { formatFullModelName } from "@/components/catalog/catalog-links";

const SITE_ORIGIN = "https://golfsimwiki.com";

export interface ProductJsonLdProps {
  readonly product: CatalogProduct;
  readonly category: CategoryDefinition;
  readonly summaryFact: string;
}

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

export function ProductJsonLd({ product, category, summaryFact }: ProductJsonLdProps) {
  const fullName = formatFullModelName(product);
  const categoryUrl = `${SITE_ORIGIN}/${category.routeSlug}/`;
  const productUrl = `${categoryUrl}${product.slug}/`;

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: `${SITE_ORIGIN}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: category.pluralName,
        item: categoryUrl,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: fullName,
        item: productUrl,
      },
    ],
  };

  const additionalProperty = category.parameters
    .map((paramDef) => {
      const rec = product.parameters[paramDef.key];
      if (rec?.status !== "present") {
        return null;
      }
      return {
        "@type": "PropertyValue",
        name: paramDef.label,
        value: formatParameterValue(paramDef, rec, "imperial"),
      };
    })
    .filter(
      (item): item is { readonly "@type": string; readonly name: string; readonly value: string } => item !== null,
    );

  const effectivePrice =
    product.msrpUsd ??
    (product.softwareAnnualUsd !== undefined && product.softwareAnnualUsd > 0 ? product.softwareAnnualUsd : null);

  const productSchema: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: fullName,
    sku: product.slug,
    category: category.singularName,
    description: summaryFact,
    url: productUrl,
    brand: {
      "@type": "Brand",
      name: product.brandName,
    },
  };

  if (product.images.length > 0) {
    productSchema.image = product.images.map((img) => `${SITE_ORIGIN}${img.publicPath}`);
  }
  if (additionalProperty.length > 0) {
    productSchema.additionalProperty = additionalProperty;
  }
  if (effectivePrice !== null) {
    productSchema.offers = {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "USD",
      price: effectivePrice,
      availability: mapSchemaAvailability(product.availability),
    };
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(productSchema) }} />
    </>
  );
}
