import Link from "next/link";
import {
  buildLaunchMonitorRoomFitMatrix,
  formatDualRoomSize,
  getReferenceRoom,
  type ReferenceRoomId,
} from "@golfsim/sim-core";
import { ContentSection } from "@/components/insights/content-section";
import { ContentTable, ContentTd, ContentTh } from "@/components/insights/content-table";
import { VerdictBadge } from "@/components/insights/verdict-badge";
import type { HubModelLink } from "./hub-model-link";

const GARAGE_ROOM_IDS: readonly ReferenceRoomId[] = [
  "single-garage-opener",
  "single-garage-jackshaft",
  "double-garage",
];

/** Garage hub data: each launch monitor checked against one- and two-car reference garages. */
export function GarageBlock({ launchMonitors }: { readonly launchMonitors: readonly HubModelLink[] }) {
  const garages = GARAGE_ROOM_IDS.map((id) => getReferenceRoom(id));
  const rows = [...launchMonitors]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => {
      const matrix = buildLaunchMonitorRoomFitMatrix(entry.product, garages);
      return { entry, cells: matrix.cells };
    });

  return (
    <ContentSection id="garage-fit" heading="Which launch monitors fit a garage">
      <ContentTable caption="Launch monitor fit in one- and two-car garages">
        <thead>
          <tr>
            <ContentTh>Launch monitor</ContentTh>
            {garages.map((garage) => (
              <ContentTh key={garage.id}>
                <span className="block">{garage.label}</span>
                <span className="mt-0.5 block font-normal tracking-normal normal-case">
                  {formatDualRoomSize(garage.room.widthMm, garage.room.depthMm, garage.room.ceilingMm)}
                </span>
              </ContentTh>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ entry, cells }) => (
            <tr key={entry.product.slug}>
              <ContentTh scope="row">
                <Link href={entry.href} className="hover:underline">
                  {entry.name}
                </Link>
              </ContentTh>
              {cells.map((cell) => (
                <ContentTd key={cell.roomId}>
                  <VerdictBadge verdict={cell.verdict} />
                  {cell.reasons[0] !== undefined && (
                    <span className="mt-1 block max-w-[260px] text-xs leading-4 break-words text-muted-foreground">
                      {cell.reasons[0]}
                    </span>
                  )}
                </ContentTd>
              ))}
            </tr>
          ))}
        </tbody>
      </ContentTable>
      <p className="text-xs leading-5 text-muted-foreground">
        Checked for a 5&apos;11&quot; right-handed golfer on a 1.5 in mat. Each model&apos;s space page explains every
        verdict.
      </p>
    </ContentSection>
  );
}
