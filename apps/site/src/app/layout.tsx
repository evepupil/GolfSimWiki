import type { ReactNode } from "react";

export const metadata = {
  title: "GolfSimWiki — Indoor Golf Hardware Comparison & Space Calculator",
  description: "Neutral indoor golf simulator hardware specs, 3-year true cost breakdown, and room geometry planner.",
};

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
