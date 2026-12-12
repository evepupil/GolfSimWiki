import type { GuideTopic, TopicHub } from "@golfsim/catalog";
import { HUB_RELATED_GUIDES } from "@/features/hubs/hub-related";

/** Hubs that list this guide as a next step, so guide and hub link both ways. */
export function findHubsForGuide(guide: GuideTopic, hubs: readonly TopicHub[]): readonly TopicHub[] {
  return hubs.filter((hub) => HUB_RELATED_GUIDES[hub.topic].includes(guide.slug));
}

/** Other guides, same category first, capped for the footer list. */
export function pickRelatedGuides(guide: GuideTopic, guides: readonly GuideTopic[], limit = 4): readonly GuideTopic[] {
  const others = guides.filter((item) => item.slug !== guide.slug);
  const sameCategory = others.filter((item) => item.category === guide.category);
  const rest = others.filter((item) => item.category !== guide.category);
  return [...sameCategory, ...rest].slice(0, limit);
}
