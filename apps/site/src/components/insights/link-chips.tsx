import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";

export interface LinkChip {
  readonly href: string;
  readonly label: string;
}

/** Row of internal links between related content pages. */
export function LinkChips({ links }: { readonly links: readonly LinkChip[] }) {
  if (links.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className="inline-flex max-w-full items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-foreground"
        >
          <span className="truncate">{link.label}</span>
          <ArrowRightIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
