import Link from "next/link";
import { getAllCategories } from "@/lib/catalog-data";
import { getCategoryHref } from "@/components/catalog/catalog-links";

export function SiteFooter() {
  const categories = getAllCategories();

  return (
    <footer className="mt-12 border-t border-border bg-card text-sm text-muted-foreground">
      {/* Top FTC Affiliate Disclosure Bar */}
      <div className="border-b border-border bg-secondary/45">
        <div className="mx-auto w-full max-w-[1280px] px-5 py-3.5 text-sm leading-5 sm:px-6">
          <strong className="font-semibold text-foreground">FTC Affiliate Disclosure:</strong> GolfSimWiki is
          reader-supported. When you purchase through retailer links on our site, we may earn an affiliate commission at
          no extra cost to you. Retail partnerships never alter our physical room-clearance formulas, 3-year ownership
          calculations, or verified specification citations.{" "}
          <Link href="/disclosure/" className="font-medium text-foreground underline underline-offset-3">
            Full Disclosure
          </Link>
        </div>
      </div>

      {/* Footer Navigation Links */}
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-8 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/calculator/" className="font-medium text-foreground/85 transition-colors hover:text-foreground">
            Space Calculator
          </Link>
          <Link href="/builder/" className="font-medium text-foreground/85 transition-colors hover:text-foreground">
            Sim Builder
          </Link>
          <Link href="/compare/" className="font-medium text-foreground/85 transition-colors hover:text-foreground">
            Compare
          </Link>
          <Link href="/vs/" className="font-medium text-foreground/85 transition-colors hover:text-foreground">
            Head-to-Head Matchups
          </Link>
          <Link href="/guides/" className="font-medium text-foreground/85 transition-colors hover:text-foreground">
            Guides
          </Link>
          <span className="hidden text-border sm:inline" aria-hidden="true">
            |
          </span>
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={getCategoryHref(cat)}
              className="font-medium text-foreground/85 transition-colors hover:text-foreground"
            >
              {cat.pluralName}
            </Link>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-4 border-t border-border pt-5 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link href="/about/" className="transition-colors hover:text-foreground">
              About &amp; Methodology
            </Link>
            <Link href="/contact/" className="transition-colors hover:text-foreground">
              Contact
            </Link>
            <Link href="/data/" className="transition-colors hover:text-foreground">
              Open Data
            </Link>
            <Link href="/glossary/" className="transition-colors hover:text-foreground">
              Glossary
            </Link>
            <Link href="/brands/" className="transition-colors hover:text-foreground">
              Brands
            </Link>
            <Link href="/disclosure/" className="transition-colors hover:text-foreground">
              Affiliate Disclosure
            </Link>
            <Link href="/disclaimer/" className="transition-colors hover:text-foreground">
              Swing Safety Disclaimer
            </Link>
            <Link href="/privacy/" className="transition-colors hover:text-foreground">
              Privacy Policy
            </Link>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">&copy; {new Date().getUTCFullYear()} GolfSimWiki</p>
        </div>
      </div>
    </footer>
  );
}
