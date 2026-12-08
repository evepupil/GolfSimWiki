import { Suspense } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { CalculatorWorkbench } from "@/features/calculator/calculator-workbench";
import { JsonLd } from "@/components/seo/json-ld";
import { ToolMethodologySection } from "@/components/seo/tool-methodology-section";
import {
  buildBreadcrumbJsonLd,
  buildFaqJsonLd,
  buildPageMetadata,
  buildWebApplicationJsonLd,
  type FaqEntry,
} from "@/lib/seo";

const CALCULATOR_DESCRIPTION =
  "Interactive 2D top-view and side-view golf simulator room planner. Check driver ceiling clearance after mat thickness, 10-foot narrow-garage hitting offset, overhead opener collisions, and shadow-free projector throw distances.";

export const metadata = buildPageMetadata({
  title: "Golf Simulator Room & Projector Throw Calculator",
  description: CALCULATOR_DESCRIPTION,
  canonicalPath: "/calculator/",
});

const CALCULATOR_FAQS: readonly FaqEntry[] = [
  {
    question: "What ceiling height do I need to swing a driver indoors?",
    answer:
      'Most average-height golfers (5\' 10" to 6\' 0") need at least 9\' 0" to 9\' 6" of net ceiling clearance after subtracting hitting mat thickness (1" to 1.75"). Taller players or steep swing planes generally require 9\' 6" to 10\' 0" to swing a full driver comfortably.',
  },
  {
    question: "Can a golf simulator fit in a 10-foot-wide single-car garage?",
    answer:
      "Yes, with off-center hitting offset. In a 10-foot bay, a right-handed golfer shifts the ball 12 to 24 inches right of center to protect the trail-side wall, pairing a side-floor camera launch monitor with software that supports horizontal center-line offset.",
  },
  {
    question: "How far behind an impact screen do I need from the wall?",
    answer:
      "Leave at least 12 to 16 inches of empty air buffer behind the impact screen so high-speed shots absorb safely without rebounding off drywall or concrete studs.",
  },
  {
    question: "How do I prevent my body from casting a shadow on the simulator screen?",
    answer:
      "Mount a short-throw projector (typically 0.49:1 to 0.75:1 throw ratio) slightly ahead of or above the golfer's swing arc so the lower light cone clears the player's head and shoulder line before reaching the hitting area.",
  },
];

function CalculatorLoadingFallback() {
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-5 py-4 sm:px-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="h-[640px] rounded-2xl border border-border bg-card" />
        <div className="h-[520px] rounded-2xl border border-border bg-card" />
      </div>
    </div>
  );
}

export default function CalculatorPage() {
  const structuredData = [
    buildBreadcrumbJsonLd([
      { name: "Home", path: "/" },
      { name: "Space & Optics Calculator", path: "/calculator/" },
    ]),
    buildWebApplicationJsonLd({
      name: "GolfSimWiki Space, Swing Offset & Projector Throw Calculator",
      description: CALCULATOR_DESCRIPTION,
      path: "/calculator/",
      featureList: [
        "Millimeter-accurate top-view and side-view 2D engineering blueprints",
        "Driver ceiling clearance accounting for hitting mat thickness",
        "Narrow single-car garage lateral hitting offset calculation",
        "Overhead garage door opener and low beam collision checks",
        "Short-throw projector throw-distance and body-shadow zone modeling",
      ],
    }),
    buildFaqJsonLd(CALCULATOR_FAQS),
  ];

  return (
    <main>
      <JsonLd data={structuredData} />

      <div className="mx-auto w-full max-w-[1280px] px-5 pt-4 sm:px-6 lg:pt-8">
        <nav aria-label="Breadcrumb" className="mb-1.5 flex items-center gap-1.5 text-xs text-muted-foreground lg:mb-3">
          <Link href="/" className="hover:text-foreground">
            Home
          </Link>
          <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="font-medium text-foreground">Space &amp; Optics Calculator</span>
        </nav>

        <header className="flex flex-col gap-1">
          <h1 className="font-heading text-[22px] leading-[28px] font-bold text-foreground sm:text-[26px] sm:leading-[32px] lg:text-[28px] lg:leading-[34px]">
            Golf Simulator Space &amp; Optics Planner
          </h1>
          <p className="hidden max-w-3xl text-sm leading-5 text-muted-foreground lg:block">
            Enter your garage or basement dimensions to verify driver ceiling clearance, narrow-bay hitting offset,
            overhead obstacles, and shadow-free projector throw ranges.
          </p>
        </header>
      </div>

      <Suspense fallback={<CalculatorLoadingFallback />}>
        <CalculatorWorkbench />
      </Suspense>

      <ToolMethodologySection
        heading="How the Millimeter Garage & Optics Engine Works"
        intro="Every clearance check runs in exact integer millimeters before converting to ft/in or m/cm, catching the real-world physical conflicts empty-box planners miss."
        highlights={[
          {
            title: "Mat-Adjusted Ceiling & Swing Arc",
            detail:
              "Subtracts your hitting mat height directly from ceiling clearance and models driver height based on golfer stature and handedness.",
          },
          {
            title: "Narrow-Bay Lateral Hitting Offset",
            detail:
              "Automatically calculates left/right ball offset for 9–11 ft single-car bays and flags whether left- and right-handed players can share the room.",
          },
          {
            title: "Enclosure Frame & Projector Cone",
            detail:
              "Separates outer enclosure frame depth plus rear bounce-back buffer from viewable screen size, then checks throw ratio and human shadow clearance.",
          },
        ]}
        faqs={CALCULATOR_FAQS}
        links={[
          { href: "/builder/", label: "Open 6-Slot Sim Builder" },
          { href: "/guides/9ft-low-ceiling-launch-monitors/", label: "9-Foot Ceiling Launch Monitors" },
          { href: "/guides/10ft-narrow-garage-side-launch-monitors/", label: "10-Foot Narrow Garage Picks" },
          { href: "/guides/4k-short-throw-golf-sim-projectors/", label: "4K Short-Throw Projectors" },
        ]}
      />
    </main>
  );
}
