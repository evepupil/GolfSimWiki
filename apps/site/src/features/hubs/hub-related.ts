import type { HubTopicId } from "@golfsim/catalog";

/** Scenario guides each hub points readers to next. */
export const HUB_RELATED_GUIDES: Readonly<Record<HubTopicId, readonly string[]>> = {
  "ceiling-height": [
    "8ft-ceiling-golf-simulator",
    "9ft-low-ceiling-launch-monitors",
    "10ft-ceiling-overhead-launch-monitors",
  ],
  "room-size": ["10ft-narrow-garage-side-launch-monitors", "9ft-low-ceiling-launch-monitors"],
  garage: ["10ft-narrow-garage-side-launch-monitors", "garage-overhead-opener-clearance-solutions"],
  "projector-distance": ["4k-short-throw-golf-sim-projectors", "1080p-short-throw-golf-sim-projectors"],
};
