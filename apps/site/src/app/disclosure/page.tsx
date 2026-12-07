import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "FTC Affiliate Disclosure",
  description: "GolfSimWiki FTC 16 CFR Part 255 affiliate commission disclosure and editorial independence policy.",
  canonicalPath: "/disclosure/",
});

export default function AffiliateDisclosurePage() {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Affiliate Disclosure", path: "/disclosure/" },
        ])}
      />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Affiliate Disclosure</span>
      </nav>

      <article className="flex max-w-3xl flex-col gap-5 rounded-xl border border-border bg-card p-6 sm:p-8">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">FTC Affiliate Disclosure</h1>

        <p className="text-base leading-[26px] text-foreground">
          In compliance with the U.S. Federal Trade Commission (FTC) Guidelines (16 CFR Part 255), GolfSimWiki discloses
          that outbound links to specialty golf simulator retailers and e-commerce marketplaces may contain affiliate
          tracking parameters.
        </p>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">How Retailer Links Work</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            When you click a &ldquo;Check Latest Price&rdquo; button linking to retailers such as Carl&apos;s Place,
            Shop Indoor Golf, Rain or Shine Golf, PlayBetter, Amazon, or official manufacturer stores and complete a
            qualifying purchase, GolfSimWiki may earn a referral commission at zero additional cost to you. All
            affiliate-tagged links are marked with HTML{" "}
            <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
              rel=&quot;sponsored nofollow noopener noreferrer&quot;
            </code>{" "}
            attributes.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">Strict Separation From Specifications</h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Affiliate partnerships never alter our physical room-clearance formulas, projector throw and shadow checks,
            3-year subscription cost calculations, or specification tables:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-muted-foreground">
            <li>
              Models that physically fail a user&apos;s room depth, width, or ceiling clearance are flagged or filtered
              out regardless of retailer stock or commission rates.
            </li>
            <li>
              Mandatory vendor annual subscriptions and third-party software unlock fees are always included in 3-Year
              True Cost totals.
            </li>
            <li>
              We do not accept paid placements, sponsored spec modifications, or undisclosed free review units in
              exchange for favorable rankings.
            </li>
          </ul>
        </section>
      </article>
    </main>
  );
}
