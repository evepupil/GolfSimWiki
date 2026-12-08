import { Suspense } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { BuilderWorkbench } from "@/features/builder/builder-workbench";
import { JsonLd } from "@/components/seo/json-ld";
import { ToolMethodologySection } from "@/components/seo/tool-methodology-section";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildPageMetadata,
  buildWebApplicationJsonLd,
  type FaqEntry,
} from "@/lib/seo";

const BUILDER_DESCRIPTION =
  "Configure a 6-part indoor golf simulator setup with live physical clearance checks, narrow-room offset compatibility, projector shadow audit, mandatory GSPro unlock fees, and PNG blueprint export.";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Rig Builder & 3-Year Cost Checker",
  description: BUILDER_DESCRIPTION,
  canonicalPath: "/builder/",
});

const BUILDER_FAQS: readonly FaqEntry[] = [
  {
    question: "What is included in GolfSimWiki's 3-Year True Cost (3-Year TCO)?",
    answer:
      "3-Year True Cost adds upfront hardware MSRP, any one-time feature unlock fees, mandatory hardware vendor subscriptions required to connect third-party software (such as Foresight+ Gold or Uneekor Pro Package), and three years of course software licensing.",
  },
  {
    question: "What does the 5-point compatibility audit verify?",
    answer:
      "It checks (1) mat-adjusted ceiling, width, and depth clearance, (2) narrow-bay hitting offset compatibility with your launch monitor and software, (3) official software connector and unlock fee requirements, (4) enclosure outer frame vs. projector throw and shadow geometry, and (5) Year-1 vs. 3-Year total ownership budget.",
  },
  {
    question: "Do I need an account to save or share my simulator build?",
    answer:
      "No. Your room dimensions and all six hardware slots are encoded directly in the shareable URL. You can also download a 1600x1000 PNG blueprint card or copy a Reddit-ready Markdown table in one click.",
  },
  {
    question: "Does the builder include gaming PC hardware in the total price?",
    answer:
      "PC hardware is excluded from the 3-Year hardware total because many builders repurpose an existing GPU or run iPad-native software, though minimum and 4K GPU tiers are listed on every simulator software spec page.",
  },
];

function BuilderLoadingFallback() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-4 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="h-[560px] rounded-2xl border border-border bg-card" />
        <div className="h-[620px] rounded-2xl border border-border bg-card" />
      </div>
    </div>
  );
}

export default function BuilderPage() {
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Sim Rig Builder", path: "/builder/" },
    ]),
    buildWebApplicationJsonLd({
      name: "GolfSimWiki 6-Slot Sim Rig Builder & 3-Year TCO Audit",
      description: BUILDER_DESCRIPTION,
      path: "/builder/",
      featureList: [
        "Cross-brand 6-slot indoor golf simulator build configurator",
        "5-point physical room, hitting offset, optics, and software compatibility audit",
        "Year-1 upfront vs. 3-Year subscription-inclusive Total Cost of Ownership ledger",
        "Account-free URL build sharing, 1600x1000 PNG blueprint card, and Reddit Markdown export",
      ],
    }),
    buildFaqJsonLd(BUILDER_FAQS),
  ];

  return (
    <main>
      <JsonLd data={structuredData} />

      <div className="mx-auto w-full max-w-[1280px] px-5 pt-6 sm:px-6 lg:pt-8">
        <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium text-foreground">Sim Rig Builder</span>
        </nav>

        <header className="flex flex-col gap-1">
          <h1 className="font-heading text-[24px] leading-[30px] font-bold text-foreground sm:text-[28px] sm:leading-[34px]">
            Golf Simulator Rig Builder &amp; 3-Year TCO Audit
          </h1>
          <p className="max-w-3xl text-sm leading-5 text-muted-foreground">
            Mix and match launch monitors, enclosures, short-throw projectors, mats, software, and space upgrades with
            live 5-point compatibility checks and transparent 3-year subscription math.
          </p>
        </header>
      </div>

      <Suspense fallback={<BuilderLoadingFallback />}>
        <BuilderWorkbench />
      </Suspense>

      <ToolMethodologySection
        heading="Why Audit Cross-Category Fit & 3-Year Subscriptions Together"
        intro="Sticker prices rarely show the real cost of a home bay. Pairing hardware slots with your bound room dimensions exposes hidden connector tiers and spatial conflicts before you order."
        highlights={[
          {
            title: "True 3-Year Subscription Ledger",
            detail:
              "Itemizes upfront MSRP alongside mandatory vendor unlock tiers (such as GSPro connectors) and Years 2–3 software renewals.",
          },
          {
            title: "Live 5-Point Conflict Detection",
            detail:
              "Flags radar depth shortfalls, mat-induced ceiling losses, projector throw mismatches, and unsupported software pairings immediately.",
          },
          {
            title: "One-Click Community Blueprints",
            detail:
              "Export a high-resolution 2D layout PNG or formatted Markdown build table to get feedback on r/Golfsimulator or forums.",
          },
        ]}
        faqs={BUILDER_FAQS}
        links={[
          { href: "/calculator/", label: "Open 2D Space Calculator" },
          { href: "/guides/no-subscription-launch-monitors/", label: "Zero-Subscription Launch Monitors" },
          { href: "/guides/gspro-native-compatible-launch-monitors/", label: "GSPro Native Monitors" },
          { href: "/vs/", label: "Head-to-Head Hardware Matchups" },
        ]}
      />
    </main>
  );
}
