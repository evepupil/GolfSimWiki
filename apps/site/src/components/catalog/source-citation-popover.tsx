"use client";

import { AlertTriangleIcon, ExternalLinkIcon } from "lucide-react";
import type { SourceCitation, SourceKind } from "@golfsim/catalog";
import { extractDomainLabel, isValidHttpsUrl } from "@/components/catalog/safe-outbound-links";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const SOURCE_KIND_LABELS: Readonly<Record<SourceKind, string>> = {
  official: "Official Spec",
  manual: "User Manual",
  retailer: "Authorized Retailer",
  review: "Independent Review",
};

export interface SourceCitationPopoverProps {
  readonly sources: readonly SourceCitation[];
  readonly indexLabel?: string | number | undefined;
  readonly title?: string | undefined;
  readonly rawText?: string | undefined;
  readonly conflictNote?: string | undefined;
  readonly isConflict?: boolean | undefined;
  readonly className?: string | undefined;
}

export function SourceCitationPopover({
  sources,
  indexLabel,
  title,
  rawText,
  conflictNote,
  isConflict = false,
  className,
}: SourceCitationPopoverProps) {
  if (sources.length === 0 && conflictNote === undefined) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        {isConflict ? (
          <button
            type="button"
            aria-label={`View conflicting official sources${title !== undefined ? ` for ${title}` : ""}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-dashed border-status-warn-stroke/65 bg-status-warn-bg px-2 py-0.5 text-xs leading-4 font-medium text-status-warn-fg transition-colors hover:bg-foreground hover:text-background",
              className,
            )}
          >
            <AlertTriangleIcon className="size-3 shrink-0" aria-hidden="true" />
            <span>Conflicting official specs</span>
          </button>
        ) : (
          <button
            type="button"
            aria-label={`View verified source${title !== undefined ? ` for ${title}` : ""}`}
            className={cn(
              "inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-secondary px-1.5 text-[11px] leading-4 font-medium text-muted-foreground tabular-nums transition-colors hover:bg-foreground hover:text-background data-[state=open]:bg-foreground data-[state=open]:text-background",
              className,
            )}
          >
            {indexLabel !== undefined ? String(indexLabel) : "ref"}
          </button>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-2.5 p-3">
        <PopoverHeader>
          <PopoverTitle className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            {isConflict ? "Conflicting Official Figures" : (title ?? "Verified Specification Source")}
          </PopoverTitle>
        </PopoverHeader>

        {conflictNote !== undefined && conflictNote.trim().length > 0 && (
          <p className="rounded-md border border-dashed border-status-warn-stroke/50 bg-status-warn-bg px-2.5 py-1.5 text-xs leading-4 text-status-warn-fg">
            {conflictNote}
          </p>
        )}

        {rawText !== undefined && rawText.trim().length > 0 && (
          <div className="rounded-md bg-secondary/70 px-2.5 py-1.5 text-xs text-foreground">
            <span className="text-muted-foreground">Recorded text: </span>
            <span className="font-medium">&ldquo;{rawText}&rdquo;</span>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {sources.map((citation, idx) => {
            const domain = extractDomainLabel(citation.url);
            const dateText = citation.checkedAt.slice(0, 10);
            const hasSafeHttps = isValidHttpsUrl(citation.url);

            return (
              <div
                key={`${citation.url}-${String(idx)}`}
                className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={citation.kind === "official" || citation.kind === "manual" ? "safe" : "secondary"}>
                    {SOURCE_KIND_LABELS[citation.kind]}
                  </Badge>
                  <span className="text-[11px] text-muted-foreground tabular-nums">Verified {dateText}</span>
                </div>
                {citation.excerpt !== undefined && citation.excerpt.trim().length > 0 && (
                  <p className="line-clamp-3 text-xs leading-4 text-muted-foreground">
                    &ldquo;{citation.excerpt}&rdquo;
                  </p>
                )}
                {hasSafeHttps ? (
                  <a
                    href={citation.url.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-between gap-1.5 font-medium text-foreground underline-offset-3 hover:underline"
                  >
                    <span className="truncate">{domain}</span>
                    <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="truncate font-medium text-muted-foreground">{domain}</span>
                )}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
