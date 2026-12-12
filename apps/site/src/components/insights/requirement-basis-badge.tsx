import type { RequirementBasis } from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";

/** Marks a figure as published by the manufacturer or estimated by GolfSimWiki's space model. */
export function RequirementBasisBadge({ basis }: { readonly basis: RequirementBasis }) {
  return basis === "official" ? (
    <Badge variant="measured">Official</Badge>
  ) : (
    <Badge variant="calculated">Estimate</Badge>
  );
}
