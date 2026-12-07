import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { DynamicCompareView } from "@/features/compare/dynamic-compare-view";

export const metadata: Metadata = {
  title: "Compare Golf Simulator Hardware — Side-by-Side Specs & 3-Year TCO",
  description:
    "Compare 2 to 4 launch monitors, projectors, enclosures, hitting mats, or simulator software packages side-by-side with room thresholds and 3-year GSPro true cost.",
  alternates: {
    canonical: "/compare/",
  },
};

export default function ComparePage() {
  return (
    <main className="mx-auto w-full max-w-[1168px] px-5 py-6 sm:px-6 sm:py-8">
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Compare</span>
      </nav>

      <Suspense
        fallback={
          <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
            Loading comparison matrix...
          </div>
        }
      >
        <DynamicCompareView />
      </Suspense>
    </main>
  );
}
