import type * as React from "react";

/** Titled block on content pages; the id doubles as the anchor target. */
export function ContentSection({
  id,
  heading,
  children,
}: {
  readonly id: string;
  readonly heading: string;
  readonly children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
      <h2 id={`${id}-heading`} className="font-heading text-xl leading-7 font-semibold text-foreground">
        {heading}
      </h2>
      {children}
    </section>
  );
}
