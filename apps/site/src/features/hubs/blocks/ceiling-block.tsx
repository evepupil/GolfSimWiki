import Link from "next/link";
import { STANDARD_PARAM_KEYS } from "@golfsim/catalog";
import { formatDualLength, getNumberParam, resolveMonitorPlacement } from "@golfsim/sim-core";
import { CeilingAllowanceTable, CeilingRequirementTable } from "@/components/insights/ceiling-tables";
import { ContentSection } from "@/components/insights/content-section";
import { ContentTable, ContentTd, ContentTh } from "@/components/insights/content-table";
import { PLACEMENT_LABELS } from "../placement-label";
import type { HubModelLink } from "./hub-model-link";

/** Ceiling hub data: clearance by golfer height, tallest golfer per ceiling, published unit minimums. */
export function CeilingBlock({ launchMonitors }: { readonly launchMonitors: readonly HubModelLink[] }) {
  const published = launchMonitors
    .map((entry) => ({
      entry,
      ceilingMm: getNumberParam(entry.product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm),
    }))
    .filter((item): item is { entry: HubModelLink; ceilingMm: number } => item.ceilingMm !== null)
    .sort((a, b) => a.ceilingMm - b.ceilingMm || a.entry.name.localeCompare(b.entry.name));

  return (
    <div className="flex flex-col gap-8">
      <ContentSection id="by-height" heading="Ceiling height needed by golfer height">
        <CeilingRequirementTable />
        <p className="text-xs leading-5 text-muted-foreground">
          Room ceiling, measured from the floor, on a 1.5 in mat.
        </p>
      </ContentSection>
      <ContentSection id="by-ceiling" heading="Tallest golfer for common ceilings">
        <CeilingAllowanceTable />
      </ContentSection>
      {published.length > 0 && (
        <ContentSection id="published" heading="Launch monitors with a published minimum ceiling">
          <ContentTable caption="Launch monitors with a published minimum ceiling">
            <thead>
              <tr>
                <ContentTh>Launch monitor</ContentTh>
                <ContentTh>Placement</ContentTh>
                <ContentTh>Published minimum</ContentTh>
              </tr>
            </thead>
            <tbody>
              {published.map(({ entry, ceilingMm }) => (
                <tr key={entry.product.slug}>
                  <ContentTh scope="row">
                    <Link href={entry.href} className="hover:underline">
                      {entry.name}
                    </Link>
                  </ContentTh>
                  <ContentTd>{PLACEMENT_LABELS[resolveMonitorPlacement(entry.product)]}</ContentTd>
                  <ContentTd className="whitespace-nowrap">{formatDualLength(ceilingMm)}</ContentTd>
                </tr>
              ))}
            </tbody>
          </ContentTable>
        </ContentSection>
      )}
    </div>
  );
}
