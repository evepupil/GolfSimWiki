import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Privacy Policy",
  description:
    "GolfSimWiki privacy policy covering static zero-account browsing, local browser preferences, URL share links, and third-party retailer referrals.",
  canonicalPath: "/privacy/",
});

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Privacy Policy", path: "/privacy/" },
        ])}
      />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Privacy Policy</span>
      </nav>

      <article className="flex max-w-3xl flex-col gap-5 rounded-xl border border-border bg-card p-6 sm:p-8">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">Privacy Policy</h1>

        <p className="text-base leading-[26px] text-foreground">
          GolfSimWiki is delivered as a static website without user accounts, login forms, or server-side personal
          profile databases.
        </p>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            1. Local Browser Preferences (localStorage)
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            To remember your settings across pages without requiring an account, your browser stores three non-personal
            preference keys locally on your device:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-sm leading-6 text-muted-foreground">
            <li>
              <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                golfsimwiki:unit-system
              </code>{" "}
              — your selected unit preference (<code className="font-mono text-xs">imperial</code> or{" "}
              <code className="font-mono text-xs">metric</code>).
            </li>
            <li>
              <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                golfsimwiki:my-room-filter
              </code>{" "}
              — room width, depth, and ceiling values entered in the My Room Filter.
            </li>
            <li>
              <code className="rounded bg-secondary px-1.5 py-0.5 font-mono text-xs text-foreground">
                golfsimwiki:compare-tray
              </code>{" "}
              — up to four product slugs selected for side-by-side comparison.
            </li>
          </ul>
          <p className="text-sm leading-6 text-muted-foreground">
            These values stay in your browser and can be cleared at any time using the in-app Reset/Clear buttons or
            your browser&apos;s site data settings.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            2. Shareable Room &amp; Build URLs &amp; Local PNG Export
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Room dimensions and selected hardware slots in the Space Calculator and Sim Builder are encoded directly in
            the URL query string so you can bookmark or share your build. Blueprint PNG export cards are rendered
            locally inside your browser canvas and are never uploaded to our servers.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            3. Hosting Telemetry &amp; Outbound Retailer Links
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            Static assets are served via Cloudflare&apos;s edge network, which processes standard network request
            metadata (such as IP address and user-agent headers) for security and aggregate traffic delivery. When you
            click an external retailer link, the destination store&apos;s own privacy and cookie policies govern your
            session on their site.
          </p>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="font-heading text-lg font-semibold text-foreground">
            4. Contact Form &amp; Automated Abuse Verification
          </h2>
          <p className="text-sm leading-6 text-muted-foreground">
            When you voluntarily submit the{" "}
            <Link href="/contact/" className="font-medium text-foreground underline underline-offset-3">
              Contact
            </Link>{" "}
            form, your submission is screened by Cloudflare Turnstile to block automated spam. Valid inquiries are
            routed directly to the site maintainer solely to review spec corrections, bug reports, or official
            partnership requests and are never stored in a public database or shared with third-party marketers.
          </p>
        </section>
      </article>
    </main>
  );
}
