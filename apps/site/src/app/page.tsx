import Link from "next/link";
import { ArrowRight, BookOpen, Crosshair, Frame, Layers, MonitorPlay, Projector, Scale, Wrench } from "lucide-react";
import { formatUsd, type CategoryId } from "@golfsim/catalog";
import { calculateThreeYearTco, formatProductDisplayName } from "@golfsim/sim-core";
import {
  getAllCategories,
  getCatalogBundle,
  getCuratedVsPairs,
  getGuides,
  getProductBySlug,
  getProductsByCategory,
} from "@/lib/catalog-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { HomeQuickChecker } from "@/features/calculator/home-quick-checker";
import { HomeModelsDirectory, type DirectoryCategoryGroup } from "@/features/calculator/home-models-directory";
import { JsonLd } from "@/components/seo/json-ld";
import { buildOrganizationJsonLd, buildPageMetadata, buildWebSiteJsonLd } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "GolfSimWiki — Golf Simulator Specs, Room Calculator & 3-Yr Cost",
  absoluteTitle: true,
  description:
    "Neutral, citation-backed indoor golf simulator specs across 6 categories, millimeter-accurate 2D garage swing & projector throw planner, and 3-year Total Cost of Ownership builder.",
  canonicalPath: "/",
});

function CategoryIcon({ categoryId }: { readonly categoryId: CategoryId }) {
  switch (categoryId) {
    case "launch-monitor":
      return <Crosshair className="size-5 text-brand" aria-hidden="true" />;
    case "projector":
      return <Projector className="size-5 text-brand" aria-hidden="true" />;
    case "enclosure":
      return <Frame className="size-5 text-brand" aria-hidden="true" />;
    case "mat":
      return <Layers className="size-5 text-brand" aria-hidden="true" />;
    case "software":
      return <MonitorPlay className="size-5 text-brand" aria-hidden="true" />;
    case "accessory":
      return <Wrench className="size-5 text-brand" aria-hidden="true" />;
  }
}

export default function HomePage() {
  const bundle = getCatalogBundle();
  const categories = getAllCategories();
  const curatedPairs = getCuratedVsPairs();
  const guides = getGuides();

  const gsproSoftware = bundle.products.find((item) => item.category === "software" && item.slug === "gspro") ?? null;

  const directoryGroups: readonly DirectoryCategoryGroup[] = categories.map((category) => ({
    category,
    products: [...getProductsByCategory(category.id)].sort((a, b) =>
      formatProductDisplayName(a).localeCompare(formatProductDisplayName(b)),
    ),
  }));

  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col gap-10 px-5 py-6 sm:px-6 lg:py-8">
      <JsonLd data={[buildWebSiteJsonLd(), buildOrganizationJsonLd()]} />
      {/* 1. Above-the-Fold Interactive Garage Fit & Offset Quick Checker */}
      <HomeQuickChecker bundle={bundle} />

      {/* 2. Six Hardware & Software Categories Grid */}
      <section aria-labelledby="categories-heading" className="flex flex-col gap-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="categories-heading" className="text-xl leading-7 font-semibold text-foreground">
            Hardware &amp; Software Categories
          </h2>
          <Link
            href="/data/"
            className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
          >
            Open Specs Dataset →
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => {
            const categoryProducts = getProductsByCategory(category.id);
            const activeCount = categoryProducts.filter((item) => item.availability !== "discontinued").length;

            return (
              <Link
                key={category.id}
                href={`/${category.routeSlug}/`}
                className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-5 transition-colors duration-150 hover:border-foreground"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex size-10 items-center justify-center rounded-xl border border-border bg-background">
                      <CategoryIcon categoryId={category.id} />
                    </span>
                    <Badge variant="secondary" className="tabular-nums">
                      {activeCount} {activeCount === 1 ? "model" : "models"}
                    </Badge>
                  </div>

                  <h3 className="text-base leading-6 font-semibold text-foreground group-hover:underline">
                    {category.name}
                  </h3>
                  <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">{category.description}</p>
                </div>

                <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                  Filter {category.pluralName}
                  <ArrowRight
                    className="size-3.5 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      {/* 3. Curated Head-to-Head Matchups (A vs B with 3-Year True Cost Delta Preview) */}
      <section aria-labelledby="matchups-heading" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="matchups-heading" className="text-xl leading-7 font-semibold text-foreground">
            Head-to-Head Hardware Matchups
          </h2>
          <div className="flex flex-wrap items-center gap-3">
            {curatedPairs.length > 0 && (
              <Link
                href="/vs/"
                className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
              >
                All {curatedPairs.length} Matchups →
              </Link>
            )}
            <Button variant="outline" size="xs" asChild>
              <Link href="/compare/">
                <Scale className="size-3.5" aria-hidden="true" />
                Custom Side-by-Side Compare
              </Link>
            </Button>
          </div>
        </div>

        {curatedPairs.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {curatedPairs.slice(0, 6).map((pair) => {
              const productA = getProductBySlug(pair.productASlug);
              const productB = getProductBySlug(pair.productBSlug);
              if (!productA || !productB) {
                return null;
              }

              const tcoA = calculateThreeYearTco(
                pair.category === "software"
                  ? { hardwareProducts: [], softwareProduct: productA }
                  : {
                      hardwareProducts: [productA],
                      softwareProduct: pair.category === "launch-monitor" ? gsproSoftware : null,
                      softwareCompatibility: bundle.softwareCompatibility,
                    },
              );
              const tcoB = calculateThreeYearTco(
                pair.category === "software"
                  ? { hardwareProducts: [], softwareProduct: productB }
                  : {
                      hardwareProducts: [productB],
                      softwareProduct: pair.category === "launch-monitor" ? gsproSoftware : null,
                      softwareCompatibility: bundle.softwareCompatibility,
                    },
              );

              const deltaUsd = Math.abs(tcoA.threeYearTotalUsd - tcoB.threeYearTotalUsd);
              const lowerModelName =
                tcoA.threeYearTotalUsd < tcoB.threeYearTotalUsd
                  ? productA.modelName
                  : tcoB.threeYearTotalUsd < tcoA.threeYearTotalUsd
                    ? productB.modelName
                    : null;

              return (
                <Link
                  key={pair.slug}
                  href={`/vs/${pair.slug}/`}
                  className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-5 transition-colors duration-150 hover:border-foreground"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        {formatProductDisplayName(productA)} vs. {formatProductDisplayName(productB)}
                      </span>
                      <Badge variant="safe" className="tabular-nums">
                        {lowerModelName !== null && deltaUsd > 0
                          ? `${formatUsd(deltaUsd)} 3-Yr TCO Δ`
                          : "Equal 3-Yr TCO"}
                      </Badge>
                    </div>

                    <h3 className="line-clamp-2 text-[15px] leading-[22px] font-semibold text-foreground group-hover:underline">
                      {pair.headline}
                    </h3>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground tabular-nums">
                    <span>
                      3-Yr: {formatUsd(tcoA.threeYearTotalUsd)} vs. {formatUsd(tcoB.threeYearTotalUsd)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                      Compare Specs
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-border bg-card p-5 sm:flex-row sm:items-center">
            <div className="flex flex-col gap-1">
              <span className="text-sm font-semibold text-foreground">
                Side-by-Side Spec &amp; 3-Year Subscription Comparison
              </span>
              <span className="text-xs text-muted-foreground">
                Compare minimum ceiling height, room depth, measured vs. calculated spin, and 3-year GSPro costs across
                up to 4 models.
              </span>
            </div>
            <Button variant="brand" size="sm" asChild>
              <Link href="/compare/">
                Open Comparison Table
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        )}
      </section>

      {/* 4. Garage Planning & Problem-Solving Guides */}
      {guides.length > 0 && (
        <section aria-labelledby="guides-heading" className="flex flex-col gap-4">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="guides-heading" className="text-xl leading-7 font-semibold text-foreground">
              Garage Clearance &amp; Buying Guides
            </h2>
            <Link
              href="/guides/"
              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              All Guides →
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {guides.map((guide) => {
              const guideCat = categories.find((cat) => cat.id === guide.category);
              return (
                <Link
                  key={guide.slug}
                  href={`/guides/${guide.slug}/`}
                  className="group flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 transition-colors duration-150 hover:border-foreground"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <BookOpen className="size-3.5 text-brand" aria-hidden="true" />
                      <span>{guideCat?.singularName ?? "Guide"}</span>
                    </div>
                    <h3 className="line-clamp-2 text-[15px] leading-[22px] font-semibold text-foreground group-hover:underline">
                      {guide.title}
                    </h3>
                    <p className="line-clamp-2 text-xs leading-5 text-muted-foreground">{guide.description}</p>
                  </div>

                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-foreground">
                    View Verified Picks
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. All Models Directory (Full Static DOM Index Across All 6 Categories) */}
      <HomeModelsDirectory groups={directoryGroups} />
    </main>
  );
}
