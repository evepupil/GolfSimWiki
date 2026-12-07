import Link from "next/link";
import { ArrowRightIcon } from "lucide-react";
import type { FaqEntry } from "@/lib/seo";

export interface ToolReferenceLink {
  readonly href: string;
  readonly label: string;
}

export interface ToolMethodologySectionProps {
  readonly heading: string;
  readonly intro: string;
  readonly highlights: readonly {
    readonly title: string;
    readonly detail: string;
  }[];
  readonly faqs: readonly FaqEntry[];
  readonly links?: readonly ToolReferenceLink[];
  readonly maxWidthClass?: string;
}

export function ToolMethodologySection({
  heading,
  intro,
  highlights,
  faqs,
  links = [],
  maxWidthClass = "max-w-[1280px]",
}: ToolMethodologySectionProps) {
  return (
    <section
      aria-labelledby="tool-methodology-heading"
      className={`mx-auto w-full ${maxWidthClass} px-5 pt-4 pb-10 sm:px-6`}
    >
      <div className="flex flex-col gap-8 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <div className="flex flex-col gap-2">
          <h2 id="tool-methodology-heading" className="font-heading text-xl leading-7 font-semibold text-foreground">
            {heading}
          </h2>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{intro}</p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {highlights.map((item) => (
            <div
              key={item.title}
              className="flex flex-col gap-1.5 rounded-xl border border-border bg-background/60 p-4"
            >
              <h3 className="text-sm font-semibold text-foreground">{item.title}</h3>
              <p className="text-xs leading-5 text-muted-foreground">{item.detail}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-6">
          <h3 className="font-heading text-base font-semibold text-foreground">Frequently Asked Questions</h3>
          <dl className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {faqs.map((faq) => (
              <div
                key={faq.question}
                className="flex flex-col gap-1.5 rounded-xl border border-border bg-background/40 p-4"
              >
                <dt className="text-sm font-semibold text-foreground">{faq.question}</dt>
                <dd className="text-xs leading-5 text-muted-foreground">{faq.answer}</dd>
              </div>
            ))}
          </dl>
        </div>

        {links.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-5">
            {links.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-foreground"
              >
                <span>{item.label}</span>
                <ArrowRightIcon className="size-3 text-muted-foreground" aria-hidden="true" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
