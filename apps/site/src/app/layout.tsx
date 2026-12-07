import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { UnitProvider } from "@/lib/unit-context";
import { SiteFooter } from "@/components/shell/site-footer";
import { SiteHeader } from "@/components/shell/site-header";
import { CompareFloatingBar } from "@/features/compare/compare-floating-bar";
import { TooltipProvider } from "@/components/ui/tooltip";

export const metadata: Metadata = {
  metadataBase: new URL("https://golfsimwiki.com"),
  title: {
    default: "GolfSimWiki — Indoor Golf Hardware Specs, 3-Year True Cost & Room Calculator",
    template: "%s | GolfSimWiki",
  },
  description:
    "Citation-backed indoor golf simulator hardware encyclopedia, millimeter-accurate garage swing & projector optics calculator, and 3-year Total Cost of Ownership builder.",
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
      </body>
    </html>
  );
}
