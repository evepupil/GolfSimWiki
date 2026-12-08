import { useId } from "react";
import { AlertTriangle, Check, XCircle } from "lucide-react";
import type { UnitSystem } from "@golfsim/catalog";
import type { SceneLegendItem } from "../scene";

export interface BlueprintLegendProps {
  readonly items: readonly SceneLegendItem[];
  readonly unitSystem: UnitSystem;
}

export function BlueprintLegend({ items, unitSystem }: BlueprintLegendProps) {
  const uid = useId().replace(/:/g, "");
  const dangerPatternId = `legend-danger-${uid}`;

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs leading-4 text-muted-foreground">
      {items.map((item) => (
        <span key={item.id} className="inline-flex items-center gap-1.5">
          {item.icon === "check" && <Check className="size-3.5 text-status-safe-fg" aria-hidden="true" />}
          {item.icon === "warn" && <AlertTriangle className="size-3.5 text-status-warn-fg" aria-hidden="true" />}
          {item.icon === "danger" && <XCircle className="size-3.5 text-status-danger-fg" aria-hidden="true" />}

          {item.swatchKind === "safe-line" && (
            <span className="inline-block h-0.5 w-4 bg-status-safe-stroke" aria-hidden="true" />
          )}
          {item.swatchKind === "warn-dash" && (
            <span className="inline-block w-4 border-t-2 border-dashed border-status-warn-stroke" aria-hidden="true" />
          )}
          {item.swatchKind === "danger-hatch" && (
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className="shrink-0">
              <defs>
                <pattern
                  id={dangerPatternId}
                  width="6"
                  height="6"
                  patternUnits="userSpaceOnUse"
                  patternTransform="rotate(45)"
                >
                  <rect width="6" height="6" fill="var(--status-danger-bg)" fillOpacity="0.55" />
                  <line x1="0" y1="0" x2="0" y2="6" stroke="var(--status-danger-stroke)" strokeWidth="1.5" />
                </pattern>
              </defs>
              <rect
                x="1"
                y="1"
                width="12"
                height="12"
                fill={`url(#${dangerPatternId})`}
                stroke="var(--status-danger-stroke)"
                strokeWidth="1.25"
              />
            </svg>
          )}
          {item.swatchKind === "optics-cone" && (
            <span
              className="inline-block size-3 rounded-xs border border-optics-stroke bg-optics-bg"
              aria-hidden="true"
            />
          )}
          {item.swatchKind === "wedge-dash" && (
            <span className="inline-block w-4 border-t-2 border-dashed border-brand" aria-hidden="true" />
          )}

          <span>{item.label}</span>
        </span>
      ))}
      <span className="ml-auto text-[11px] leading-[14px] tabular-nums">
        Grid: {unitSystem === "metric" ? "0.5 m" : "1 ft"}
      </span>
    </div>
  );
}
