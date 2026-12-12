import {
  REFERENCE_MAT_THICKNESS_MM,
  buildCeilingRequirementTable,
  formatDualLength,
  inchesToMm,
  maxGolferHeightForCeiling,
} from "@golfsim/sim-core";
import { ContentTable, ContentTd, ContentTh } from "./content-table";

/** Room ceiling needed per golfer height, on the reference mat. */
export function CeilingRequirementTable() {
  const rows = buildCeilingRequirementTable(REFERENCE_MAT_THICKNESS_MM);
  return (
    <ContentTable caption="Room ceiling height needed by golfer height">
      <thead>
        <tr>
          <ContentTh>Golfer height</ContentTh>
          <ContentTh>Driver, minimum</ContentTh>
          <ContentTh>Driver, comfortable</ContentTh>
          <ContentTh>Irons</ContentTh>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.golferHeightMm}>
            <ContentTh scope="row">{formatDualLength(row.golferHeightMm)}</ContentTh>
            <ContentTd className="whitespace-nowrap">{formatDualLength(row.driverMinRoomCeilingMm)}</ContentTd>
            <ContentTd className="whitespace-nowrap">{formatDualLength(row.driverComfortRoomCeilingMm)}</ContentTd>
            <ContentTd className="whitespace-nowrap">{formatDualLength(row.ironMinRoomCeilingMm)}</ContentTd>
          </tr>
        ))}
      </tbody>
    </ContentTable>
  );
}

/** Ceilings commonly found in homes: 8 ft to 10 ft in 6 in steps. */
export const COMMON_CEILINGS_MM: readonly number[] = [96, 102, 108, 114, 120].map(inchesToMm);

/** Tallest golfer each common ceiling allows, for driver and irons. */
export function CeilingAllowanceTable({
  ceilingsMm = COMMON_CEILINGS_MM,
}: {
  readonly ceilingsMm?: readonly number[];
}) {
  return (
    <ContentTable caption="Tallest golfer each ceiling height allows">
      <thead>
        <tr>
          <ContentTh>Room ceiling</ContentTh>
          <ContentTh>Tallest golfer, driver</ContentTh>
          <ContentTh>Tallest golfer, irons</ContentTh>
        </tr>
      </thead>
      <tbody>
        {ceilingsMm.map((ceilingMm) => (
          <tr key={ceilingMm}>
            <ContentTh scope="row">{formatDualLength(ceilingMm)}</ContentTh>
            <ContentTd className="whitespace-nowrap">
              {formatDualLength(maxGolferHeightForCeiling(ceilingMm, REFERENCE_MAT_THICKNESS_MM, "driver"))}
            </ContentTd>
            <ContentTd className="whitespace-nowrap">
              {formatDualLength(maxGolferHeightForCeiling(ceilingMm, REFERENCE_MAT_THICKNESS_MM, "iron"))}
            </ContentTd>
          </tr>
        ))}
      </tbody>
    </ContentTable>
  );
}
