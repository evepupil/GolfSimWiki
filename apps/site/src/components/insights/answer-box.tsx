import type * as React from "react";

/** Answer-first summary shown right under the H1 of content pages. */
export function AnswerBox({ children }: { readonly children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border border-l-4 border-l-brand bg-card p-5">
      <p className="max-w-4xl text-base leading-[26px] text-foreground">{children}</p>
    </div>
  );
}
