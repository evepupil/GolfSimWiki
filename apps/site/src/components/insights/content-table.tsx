import type * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Static data table used by content pages (hubs, space pages, guides).
 * Scrolls horizontally on narrow screens instead of squeezing columns.
 */
export function ContentTable({
  caption,
  children,
  className,
}: {
  readonly caption?: string | undefined;
  readonly children: React.ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border border-border bg-card", className)}>
      <table className="w-full min-w-[560px] border-collapse text-left text-sm leading-5 tabular-nums">
        {caption !== undefined && <caption className="sr-only">{caption}</caption>}
        {children}
      </table>
    </div>
  );
}

export function ContentTh({
  children,
  className,
  scope = "col",
}: {
  readonly children: React.ReactNode;
  readonly className?: string | undefined;
  readonly scope?: "col" | "row";
}) {
  return (
    <th
      scope={scope}
      className={cn(
        "border-b border-border px-4 py-3 align-top text-xs font-semibold tracking-wide text-muted-foreground uppercase",
        scope === "row" && "text-sm font-medium tracking-normal text-foreground normal-case",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function ContentTd({
  children,
  className,
}: {
  readonly children: React.ReactNode;
  readonly className?: string | undefined;
}) {
  return <td className={cn("border-b border-border px-4 py-3 align-top text-foreground", className)}>{children}</td>;
}
