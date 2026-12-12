import Link from "next/link";
import { buildLaunchMonitorSpaceProfile, formatDualLength } from "@golfsim/sim-core";
import { ContentSection } from "@/components/insights/content-section";
import { ContentTable, ContentTd, ContentTh } from "@/components/insights/content-table";
import { RequirementBasisBadge } from "@/components/insights/requirement-basis-badge";
import { PLACEMENT_LABELS } from "../placement-label";
import type { HubModelLink } from "./hub-model-link";

/** Room size hub data: depth, width and ceiling to plan for, per launch monitor. */
export function RoomSizeBlock({ launchMonitors }: { readonly launchMonitors: readonly HubModelLink[] }) {
  const rows = launchMonitors
    .map((entry) => ({ entry, profile: buildLaunchMonitorSpaceProfile(entry.product) }))
    .sort((a, b) => a.profile.planningDepthMm - b.profile.planningDepthMm || a.entry.name.localeCompare(b.entry.name));

  return (
    <ContentSection id="by-model" heading="Room size by launch monitor">
      <ContentTable caption="Room size needed by launch monitor" className="[&_table]:min-w-[760px]">
        <thead>
          <tr>
            <ContentTh>Launch monitor</ContentTh>
            <ContentTh>Placement</ContentTh>
            <ContentTh>Depth</ContentTh>
            <ContentTh>Width</ContentTh>
            <ContentTh>Ceiling</ContentTh>
            <ContentTh>Figures</ContentTh>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ entry, profile }) => (
            <tr key={entry.product.slug}>
              <ContentTh scope="row">
                <Link href={entry.href} className="hover:underline">
                  {entry.name}
                </Link>
              </ContentTh>
              <ContentTd>{PLACEMENT_LABELS[profile.placement]}</ContentTd>
              <ContentTd className="whitespace-nowrap">{formatDualLength(profile.planningDepthMm)}</ContentTd>
              <ContentTd className="whitespace-nowrap">{formatDualLength(profile.roomWidth.mm)}</ContentTd>
              <ContentTd className="whitespace-nowrap">{formatDualLength(profile.ceiling.mm)}</ContentTd>
              <ContentTd>
                <RequirementBasisBadge basis={profile.officialFigureCount > 0 ? "official" : "estimated"} />
                <span className="ml-1.5 text-xs whitespace-nowrap text-muted-foreground">
                  {profile.officialFigureCount}/5 published
                </span>
              </ContentTd>
            </tr>
          ))}
        </tbody>
      </ContentTable>
      <p className="text-xs leading-5 text-muted-foreground">
        Depth is what we plan with: screen buffer, ball flight and the space behind the ball, or the published minimum
        if larger. Ceiling is the published unit minimum or, when none is published, driver clearance for a
        5&apos;11&quot; golfer on a 1.5 in mat.
      </p>
    </ContentSection>
  );
}
