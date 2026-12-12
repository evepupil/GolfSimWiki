import { formatFeetInches } from "../param-helpers";
import { BASE_DRIVER_MIN_CEILING_MM, REFERENCE_GOLFER_HEIGHT_MM } from "../swing";
import { formatDualLength, formatDualRoomSize, withIndefiniteArticle } from "./format";
import { REFERENCE_ROOMS, type ReferenceRoom, type ReferenceRoomId } from "./reference-rooms";
import type { LaunchMonitorRoomFitMatrix, RoomFitCell } from "./room-fit-matrix";
import { REFERENCE_MAT_THICKNESS_MM, type LaunchMonitorSpaceProfile } from "./space-profile";

export interface SpaceAnswerSubject {
  /** Name used in running text, e.g. "Garmin Approach R10". */
  readonly name: string;
  readonly brandName: string;
}

export interface EditorialQuestion {
  readonly question: string;
  readonly answer: string;
}

const golfer = formatFeetInches(REFERENCE_GOLFER_HEIGHT_MM);
/** Room ceiling the reference golfer needs for a driver on the reference mat. */
const GOLFER_DRIVER_ROOM_CEILING_MM = BASE_DRIVER_MIN_CEILING_MM + REFERENCE_MAT_THICKNESS_MM;

/** Ceiling to plan for: the published unit minimum or the reference golfer's driver clearance, whichever is higher. */
function planningCeilingMm(profile: LaunchMonitorSpaceProfile): number {
  return Math.max(profile.ceiling.mm, GOLFER_DRIVER_ROOM_CEILING_MM);
}

function findRoom(id: ReferenceRoomId, rooms: readonly ReferenceRoom[]): ReferenceRoom | undefined {
  return rooms.find((room) => room.id === id);
}

function describeRoom(room: ReferenceRoom): string {
  return `${room.label.toLowerCase()}, ${formatDualRoomSize(room.room.widthMm, room.room.depthMm, room.room.ceilingMm)}`;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function countWord(count: number): string {
  return NUMBER_WORDS[count] ?? String(count);
}

function placementSentence(profile: LaunchMonitorSpaceProfile, subject: SpaceAnswerSubject): string {
  const setback = formatFeetInches(profile.unitToBall.mm);
  switch (profile.placement) {
    case "behind_ball":
      return `The ${subject.name} sits on the floor about ${setback} behind the ball, so room depth matters more than width.`;
    case "overhead":
      return `The ${subject.name} mounts on the ceiling above the hitting area, so the floor stays clear but the ceiling has to suit the mount.`;
    case "side_of_ball":
      return `The ${subject.name} sits on the floor beside the ball, facing the golfer, so it adds no depth behind you but needs floor space on the golfer's side.`;
  }
}

function basisSentence(profile: LaunchMonitorSpaceProfile, subject: SpaceAnswerSubject): string {
  if (profile.officialFigureCount === 0) {
    return `${subject.brandName} does not publish room dimensions, so these figures are GolfSimWiki estimates.`;
  }
  const count = profile.officialFigureCount;
  if (count === 5) {
    return `All five key figures come from ${subject.brandName}.`;
  }
  const word = countWord(count);
  const capitalized = `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  const verb = count === 1 ? "comes" : "come";
  return `${capitalized} of the five key figures ${verb} from ${subject.brandName}; the rest are GolfSimWiki estimates.`;
}

/** Answer-first summary for a model's space requirements page. */
export function buildSpaceAnswer(
  profile: LaunchMonitorSpaceProfile,
  matrix: LaunchMonitorRoomFitMatrix,
  subject: SpaceAnswerSubject,
  rooms: readonly ReferenceRoom[] = REFERENCE_ROOMS,
): string {
  const lead = `The ${subject.name} needs a room about ${formatDualLength(profile.planningDepthMm)} deep, ${formatDualLength(profile.roomWidth.mm)} wide and ${formatDualLength(planningCeilingMm(profile))} high for a ${golfer} golfer.`;
  const smallest = matrix.smallestFittingRoomId !== null ? findRoom(matrix.smallestFittingRoomId, rooms) : undefined;
  const roomSentence =
    smallest !== undefined
      ? `Of the ${countWord(rooms.length)} common rooms we check, the smallest that takes a full driver swing is ${withIndefiniteArticle(describeRoom(smallest))}.`
      : `None of the ${countWord(rooms.length)} common rooms we check takes a full driver swing without a conflict.`;
  return [lead, placementSentence(profile, subject), basisSentence(profile, subject), roomSentence].join(" ");
}

function cellVerdictPhrase(cell: RoomFitCell | undefined): string {
  if (cell === undefined) {
    return "not checked";
  }
  if (cell.verdict === "fits") {
    return "fits with a full driver swing";
  }
  const reason = cell.reasons[0]?.replace(/\.$/, "") ?? "";
  const lead = cell.verdict === "tight" ? "works with limits" : "does not fit";
  return reason.length > 0 ? `${lead} — ${reason}` : lead;
}

/** Model-specific FAQ built from the same profile and matrix the page shows. */
export function buildSpaceFaq(
  profile: LaunchMonitorSpaceProfile,
  matrix: LaunchMonitorRoomFitMatrix,
  subject: SpaceAnswerSubject,
  rooms: readonly ReferenceRoom[] = REFERENCE_ROOMS,
): EditorialQuestion[] {
  const faq: EditorialQuestion[] = [];

  const swingNote =
    profile.ceiling.mm < GOLFER_DRIVER_ROOM_CEILING_MM
      ? ` A ${golfer} golfer on a 1.5 in mat needs about ${formatDualLength(GOLFER_DRIVER_ROOM_CEILING_MM)} to swing a driver, so plan on the higher figure.`
      : "";
  const ceilingAnswer =
    profile.ceiling.basis === "official"
      ? `${subject.brandName} lists ${formatDualLength(profile.ceiling.mm)} as the minimum ceiling height.${swingNote}`
      : `${subject.brandName} does not publish one. The ceiling only has to clear your swing: about ${formatDualLength(profile.ceiling.mm)} for a ${golfer} golfer on a 1.5 in mat, more for taller players.`;
  faq.push({ question: `What ceiling height does the ${subject.name} need?`, answer: ceilingAnswer });

  const setback = formatDualLength(profile.unitToBall.mm);
  const setbackSource = profile.unitToBall.basis === "official" ? `per ${subject.brandName}` : "by our estimate";
  const positionAnswer =
    profile.placement === "behind_ball"
      ? `About ${setback} behind the ball (${setbackSource}), on the target line.`
      : profile.placement === "overhead"
        ? `On the ceiling, about ${setback} from the ball (${setbackSource}).`
        : `On the floor beside the ball, about ${setback} to the side (${setbackSource}), facing the golfer.`;
  faq.push({ question: `Where does the ${subject.name} go relative to the ball?`, answer: positionAnswer });

  const jackshaftRoom = findRoom("single-garage-jackshaft", rooms);
  const jackshaft = matrix.cells.find((cell) => cell.roomId === "single-garage-jackshaft");
  const opener = matrix.cells.find((cell) => cell.roomId === "single-garage-opener");
  if (jackshaftRoom !== undefined) {
    faq.push({
      question: `Does the ${subject.name} fit in a one-car garage?`,
      answer: `Our standard one-car garage is ${formatDualRoomSize(jackshaftRoom.room.widthMm, jackshaftRoom.room.depthMm, jackshaftRoom.room.ceilingMm)}. With a wall-mounted opener it ${cellVerdictPhrase(jackshaft)}. With a center-mounted opener over the swing it ${cellVerdictPhrase(opener)}.`,
    });
  }

  if (profile.bothHandsSeamless !== null) {
    faq.push({
      question: `Does the ${subject.name} work for left-handed golfers?`,
      answer: profile.bothHandsSeamless
        ? "Yes, from the same position, so left- and right-handed golfers can share the room without moving it."
        : "Yes, but it has to move to the other side of the ball, so the room needs floor space on both sides when both hands share it.",
    });
  }

  return faq;
}
