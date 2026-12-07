import { Suspense } from "react";
import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import { getCuratedVsPairs } from "@/lib/catalog-data";
import { DynamicCompareView } from "@/features/compare/dynamic-compare-view";
import { JsonLd } from "@/components/seo/json-ld";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildPageMetadata,
  buildWebApplicationJsonLd,
  type FaqEntry,
} from "@/lib/seo";

const COMPARE_DESCRIPTION =
  "Compare 2 to 4 golf launch monitors, short-throw projectors, enclosures, hitting mats, or simulator software packages side-by-side with room thresholds and 3-year GSPro true cost.";

export const metadata = buildPageMetadata({
  title: "Compare Golf Simulator Hardware & 3-Year Costs",
  description: COMPARE_DESCRIPTION,
  canonicalPath: "/compare/",
});

const COMPARE_FAQS: readonly FaqEntry[] = [
  {
    question: "How many golf simulator models can I compare at once?",
    answer:
      "You can compare between 2 and 4 models within the same hardware or software category side-by-side, with a differences-only toggle and live ft/in to m/cm unit conversion.",
  },
  {
    question: "How does GolfSimWiki handle measured vs. calculated launch monitor metrics?",
    answer:
      "Every ball and club metric explicitly distinguishes whether a sensor directly measures the value via cameras/radar or estimates it algorithmically, backed by official specification links.",
  },
  {
    question: "Can I share my custom side-by-side comparison link?",
    answer:
      "Yes. Selected model slugs are stored directly in the page URL so copying the address bar reproduces the exact comparison table without an account.",
  },
];

export default function ComparePage() {
  const curatedPairs = getCuratedVsPairs();
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Compare", path: "/compare/" },
    ]),
    buildWebApplicationJsonLd({
      name: "GolfSimWiki Side-by-Side Hardware Comparison Matrix",
      description: COMPARE_DESCRIPTION,
      path: "/compare/",
      featureList: [
        "Compare 2 to 4 models within the same category side-by-side",
        "Differences-only filter and sticky column headers",
        "Measured vs. calculated sensor metric labeling with official citations",
        "Side-by-side Year-1 and 3-Year GSPro ownership cost comparison",
      ],
    }),
    buildFaqJsonLd(COMPARE_FAQS),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />

      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Compare</span>
      </nav>

      <header className="mb-6 flex flex-col gap-1">
        <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
          Side-by-Side Hardware Comparison
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Compare 2 to 4 models within the same category across room clearance thresholds, verified specs, and 3-year
          ownership cost.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading comparison matrix...
          </div>
        }
      >
        <DynamicCompareView />
      </Suspense>

      {/* Server-rendered curated matchups & FAQ index for instant crawlability */}
      {curatedPairs.length > 0 && (
        <section aria-labelledby="popular-vs-heading" className="mt-10 flex flex-col gap-4 border-t border-border pt-8">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="popular-vs-heading" className="font-heading text-lg font-semibold text-foreground">
              Curated Head-to-Head Matchups
            </h2>
            <Link
              href="/vs/"
              className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
            >
              View all matchups →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {curatedPairs.map((pair) => (
              <Link
                key={pair.slug}
                href={`/vs/${pair.slug}/`}
                className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-xs font-medium text-foreground transition-colors hover:border-foreground/40"
              >
                <span className="line-clamp-2">{pair.headline}</span>
                <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="compare-faq-heading" className="mt-8 flex flex-col gap-3 border-t border-border pt-6">
        <h2 id="compare-faq-heading" className="font-heading text-base font-semibold text-foreground">
          Comparison Methodology FAQ
        </h2>
        <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {COMPARE_FAQS.map((faq) => (
            <div key={faq.question} className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
              <dt className="text-sm font-semibold text-foreground">{faq.question}</dt>
              <dd className="text-xs leading-5 text-muted-foreground">{faq.answer}</dd>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
