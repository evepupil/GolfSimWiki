"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDownIcon, MenuIcon } from "lucide-react";
import { getAllCategories, getAllProducts } from "@/lib/catalog-data";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { getCategoryHref } from "@/components/catalog/catalog-links";
import { GlobalSearch } from "@/components/shell/global-search";
import { UnitToggle } from "@/components/shell/unit-toggle";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const pathname = usePathname();
  const categories = getAllCategories();
  const products = getAllProducts();
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  const countByCategory = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const product of products) {
      map.set(product.category, (map.get(product.category) ?? 0) + 1);
    }
    return map;
  }, [products]);

  const isHardwareRoute = categories.some(
    (cat) => pathname === `/${cat.routeSlug}` || pathname.startsWith(`/${cat.routeSlug}/`),
  );

  const navLinkClass = (active: boolean) =>
    cn(
      "inline-flex h-9 items-center rounded-full px-3.5 text-[15px] leading-[22px] transition-colors",
      active
        ? "bg-secondary font-semibold text-foreground"
        : "font-medium text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
    );

  return (
    <header className="sticky top-0 z-40 h-[72px] border-b border-border bg-card/95 backdrop-blur-md">
      <div className="mx-auto flex h-full w-full max-w-[1280px] items-center justify-between gap-3 px-5 sm:px-6">
        {/* Brand Logo */}
        <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg py-1">
          <span
            className="flex size-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-xs"
            aria-hidden="true"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="size-4.5"
            >
              <path d="M7 20V4" />
              <path d="M7 4l10 3.5L7 11" fill="currentColor" fillOpacity="0.25" />
              <ellipse cx="11" cy="20" rx="6" ry="1.8" />
            </svg>
          </span>
          <span className="font-heading text-[22px] leading-7 font-bold tracking-tight text-foreground">
            GolfSimWiki
          </span>
        </Link>

        {/* Primary Desktop Navigation (>=1024px) */}
        <nav aria-label="Primary navigation" className="hidden items-center gap-1 lg:flex">
          <Link href="/calculator/" className={navLinkClass(pathname.startsWith("/calculator"))}>
            Calculator
          </Link>
          <Link href="/builder/" className={navLinkClass(pathname.startsWith("/builder"))}>
            Sim Builder
          </Link>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn(navLinkClass(isHardwareRoute || pathname.startsWith("/brands")), "gap-1 outline-none")}
              >
                Hardware
                <ChevronDownIcon className="size-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" sideOffset={8} className="w-76 p-1.5">
              {categories.map((category) => {
                const count = countByCategory.get(category.id) ?? 0;
                return (
                  <DropdownMenuItem key={category.id} asChild className="rounded-lg px-2.5 py-2">
                    <Link href={getCategoryHref(category)} className="flex w-full items-center justify-between gap-3">
                      <span className="flex items-center gap-2.5">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground">
                          <CategoryIcon category={category.id} className="size-4" />
                        </span>
                        <span className="font-medium text-foreground">{category.pluralName}</span>
                      </span>
                      <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums">
                        {count}
                      </span>
                    </Link>
                  </DropdownMenuItem>
                );
              })}
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild className="rounded-lg px-2.5 py-1.5">
                <Link href="/brands/" className="flex w-full items-center justify-between text-xs font-medium">
                  <span>Browse All Brands Directory</span>
                  <span className="text-muted-foreground">→</span>
                </Link>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Link
            href="/compare/"
            className={navLinkClass(pathname.startsWith("/compare") || pathname.startsWith("/vs"))}
          >
            Compare
          </Link>
          <Link href="/guides/" className={navLinkClass(pathname.startsWith("/guides"))}>
            Guides
          </Link>
        </nav>

        {/* Right Controls: Search + Unit Toggle + Mobile Menu */}
        <div className="flex items-center gap-2">
          <GlobalSearch />
          <UnitToggle />

          <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon-lg"
                className="rounded-full lg:hidden"
                aria-label="Open navigation menu"
              >
                <MenuIcon className="size-4.5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-80 overflow-y-auto p-0">
              <SheetHeader className="border-b border-border px-5 py-4">
                <SheetTitle>GolfSimWiki</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-5 p-5">
                <div className="flex flex-col gap-1">
                  <div className="px-2.5 pb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Planning Tools
                  </div>
                  <Link
                    href="/calculator/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-2 text-[15px] font-medium text-foreground hover:bg-secondary"
                  >
                    Space &amp; Optics Calculator
                  </Link>
                  <Link
                    href="/builder/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-2 text-[15px] font-medium text-foreground hover:bg-secondary"
                  >
                    Full-Room Sim Builder
                  </Link>
                  <Link
                    href="/compare/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-2 text-[15px] font-medium text-foreground hover:bg-secondary"
                  >
                    Side-by-Side Compare
                  </Link>
                  <Link
                    href="/guides/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-2 text-[15px] font-medium text-foreground hover:bg-secondary"
                  >
                    Buying &amp; Room Guides
                  </Link>
                </div>

                <div className="flex flex-col gap-1 border-t border-border pt-4">
                  <div className="px-2.5 pb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    6 Hardware Categories
                  </div>
                  {categories.map((cat) => {
                    const count = countByCategory.get(cat.id) ?? 0;
                    return (
                      <Link
                        key={cat.id}
                        href={getCategoryHref(cat)}
                        onClick={() => setDrawerOpen(false)}
                        className="flex items-center justify-between rounded-lg px-2.5 py-2 text-sm font-medium text-foreground hover:bg-secondary"
                      >
                        <span className="flex items-center gap-2.5">
                          <CategoryIcon category={cat.id} className="size-4 text-muted-foreground" />
                          {cat.pluralName}
                        </span>
                        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                      </Link>
                    );
                  })}
                </div>

                <div className="flex flex-col gap-1 border-t border-border pt-4">
                  <div className="px-2.5 pb-1 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Reference
                  </div>
                  <Link
                    href="/brands/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    Brands Directory
                  </Link>
                  <Link
                    href="/glossary/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    Spec Glossary
                  </Link>
                  <Link
                    href="/data/"
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    Open Data &amp; Citations
                  </Link>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
