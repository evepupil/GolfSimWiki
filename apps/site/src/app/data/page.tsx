import Link from "next/link";
import { ChevronRightIcon, DatabaseIcon, DownloadIcon, FileSpreadsheetIcon, FileTextIcon } from "lucide-react";
import { getCatalogBundle } from "@/lib/catalog-data";
import { JsonLd } from "@/components/seo/json-ld";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { buildBreadcrumbJsonLd, buildDatasetJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Open Golf Simulator Specs Dataset (CSV & JSON)",
  description:
    "Download GolfSimWiki's normalized hardware specifications, per-claim official citations CSV, JSON catalog bundle, and LLM-ready plain-text datasets.",
  canonicalPath: "/data/",
});

const DATASET_CARDS = [
  {
    href: "/data/products.csv",
    title: "Products & Thresholds CSV",
    pathLabel: "/data/products.csv",
    format: "CSV (RFC 4180)",
    icon: "csv" as const,
    description:
      "Flat table of every indexed product with canonical MSRP, base annual subscription fee, 3-year standalone cost, and JSON-serialized verified parameters.",
  },
  {
    href: "/data/sources.csv",
    title: "Per-Claim Official Citations CSV",
    pathLabel: "/data/sources.csv",
    format: "CSV (RFC 4180)",
    icon: "csv" as const,
    description:
      "Every MSRP, parameter claim, conflicting figure note, retailer listing, and cross-category software compatibility rule with source authority level and check date.",
  },
  {
    href: "/data/catalog.json",
    title: "Normalized Catalog Bundle JSON",
    pathLabel: "/data/catalog.json",
    format: "JSON (UTF-8)",
    icon: "json" as const,
    description:
      "Complete structured snapshot powering GolfSimWiki: category schemas, integer-millimeter product specs, software unlock matrices, and curated comparisons.",
  },
  {
    href: "/llms.txt",
    title: "AI & Search Index Summary",
    pathLabel: "/llms.txt",
    format: "Markdown / Text",
    icon: "txt" as const,
    description:
      "Concise machine-readable site directory of interactive tools, 6 hardware categories, scenario guides, and open dataset endpoints.",
  },
  {
    href: "/llms-full.txt",
    title: "Complete Plain-Text Hardware & TCO Reference",
    pathLabel: "/llms-full.txt",
    format: "Plain Text",
    icon: "txt" as const,
    description:
      "Full single-file plain-text dump of all indexed models, room clearance thresholds in mm and ft/in, measured vs. calculated metrics, and 3-year software compatibility rules.",
  },
] as const;

export default function OpenDataPage() {
  const bundle = getCatalogBundle();
  const generatedDate = bundle.generatedAt.slice(0, 10);
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Open Data", path: "/data/" },
    ]),
    buildDatasetJsonLd(bundle),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Open Data</span>
      </nav>

      <header className="mb-8 flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
            Open Data &amp; Verified Citations
          </h1>
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            Snapshot generated {generatedDate}
          </span>
        </div>
        <p className="max-w-3xl text-sm leading-5 text-muted-foreground">
          All hardware dimensions, MSRPs, annual unlock fees, and source citations on GolfSimWiki are published as
          machine-readable open datasets with standardized canonical units.
        </p>

        {/* Dataset Snapshot Counters */}
        <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Categories</div>
            <div className="mt-1 font-heading text-2xl font-bold text-foreground tabular-nums">
              {bundle.categories.length}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Indexed Models</div>
            <div className="mt-1 font-heading text-2xl font-bold text-foreground tabular-nums">
              {bundle.products.length}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Verified Brands</div>
            <div className="mt-1 font-heading text-2xl font-bold text-foreground tabular-nums">
              {bundle.brands.length}
            </div>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="text-xs text-muted-foreground">Software Link Rules</div>
            <div className="mt-1 font-heading text-2xl font-bold text-foreground tabular-nums">
              {bundle.softwareCompatibility.length}
            </div>
          </div>
        </div>
      </header>

      {/* 5 Download Cards */}
      <section aria-labelledby="downloads-heading" className="mb-10 flex flex-col gap-4">
        <h2 id="downloads-heading" className="font-heading text-xl font-semibold text-foreground">
          Machine-Readable Downloads
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DATASET_CARDS.map((card) => (
            <div
              key={card.href}
              className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-secondary text-foreground">
                    {card.icon === "csv" ? (
                      <FileSpreadsheetIcon className="size-4" aria-hidden="true" />
                    ) : card.icon === "json" ? (
                      <DatabaseIcon className="size-4" aria-hidden="true" />
                    ) : (
                      <FileTextIcon className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {card.format}
                  </Badge>
                </div>
                <h3 className="font-heading text-base font-semibold text-foreground">{card.title}</h3>
                <code className="text-xs text-muted-foreground">{card.pathLabel}</code>
                <p className="text-sm leading-5 text-muted-foreground">{card.description}</p>
              </div>

              <Button asChild variant="outline" size="default" className="w-full justify-between">
                <a href={card.href} download>
                  <span>Download {card.pathLabel}</span>
                  <DownloadIcon className="size-4 shrink-0" aria-hidden="true" />
                </a>
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* Field Dictionary & Data Taxonomy */}
      <section aria-labelledby="dictionary-heading" className="flex flex-col gap-4">
        <h2 id="dictionary-heading" className="font-heading text-xl font-semibold text-foreground">
          Field Dictionary &amp; Normalization Rules
        </h2>

        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[600px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-secondary/40 text-xs font-semibold text-muted-foreground">
                <th className="px-5 py-3">Field / Concept</th>
                <th className="px-4 py-3">Canonical Representation</th>
                <th className="px-5 py-3">Specification Rule</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">*_mm (Lengths)</td>
                <td className="px-4 py-3.5 text-muted-foreground tabular-nums">Integer millimeters (mm)</td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  All physical lengths (room clearances, hitting zones, enclosure frames, mat thickness) are stored in
                  exact integer millimeters and converted dynamically to US imperial (ft/in) or metric (m/cm) in the UI.
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">weight_g</td>
                <td className="px-4 py-3.5 text-muted-foreground tabular-nums">Integer grams (g)</td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  Standalone hardware unit weight in grams, formatted to lb or kg/g on the client.
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">msrp_usd / *_annual_usd</td>
                <td className="px-4 py-3.5 text-muted-foreground tabular-nums">US Dollars (USD)</td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  Official manufacturer list price and mandatory annual subscription fees in USD prior to temporary
                  promotional coupons.
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">Missing Reason Taxonomy</td>
                <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                  not_disclosed | conflicting | not_applicable
                </td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  Three-way missing-value classification distinguishing unpublished specs, contradictory official
                  documents (with both citations preserved), and physically inapplicable fields.
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">source_kind</td>
                <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                  official &gt; manual &gt; retailer &gt; review
                </td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  Four-tier authority hierarchy prioritizing primary brand specification sheets and PDF installation
                  manuals over authorized dealers and independent tear-down tests.
                </td>
              </tr>
              <tr>
                <td className="px-5 py-3.5 font-mono text-xs font-semibold text-foreground">method</td>
                <td className="px-4 py-3.5 font-mono text-xs text-muted-foreground">
                  measured | calculated | unsupported
                </td>
                <td className="px-5 py-3.5 text-muted-foreground">
                  Records whether launch monitor ball/club metrics (spin rate, spin axis, club path, face angle) are
                  directly measured by hardware sensors or algorithmically estimated.
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
