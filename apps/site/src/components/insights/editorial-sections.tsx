import type { EditorialSection } from "@golfsim/catalog";
import { ContentSection } from "./content-section";

/** Hand-written explainer sections; text arrives with editorial tokens already resolved. */
export function EditorialSections({ sections }: { readonly sections: readonly EditorialSection[] }) {
  return (
    <div className="flex flex-col gap-8">
      {sections.map((section, index) => (
        <ContentSection key={section.heading} id={`section-${String(index + 1)}`} heading={section.heading}>
          <div className="flex max-w-3xl flex-col gap-3">
            {section.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 48)} className="text-[15px] leading-[26px] text-foreground">
                {paragraph}
              </p>
            ))}
          </div>
        </ContentSection>
      ))}
    </div>
  );
}
