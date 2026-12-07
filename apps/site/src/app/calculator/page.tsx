import { Suspense } from "react";
import type { Metadata } from "next";
import { CalculatorWorkbench } from "@/features/calculator/calculator-workbench";

export const metadata: Metadata = {
  title: "Golf Simulator Space, Swing Offset & Projector Throw Calculator | GolfSimWiki",
  description:
    "Interactive 2D top-view and side-view golf simulator room planner. Check driver ceiling clearance, narrow-garage hitting offset, projector shadow zones, and compatible launch monitors.",
};

function CalculatorLoadingFallback() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-8 sm:px-6">
      <div className="h-8 w-80 rounded-lg bg-card" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="h-[640px] rounded-2xl border border-border bg-card" />
        <div className="h-[520px] rounded-2xl border border-border bg-card" />
      </div>
    </div>
  );
}

export default function CalculatorPage() {
  return (
    <Suspense fallback={<CalculatorLoadingFallback />}>
      <CalculatorWorkbench />
    </Suspense>
  );
}
