"use client";

import { useUnitSystem } from "@/lib/unit-context";
import { cn } from "@/lib/utils";

export interface UnitToggleProps {
  readonly className?: string | undefined;
}

export function UnitToggle({ className }: UnitToggleProps) {
  const { unitSystem, setUnitSystem } = useUnitSystem();

  return (
    <div
      role="group"
      aria-label="Measurement unit system"
      className={cn(
        "inline-flex h-9 shrink-0 items-center rounded-full border border-input bg-secondary p-0.5 text-xs tabular-nums select-none",
        className,
      )}
    >
      <button
        type="button"
        aria-pressed={unitSystem === "imperial"}
        onClick={() => setUnitSystem("imperial")}
        className={cn(
          "inline-flex h-[30px] items-center justify-center rounded-full px-3 transition-all duration-150",
          unitSystem === "imperial"
            ? "bg-card font-semibold text-foreground shadow-pill"
            : "font-medium text-muted-foreground hover:text-foreground",
        )}
      >
        ft / in
      </button>
      <button
        type="button"
        aria-pressed={unitSystem === "metric"}
        onClick={() => setUnitSystem("metric")}
        className={cn(
          "inline-flex h-[30px] items-center justify-center rounded-full px-3 transition-all duration-150",
          unitSystem === "metric"
            ? "bg-card font-semibold text-foreground shadow-pill"
            : "font-medium text-muted-foreground hover:text-foreground",
        )}
      >
        m / cm
      </button>
    </div>
  );
}
