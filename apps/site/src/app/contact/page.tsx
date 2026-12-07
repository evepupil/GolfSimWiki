import { Suspense } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { ContactForm } from "@/components/contact/contact-form";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildPageMetadata } from "@/lib/seo";

export const metadata = buildPageMetadata({
  title: "Contact & Spec Corrections",
  description:
    "Submit verified hardware spec corrections, model requests, calculator bug reports, or official brand and affiliate inquiries to GolfSimWiki.",
  canonicalPath: "/contact/",
});

function ContactFormSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="h-9 w-full rounded-lg bg-secondary/60" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="h-9 rounded-lg bg-secondary/60" />
        <div className="h-9 rounded-lg bg-secondary/60" />
      </div>
      <div className="h-28 w-full rounded-lg bg-secondary/60" />
    </div>
  );
}

export default function ContactPage() {
  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd
        data={buildBreadcrumbJsonLd([
          { name: "Home", path: "/" },
          { name: "Contact", path: "/contact/" },
        ])}
      />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Contact</span>
      </nav>

      <article className="flex max-w-2xl flex-col gap-6 rounded-xl border border-border bg-card p-6 sm:p-8">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
          Contact &amp; Spec Corrections
        </h1>

        <Suspense fallback={<ContactFormSkeleton />}>
          <ContactForm />
        </Suspense>
      </article>
    </main>
  );
}
