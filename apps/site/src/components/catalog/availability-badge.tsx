import { CheckCircle2Icon, ClockIcon, ArchiveIcon } from "lucide-react";
import type { AvailabilityStatus } from "@golfsim/catalog";
import { Badge } from "@/components/ui/badge";

export interface AvailabilityBadgeProps {
  readonly availability: AvailabilityStatus;
  readonly className?: string | undefined;
}

export function AvailabilityBadge({ availability, className }: AvailabilityBadgeProps) {
  switch (availability) {
    case "current":
      return (
        <Badge variant="safe" className={className}>
          <CheckCircle2Icon aria-hidden="true" />
          In Production
        </Badge>
      );
    case "upcoming":
      return (
        <Badge variant="optics" className={className}>
          <ClockIcon aria-hidden="true" />
          Upcoming
        </Badge>
      );
    case "discontinued":
      return (
        <Badge variant="muted" className={className}>
          <ArchiveIcon aria-hidden="true" />
          Discontinued
        </Badge>
      );
  }
}
