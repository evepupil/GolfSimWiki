import type { PairVerdict } from "@golfsim/sim-core";
import { Badge } from "@/components/ui/badge";

/** "Which to pick" verdicts for a head-to-head page, one card per scenario. */
export function PairVerdictList({
  verdicts,
  nameBySlug,
}: {
  readonly verdicts: readonly PairVerdict[];
  readonly nameBySlug: ReadonlyMap<string, string>;
}) {
  if (verdicts.length === 0) {
    return null;
  }
  return (
    <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {verdicts.map((verdict) => {
        const winner = verdict.winnerSlug !== null ? nameBySlug.get(verdict.winnerSlug) : undefined;
        return (
          <li key={verdict.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] leading-[22px] font-semibold text-foreground">{verdict.scenario}</h3>
              {winner !== undefined ? (
                <Badge variant="safe" className="max-w-full">
                  <span className="truncate">{winner}</span>
                </Badge>
              ) : (
                <Badge variant="muted">Tie</Badge>
              )}
            </div>
            <p className="text-sm leading-6 break-words text-muted-foreground">{verdict.summary}</p>
          </li>
        );
      })}
    </ul>
  );
}
