import Link from "next/link";
import type { CatalogProduct, CategoryId } from "@golfsim/catalog";
import { ContentTable, ContentTd, ContentTh } from "@/components/insights/content-table";
import { getGuideColumns } from "./guide-columns";

export interface GuideTableEntry {
  readonly product: CatalogProduct;
  readonly name: string;
  readonly href: string;
}

/** Side-by-side table of the models a guide matches, columns chosen per category. */
export function GuideComparisonTable({
  category,
  entries,
  caption,
}: {
  readonly category: CategoryId;
  readonly entries: readonly GuideTableEntry[];
  readonly caption: string;
}) {
  if (entries.length === 0) {
    return null;
  }
  const columns = getGuideColumns(category);
  return (
    <ContentTable caption={caption} className={columns.length > 4 ? "[&_table]:min-w-[820px]" : undefined}>
      <thead>
        <tr>
          <ContentTh>Model</ContentTh>
          {columns.map((column) => (
            <ContentTh key={column.header}>{column.header}</ContentTh>
          ))}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.product.slug}>
            <ContentTh scope="row" className="min-w-[160px]">
              <Link href={entry.href} className="hover:underline">
                {entry.name}
              </Link>
            </ContentTh>
            {columns.map((column) => (
              <ContentTd key={column.header} className="whitespace-nowrap">
                {column.value(entry.product)}
              </ContentTd>
            ))}
          </tr>
        ))}
      </tbody>
    </ContentTable>
  );
}
