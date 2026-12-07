import { Suspense } from "react";
import type { Metadata } from "next";
import { BuilderWorkbench } from "@/features/builder/builder-workbench";

export const metadata: Metadata = {
  title: "Golf Simulator Rig Builder & 3-Year True Cost Compatibility Checker | GolfSimWiki",
  description:
    "Configure a compatible 6-part indoor golf simulator setup. Verify ceiling clearance, narrow-room hitting offset, projector shadow zones, mandatory GSPro unlock fees, and export a 2D blueprint card.",
};

function BuilderLoadingFallback() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-8 sm:px-6">
      <div className="h-8 w-96 rounded-lg bg-card" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-[560px] rounded-2xl border border-border bg-card" />
        <div className="h-[620px] rounded-2xl border border-border bg-card" />
      </div>
    </div>
  );
}

export default function BuilderPage() {
  return (
    <Suspense fallback={<BuilderLoadingFallback />}>
      <BuilderWorkbench />
    </Suspense>
  );
}
