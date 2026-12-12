import { AlertTriangleIcon, CheckIcon, XCircleIcon } from "lucide-react";
import type { RoomFitVerdict } from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";

const VERDICT_LABELS: Readonly<Record<RoomFitVerdict, string>> = {
  fits: "Fits",
  tight: "Tight",
  no: "No",
};

/** Three-state room verdict, color plus icon so it reads without color. */
export function VerdictBadge({ verdict }: { readonly verdict: RoomFitVerdict }) {
  if (verdict === "fits") {
    return (
      <Badge variant="safe">
        <CheckIcon aria-hidden="true" />
        {VERDICT_LABELS.fits}
      </Badge>
    );
  }
  if (verdict === "tight") {
    return (
      <Badge variant="warn">
        <AlertTriangleIcon aria-hidden="true" />
        {VERDICT_LABELS.tight}
      </Badge>
    );
  }
  return (
    <Badge variant="danger">
      <XCircleIcon aria-hidden="true" />
      {VERDICT_LABELS.no}
    </Badge>
  );
}
