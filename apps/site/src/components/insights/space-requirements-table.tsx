import { formatDualLength, type LaunchMonitorSpaceProfile, type SpaceRequirement } from "@golfsim/sim-core";
import type { SourceCitation } from "@golfsim/catalog";
import { extractDomainLabel, isValidHttpsUrl } from "@/components/catalog/safe-outbound-links";
import { ContentTable, ContentTd, ContentTh } from "./content-table";
import { RequirementBasisBadge } from "./requirement-basis-badge";

interface RequirementRow {
  readonly label: string;
  readonly figure: string;
  readonly basis: SpaceRequirement["basis"];
  readonly explanation: string;
  readonly source: SourceCitation | null;
}

function fromRequirement(label: string, requirement: SpaceRequirement): RequirementRow {
  return {
    label,
    figure: formatDualLength(requirement.mm),
    basis: requirement.basis,
    explanation: requirement.explanation,
    source: requirement.source,
  };
}

function buildRows(profile: LaunchMonitorSpaceProfile): RequirementRow[] {
  const rows: RequirementRow[] = [fromRequirement("Room depth", profile.roomDepth)];
  if (profile.planningDepthMm > profile.roomDepth.mm) {
    rows.push({
      label: "Depth to plan for",
      figure: formatDualLength(profile.planningDepthMm),
      basis: "estimated",
      explanation:
        "Screen buffer, ball flight and the space behind the ball add up to more than the published minimum.",
      source: null,
    });
  }
  rows.push(fromRequirement("Room width", profile.roomWidth));
  if (profile.supportsOffsetCalibration === true && profile.offsetMinWidthMm < profile.roomWidth.mm) {
    rows.push({
      label: "Narrowest with the ball off-center",
      figure: formatDualLength(profile.offsetMinWidthMm),
      basis: "estimated",
      explanation: "One-handed setups can move the ball toward a wall; the unit supports an offset hitting position.",
      source: null,
    });
  }
  rows.push(
    fromRequirement("Ceiling height", profile.ceiling),
    fromRequirement("Ball to screen", profile.ballToScreen),
    fromRequirement("Unit to ball", profile.unitToBall),
    fromRequirement("Space behind the ball", profile.behindBall),
  );
  if (profile.hittingZone !== null) {
    const { widthMm, lengthMm } = profile.hittingZone;
    rows.push({
      label: "Hitting zone",
      figure:
        lengthMm !== null ? `${formatDualLength(widthMm)} x ${formatDualLength(lengthMm)}` : formatDualLength(widthMm),
      basis: "official",
      explanation: "Area where the ball can sit and still be read.",
      source: null,
    });
  }
  return rows;
}

function SourceCell({ row }: { readonly row: RequirementRow }) {
  if (row.source === null || !isValidHttpsUrl(row.source.url)) {
    return <span className="text-muted-foreground">{row.explanation}</span>;
  }
  return (
    <span className="text-muted-foreground">
      {row.explanation}{" "}
      <a
        href={row.source.url}
        rel="nofollow noopener noreferrer"
        target="_blank"
        className="font-medium break-all text-foreground underline-offset-2 hover:underline"
      >
        {extractDomainLabel(row.source.url)}
      </a>
      <span className="whitespace-nowrap">, checked {row.source.checkedAt}</span>
    </span>
  );
}

/** Every space figure for one launch monitor, official and estimated side by side. */
export function SpaceRequirementsTable({
  profile,
  caption,
}: {
  readonly profile: LaunchMonitorSpaceProfile;
  readonly caption: string;
}) {
  const rows = buildRows(profile);
  return (
    <ContentTable caption={caption}>
      <thead>
        <tr>
          <ContentTh>Requirement</ContentTh>
          <ContentTh>Figure</ContentTh>
          <ContentTh>Basis</ContentTh>
          <ContentTh className="min-w-[240px]">Where it comes from</ContentTh>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.label}>
            <ContentTh scope="row">{row.label}</ContentTh>
            <ContentTd className="font-medium whitespace-nowrap">{row.figure}</ContentTd>
            <ContentTd>
              <RequirementBasisBadge basis={row.basis} />
            </ContentTd>
            <ContentTd className="text-sm">
              <SourceCell row={row} />
            </ContentTd>
          </tr>
        ))}
      </tbody>
    </ContentTable>
  );
}
