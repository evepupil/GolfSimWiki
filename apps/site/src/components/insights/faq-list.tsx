import type { FaqEntry } from "@/lib/seo";
import { ContentSection } from "./content-section";

/** Visible FAQ block; pair it with buildFaqJsonLd on the same entries. */
export function FaqList({
  faqs,
  heading = "Frequently Asked Questions",
}: {
  readonly faqs: readonly FaqEntry[];
  readonly heading?: string;
}) {
  if (faqs.length === 0) {
    return null;
  }
  return (
    <ContentSection id="faq" heading={heading}>
      <dl className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {faqs.map((faq) => (
          <div key={faq.question} className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4">
            <dt className="text-[15px] leading-[22px] font-semibold text-foreground">{faq.question}</dt>
            <dd className="text-sm leading-6 break-words text-muted-foreground">{faq.answer}</dd>
          </div>
        ))}
      </dl>
    </ContentSection>
  );
}
