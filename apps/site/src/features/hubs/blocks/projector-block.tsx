import { ContentSection } from "@/components/insights/content-section";
import { ThrowDistanceTable, type ThrowTableEntry } from "@/components/insights/throw-distance-table";

/** Projector hub data: mounting distance for every projector on each reference screen. */
export function ProjectorBlock({ entries }: { readonly entries: readonly ThrowTableEntry[] }) {
  if (entries.length === 0) {
    return null;
  }
  const sorted = [...entries].sort(
    (a, b) => a.profile.throwRatioMin - b.profile.throwRatioMin || a.name.localeCompare(b.name),
  );
  return (
    <ContentSection id="throw-chart" heading="Projector distance from screen">
      <ThrowDistanceTable entries={sorted} />
      <p className="text-xs leading-5 text-muted-foreground">
        Distance from the lens to the screen. Ranges cover the projector&apos;s zoom. On 4:3 screens a 16:9 projector is
        set back to fill the screen height, so the sides of the image fall on masking.
      </p>
    </ContentSection>
  );
}
