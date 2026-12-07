import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon, ScaleIcon } from "lucide-react";
import { getAllCategories, getCuratedVsPairs } from "@/lib/catalog-data";
import { Button } from "@/components/ui/button";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata } from "@/lib/seo";

const VS_INDEX_DESCRIPTION =
  "Side-by-side golf launch monitor, short-throw projector, hitting mat, enclosure, and simulator software matchups with room clearances and 3-year costs.";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Head-to-Head Comparisons",
  description: VS_INDEX_DESCRIPTION,
  canonicalPath: "/vs/",
});

export default function CuratedVsIndexPage() {
  const pairs = getCuratedVsPairs();
  const categories = getAllCategories();
  const catMap = new Map(categories.map((c) => [c.id, c]));

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Head-to-Head Matchups", path: "/vs/" },
    ]),
    buildItemListJsonLd({
      name: "Golf Simulator Head-to-Head Comparisons",
      description: VS_INDEX_DESCRIPTION,
      items: pairs.map((pair) => ({
        name: pair.headline,
        path: `/vs/${pair.slug}/`,
      })),
    }),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Head-to-Head Matchups</span>
      </nav>

      <div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
            Head-to-Head Hardware Matchups
          </h1>
          <p className="text-sm text-muted-foreground">
            Verified spec comparisons covering room depth limits, measured vs. calculated metrics, and 3-year GSPro
            ownership cost.
          </p>
        </div>

        <Button asChild variant="brand" size="pill">
          <Link href="/compare/">
            <ScaleIcon className="size-4" />
            <span>Custom 2–4 Model Compare</span>
          </Link>
        </Button>
      </div>

      {pairs.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {pairs.map((pair) => {
            const cat = catMap.get(pair.category);
            return (
              <Link
                key={pair.slug}
                href={`/vs/${pair.slug}/`}
                className="group flex flex-col justify-between gap-2 rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/40"
              >
                <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  {cat?.pluralName ?? pair.category}
                </span>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] leading-[22px] font-semibold text-foreground group-hover:underline">
                    {pair.headline}
                  </span>
                  <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-border bg-card px-6 py-12 text-center">
          <ScaleIcon className="size-8 text-brand" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <h2 className="font-heading text-lg font-semibold text-foreground">Select models to compare</h2>
            <p className="max-w-md text-sm text-muted-foreground">
              Open the interactive comparison matrix to pick any 2 to 4 models across our hardware catalog.
            </p>
          </div>
          <Button asChild variant="brand" size="pill">
            <Link href="/compare/">Open Interactive Compare</Link>
          </Button>
        </div>
      )}
    </main>
  );
}
