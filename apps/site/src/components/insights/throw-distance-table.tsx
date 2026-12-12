import Link from "next/link";
import { REFERENCE_SCREENS, formatFeetInches, formatMeters, type ProjectorThrowProfile } from "@golfsim/sim-core";
import { ContentTable, ContentTd, ContentTh } from "./content-table";

export interface ThrowTableEntry {
  readonly name: string;
  readonly href: string;
  readonly profile: ProjectorThrowProfile;
}

function formatThrowRatio(profile: ProjectorThrowProfile): string {
  return profile.hasZoom
    ? `${profile.throwRatioMin.toFixed(2)}–${profile.throwRatioMax.toFixed(2)}`
    : profile.throwRatioMin.toFixed(2);
}

function DistanceCell({ minMm, maxMm }: { readonly minMm: number; readonly maxMm: number }) {
  const same = Math.abs(maxMm - minMm) < 13;
  const imperial = same ? formatFeetInches(minMm) : `${formatFeetInches(minMm)}–${formatFeetInches(maxMm)}`;
  const metric = same ? formatMeters(minMm) : `${formatMeters(minMm).replace(" m", "")}–${formatMeters(maxMm)}`;
  return (
    <>
      <span className="block font-medium whitespace-nowrap">{imperial}</span>
      <span className="block text-xs whitespace-nowrap text-muted-foreground">{metric}</span>
    </>
  );
}

/** Lens-to-screen distance for each projector on each reference screen. */
export function ThrowDistanceTable({ entries }: { readonly entries: readonly ThrowTableEntry[] }) {
  return (
    <ContentTable caption="Projector mounting distance by screen size" className="[&_table]:min-w-[880px]">
      <thead>
        <tr>
          <ContentTh>Projector</ContentTh>
          <ContentTh>Throw ratio</ContentTh>
          {REFERENCE_SCREENS.map((screen) => (
            <ContentTh key={screen.id} className="whitespace-nowrap">
              {screen.label}
            </ContentTh>
          ))}
        </tr>
      </thead>
      <tbody>
        {entries.map((entry) => (
          <tr key={entry.profile.productSlug}>
            <ContentTh scope="row" className="min-w-[160px]">
              <Link href={entry.href} className="hover:underline">
                {entry.name}
              </Link>
            </ContentTh>
            <ContentTd className="whitespace-nowrap">{formatThrowRatio(entry.profile)}</ContentTd>
            {entry.profile.rows.map((row) => (
              <ContentTd key={row.screenId}>
                <DistanceCell minMm={row.minDistanceMm} maxMm={row.maxDistanceMm} />
              </ContentTd>
            ))}
          </tr>
        ))}
      </tbody>
    </ContentTable>
  );
}
