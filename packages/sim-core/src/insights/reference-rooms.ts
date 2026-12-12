import { presetToRoomSpec } from "../param-helpers";
import { ROOM_PRESETS, type RoomSpec } from "../types";
import { inchesToMm } from "./format";

export type ReferenceRoomId =
  | "basement-8ft"
  | "basement"
  | "spare-room"
  | "single-garage-opener"
  | "single-garage-jackshaft"
  | "double-garage"
  | "bonus-room";

/** A common residential room used as a fixed column in "does it fit" matrices on content pages. */
export interface ReferenceRoom {
  readonly id: ReferenceRoomId;
  readonly label: string;
  readonly room: RoomSpec;
}

const singleGarage = presetToRoomSpec(ROOM_PRESETS["single-garage"]);
const basement = presetToRoomSpec(ROOM_PRESETS.basement);

/**
 * Seven fixed rooms shared by every model space page, so fit verdicts are comparable across models.
 * Golfer: 5'11" right-handed on a 1.5" mat (the calculator's preset defaults).
 */
export const REFERENCE_ROOMS: readonly ReferenceRoom[] = [
  {
    id: "basement-8ft",
    label: "8 ft basement",
    room: { ...basement, ceilingMm: inchesToMm(96) },
  },
  {
    id: "basement",
    label: "8'6\" basement",
    room: basement,
  },
  {
    id: "spare-room",
    label: "Spare bedroom",
    room: presetToRoomSpec(ROOM_PRESETS["spare-room"]),
  },
  {
    id: "single-garage-opener",
    label: "1-car garage, center opener",
    room: singleGarage,
  },
  {
    id: "single-garage-jackshaft",
    label: "1-car garage, wall-mount opener",
    room: {
      ...singleGarage,
      obstacles: {
        hasOverheadGarageOpener: false,
        lowBeamHeightMm: null,
        sideClearanceLeftMm: 0,
        sideClearanceRightMm: 0,
      },
    },
  },
  {
    id: "double-garage",
    label: "2-car garage",
    room: presetToRoomSpec(ROOM_PRESETS["double-garage"]),
  },
  {
    id: "bonus-room",
    label: "Large bonus room",
    room: {
      ...presetToRoomSpec(ROOM_PRESETS["double-garage"]),
      widthMm: inchesToMm(192),
      depthMm: inchesToMm(288),
      ceilingMm: inchesToMm(120),
    },
  },
];

export function getReferenceRoom(id: ReferenceRoomId): ReferenceRoom {
  const found = REFERENCE_ROOMS.find((item) => item.id === id);
  if (found === undefined) {
    throw new Error(`Unknown reference room "${id}"`);
  }
  return found;
}
