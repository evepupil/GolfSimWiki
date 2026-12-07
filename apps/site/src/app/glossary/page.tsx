import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { getAllCategories, getAllProducts } from "@/lib/catalog-data";
import { GlossaryClient } from "@/components/catalog/glossary-client";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildDefinedTermSetJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Specification Glossary",
  description:
    "Plain-English definitions and peer numeric distributions for launch monitor tracking, projector throw ratios, impact enclosure footprints, hitting mat thickness, and 3-year TCO.",
  canonicalPath: "/glossary/",
});

export default function GlossaryPage() {
  const categories = getAllCategories();
  const products = getAllProducts();

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Glossary", path: "/glossary/" },
    ]),
    buildDefinedTermSetJsonLd(categories),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Glossary</span>
      </nav>

      <header className="mb-6 flex flex-col gap-1.5">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
          Indoor Golf Simulator Specification Glossary
        </h1>
        <p className="max-w-3xl text-sm leading-5 text-muted-foreground">
          Definitions and verified value distributions across all six hardware and software categories. Switch between
          ft/in and m/cm in the top bar to view ranges in your preferred unit system.
        </p>
      </header>

      <GlossaryClient categories={categories} products={products} />
    </main>
  );
}
