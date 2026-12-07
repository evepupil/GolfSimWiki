import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "About & Verification Methodology",
  description:
    "How GolfSimWiki verifies indoor golf simulator hardware specifications, models millimeter-level swing and optical geometry, and calculates 3-year ownership costs.",
  canonicalPath: "/about/",
});

export default function AboutPage() {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "About & Methodology", path: "/about/" },
        ])}
      />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">About &amp; Methodology</span>
      </nav>

      <article className="flex max-w-3xl flex-col gap-6 rounded-xl border border-border bg-card p-6 sm:p-8">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
          About GolfSimWiki &amp; Verification Methodology
        </h1>

        <p className="text-base leading-[26px] text-foreground">
          GolfSimWiki is a citation-backed indoor golf simulator hardware reference, garage swing and projector optics
          planner, and 3-year Total Cost of Ownership (TCO) calculator built for residential garage, basement, and spare
          room builds.
        </p>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            1. Four-Tier Primary Source Verification
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Every specification row on GolfSimWiki carries an auditable source citation and verification date. We rank
            sources strictly in order of authority: (1) official manufacturer specification pages, (2) official PDF
            installation and user manuals, (3) authorized specialty indoor golf retailers, and (4) reproducible
            independent hardware tests. When two official documents publish contradictory dimensions, we flag the row as{" "}
            <strong className="font-medium text-foreground">Conflicting official specs</strong> and attach both links
            rather than guessing.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            2. Millimeter-Accurate Garage &amp; Optics Geometry
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Residential simulator mistakes happen in inches: hitting mat thickness subtracts directly from driver
            ceiling clearance, impact screens require a 12-inch rear wall air buffer, enclosure outer metal frames
            occupy more width than viewable screens, and narrow 10-foot single-car bays require off-center lateral
            hitting offsets. Our planning engine computes every clearance in canonical integer millimeters and renders
            both imperial (ft/in) and metric (m/cm) measurements without rounding drift.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">3. Transparent 3-Year Ownership Math</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Launch monitor sticker prices rarely tell the full story. Connecting a launch monitor to third-party golf
            course software such as GSPro can require an annual hardware vendor connector subscription or a one-time
            unlock fee on top of the course software license itself. Every product page and rig build computes both
            Year-1 upfront spend and 3-Year subscription-inclusive total cost side by side.
          </p>
        </section>

        <div className="flex flex-wrap gap-4 border-t border-border pt-4 text-sm font-medium">
          <Link href="/contact/" className="text-foreground underline underline-offset-3">
            Contact &amp; Corrections
          </Link>
          <Link href="/data/" className="text-foreground underline underline-offset-3">
            Download Open Datasets
          </Link>
          <Link href="/disclosure/" className="text-foreground underline underline-offset-3">
            FTC Affiliate Disclosure
          </Link>
          <Link href="/disclaimer/" className="text-foreground underline underline-offset-3">
            Swing &amp; Structural Safety Disclaimer
          </Link>
        </div>
      </article>
    </main>
  );
}
