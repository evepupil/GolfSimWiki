import {
  REFERENCE_ROOMS,
  formatDualRoomSize,
  type LaunchMonitorRoomFitMatrix,
  type ReferenceRoom,
} from "@golfsim/sim-core";
import { ContentTable, ContentTd, ContentTh } from "./content-table";
import { VerdictBadge } from "./verdict-badge";

/** One launch monitor checked against the fixed reference rooms. */
export function RoomFitMatrixTable({
  matrix,
  caption,
  rooms = REFERENCE_ROOMS,
}: {
  readonly matrix: LaunchMonitorRoomFitMatrix;
  readonly caption: string;
  readonly rooms?: readonly ReferenceRoom[];
}) {
  const roomById = new Map(rooms.map((room) => [room.id, room]));
  return (
    <ContentTable caption={caption}>
      <thead>
        <tr>
          <ContentTh>Room</ContentTh>
          <ContentTh>Verdict</ContentTh>
          <ContentTh className="min-w-[280px]">Why</ContentTh>
        </tr>
      </thead>
      <tbody>
        {matrix.cells.map((cell) => {
          const room = roomById.get(cell.roomId);
          return (
            <tr key={cell.roomId}>
              <ContentTh scope="row">
                <span className="block">{cell.roomLabel}</span>
                {room !== undefined && (
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    {formatDualRoomSize(room.room.widthMm, room.room.depthMm, room.room.ceilingMm)}
                  </span>
                )}
              </ContentTh>
              <ContentTd>
                <VerdictBadge verdict={cell.verdict} />
              </ContentTd>
              <ContentTd className="text-sm text-muted-foreground">
                {cell.reasons.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {cell.reasons.map((reason) => (
                      <li key={reason} className="break-words">
                        {reason}
                      </li>
                    ))}
                  </ul>
                ) : (
                  "Full driver swing clears with room to spare."
                )}
              </ContentTd>
            </tr>
          );
        })}
      </tbody>
    </ContentTable>
  );
}
