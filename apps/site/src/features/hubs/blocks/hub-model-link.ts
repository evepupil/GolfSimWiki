import type { CatalogProduct } from "@golfsim/catalog";

/** A model as hub tables show it: display name plus the best page to link (space page when one exists). */
export interface HubModelLink {
  readonly product: CatalogProduct;
  readonly name: string;
  readonly href: string;
}
