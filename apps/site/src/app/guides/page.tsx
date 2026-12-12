import Link from "next/link";
import { ArrowRightIcon, ChevronRightIcon } from "lucide-react";
import { getAllCategories, getGuides, getHubs } from "@/lib/catalog-data";
import { getHubHref } from "@/lib/content-links";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, buildItemListJsonLd, buildPageMetadata } from "@/lib/seo";

const GUIDES_INDEX_DESCRIPTION =
  "Golf simulator room planning: ceiling height, room size, garage fit and projector distance, plus data-filtered guides for low ceilings, narrow garages and no-subscription launch monitors.";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Room & Buying Guides",
  description: GUIDES_INDEX_DESCRIPTION,
  canonicalPath: "/guides/",
});

export default function GuidesIndexPage() {
  const guides = getGuides();
  const hubs = getHubs();
  const categories = getAllCategories();
  const catById = new Map(categories.map((c) => [c.id, c]));

  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Guides", path: "/guides/" },
    ]),
    buildItemListJsonLd({
      name: "Golf Simulator Room & Ownership Buying Guides",
      description: GUIDES_INDEX_DESCRIPTION,
      items: [
        ...hubs.map((hub) => ({ name: hub.title, path: getHubHref(hub) })),
        ...guides.map((guide) => ({ name: guide.title, path: `/guides/${guide.slug}/` })),
      ],
    }),
  ];

  return (
    <main className="mx-auto w-full max-w-[1280px] px-5 py-6 sm:px-6 sm:py-8">
      <JsonLd data={structuredData} />
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/" className="hover:text-foreground">
          Home
        </Link>
        <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="font-medium text-foreground">Guides</span>
      </nav>

      <header className="mb-6 flex flex-col gap-1.5">
        <h1 className="font-heading text-[28px] leading-[34px] font-bold text-foreground">
          Room &amp; Ownership Buying Guides
        </h1>
        <p className="max-w-2xl text-sm leading-5 text-muted-foreground">
          Every guide below filters verified manufacturer specifications directly—no paid placements or subjective
          rankings.
        </p>
      </header>

      {hubs.length > 0 && (
        <section aria-labelledby="room-planning-heading" className="mb-8 flex flex-col gap-3">
          <h2 id="room-planning-heading" className="font-heading text-xl leading-7 font-semibold text-foreground">
            Room planning
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {hubs.map((hub) => (
              <Link
                key={hub.slug}
                href={getHubHref(hub)}
                className="group flex flex-col gap-2 rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/40"
              >
                <h3 className="font-heading text-base leading-6 font-semibold text-foreground group-hover:underline">
                  {hub.title}
                </h3>
                <p className="line-clamp-3 text-sm leading-5 text-muted-foreground">{hub.description}</p>
              </Link>
            ))}
          </div>
        </section>
      )}

      <h2 className="mb-3 font-heading text-xl leading-7 font-semibold text-foreground">Buying guides</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {guides.map((guide) => {
          const cat = catById.get(guide.category);
          return (
            <Link
              key={guide.slug}
              href={`/guides/${guide.slug}/`}
              className="group flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-5 transition-colors hover:border-foreground/40"
            >
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  <CategoryIcon category={guide.category} className="size-3.5 text-brand" />
                  <span>{cat?.pluralName ?? guide.category}</span>
                </div>
                <h3 className="font-heading text-lg leading-6 font-semibold text-foreground group-hover:underline">
                  {guide.title}
                </h3>
                <p className="text-sm leading-5 text-muted-foreground">{guide.description}</p>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-xs font-medium text-foreground">
                <span>View verified matching models</span>
                <ArrowRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
              </div>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
