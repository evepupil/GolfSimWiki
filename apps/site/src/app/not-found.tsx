import Link from "next/link";
import { InlineCatalogSearch } from "@/components/shell/global-search";

export default function NotFoundPage() {
  return (
    <main className="mx-auto flex w-full max-w-[1280px] flex-col items-center justify-center gap-6 px-5 py-20 text-center sm:px-6">
      <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">Page not found</h1>

      <InlineCatalogSearch />

      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
        <Link
          href="/calculator/"
          className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-pill transition-colors hover:border-foreground"
        >
          Space Calculator
        </Link>
        <Link
          href="/builder/"
          className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-pill transition-colors hover:border-foreground"
        >
          Sim Builder
        </Link>
        <Link
          href="/launch-monitors/"
          className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-pill transition-colors hover:border-foreground"
        >
          Launch Monitors
        </Link>
        <Link
          href="/compare/"
          className="inline-flex h-9 items-center rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-pill transition-colors hover:border-foreground"
        >
          Compare Hardware
        </Link>
      </div>
    </main>
  );
}
