import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { UnitProvider } from "@/lib/unit-context";
import { SiteFooter } from "@/components/shell/site-footer";
import { SiteHeader } from "@/components/shell/site-header";
import { CompareFloatingBar } from "@/features/compare/compare-floating-bar";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_WIDTH,
  SITE_NAME,
  SITE_ORIGIN,
} from "@/lib/seo";

const GOOGLE_SITE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim();
const BING_SITE_VERIFICATION = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION?.trim();
const CF_ANALYTICS_TOKEN = process.env.NEXT_PUBLIC_CF_ANALYTICS_TOKEN?.trim();

const DEFAULT_TITLE = "GolfSimWiki — Golf Simulator Specs, Room Calculator & 3-Yr Cost";
const DEFAULT_DESCRIPTION =
  "Citation-backed indoor golf simulator hardware encyclopedia, millimeter-accurate garage swing & projector optics calculator, and 3-year Total Cost of Ownership builder.";

const verification: Metadata["verification"] =
  GOOGLE_SITE_VERIFICATION || BING_SITE_VERIFICATION
    ? {
        ...(GOOGLE_SITE_VERIFICATION ? { google: GOOGLE_SITE_VERIFICATION } : {}),
        ...(BING_SITE_VERIFICATION ? { other: { "msvalidate.01": BING_SITE_VERIFICATION } } : {}),
      }
    : undefined;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  ...(verification !== undefined ? { verification } : {}),
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: SITE_NAME,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    url: `${SITE_ORIGIN}/`,
    images: [
      {
        url: `${SITE_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`,
        width: DEFAULT_OG_IMAGE_WIDTH,
        height: DEFAULT_OG_IMAGE_HEIGHT,
        alt: "GolfSimWiki — Indoor Golf Simulator Specs & 2D Garage Blueprint Planner",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [`${SITE_ORIGIN}${DEFAULT_OG_IMAGE_PATH}`],
  },
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground antialiased">
        <UnitProvider>
          <TooltipProvider>
            <SiteHeader />
            <div className="flex-1">{children}</div>
            <CompareFloatingBar />
            <SiteFooter />
          </TooltipProvider>
        </UnitProvider>
        {CF_ANALYTICS_TOKEN !== undefined && CF_ANALYTICS_TOKEN.length > 0 && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: CF_ANALYTICS_TOKEN })}
          />
        )}
      </body>
    </html>
  );
}
