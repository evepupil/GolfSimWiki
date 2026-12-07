"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, SearchIcon, XIcon } from "lucide-react";
import type { CategoryId } from "@golfsim/catalog";
import { getAllBrands, getAllCategories, getAllProducts, getGuides } from "@/lib/catalog-data";
import { CategoryIcon } from "@/components/catalog/category-wireframe-svg";
import { formatFullModelName, getCategoryHref, getProductHref } from "@/components/catalog/catalog-links";
import { formatProductPriceDisplay } from "@/components/catalog/vendor-fee-summary";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface SearchEntry {
  readonly id: string;
  readonly kind: "product" | "category" | "brand" | "guide";
  readonly title: string;
  readonly subtitle: string;
  readonly href: string;
  readonly categoryId?: CategoryId | undefined;
  readonly priceLabel?: string | undefined;
  readonly searchTokens: string;
}

function buildBigrams(text: string): Set<string> {
  const cleaned = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const set = new Set<string>();
  if (cleaned.length < 2) {
    if (cleaned.length === 1) {
      set.add(cleaned);
    }
    return set;
  }
  for (let i = 0; i < cleaned.length - 1; i += 1) {
    set.add(cleaned.slice(i, i + 2));
  }
  return set;
}

function diceSimilarity(query: string, candidate: string): number {
  const qBigrams = buildBigrams(query);
  const cBigrams = buildBigrams(candidate);
  if (qBigrams.size === 0 || cBigrams.size === 0) {
    return 0;
  }
  let overlap = 0;
  for (const bg of qBigrams) {
    if (cBigrams.has(bg)) {
      overlap += 1;
    }
  }
  return (2 * overlap) / (qBigrams.size + cBigrams.size);
}

function editDistanceBounded(a: string, b: string, limit = 5): number {
  if (Math.abs(a.length - b.length) > limit) {
    return limit + 1;
  }
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let currPrev = i;
    let rowMin = currPrev;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const diag = (prev[j - 1] ?? limit + 1) + cost;
      const up = (prev[j] ?? limit + 1) + 1;
      const left = currPrev + 1;
      const val = Math.min(diag, up, left);
      prev[j - 1] = currPrev;
      currPrev = val;
      if (val < rowMin) {
        rowMin = val;
      }
    }
    prev[b.length] = currPrev;
    if (rowMin > limit) {
      return limit + 1;
    }
  }
  return prev[b.length] ?? limit + 1;
}

function buildSearchCorpus(): readonly SearchEntry[] {
  const categories = getAllCategories();
  const products = getAllProducts();
  const brands = getAllBrands();
  const guides = getGuides();
  const catMap = new Map(categories.map((cat) => [cat.id, cat]));

  const entries: SearchEntry[] = [];

  for (const product of products) {
    const cat = catMap.get(product.category);
    const fullName = formatFullModelName(product);
    const rawPriceLabel = formatProductPriceDisplay(product, { compact: true });
    const priceLabel = rawPriceLabel.endsWith("N/A") ? undefined : rawPriceLabel;

    entries.push({
      id: `product:${product.slug}`,
      kind: "product",
      title: fullName,
      subtitle: cat?.singularName ?? product.category,
      href: getProductHref(product, categories),
      categoryId: product.category,
      ...(priceLabel !== undefined ? { priceLabel } : {}),
      searchTokens:
        `${fullName} ${product.brandName} ${product.modelName} ${product.slug} ${cat?.name ?? ""}`.toLowerCase(),
    });
  }

  for (const cat of categories) {
    const count = products.filter((p) => p.category === cat.id).length;
    entries.push({
      id: `category:${cat.id}`,
      kind: "category",
      title: cat.pluralName,
      subtitle: `Category · ${String(count)} ${count === 1 ? "model" : "models"}`,
      href: getCategoryHref(cat),
      categoryId: cat.id,
      searchTokens: `${cat.name} ${cat.pluralName} ${cat.singularName} ${cat.routeSlug}`.toLowerCase(),
    });
  }

  for (const brand of brands) {
    const count = products.filter((p) => p.brandSlug === brand.slug).length;
    entries.push({
      id: `brand:${brand.slug}`,
      kind: "brand",
      title: brand.name,
      subtitle: `Brand · ${String(count)} ${count === 1 ? "model" : "models"}`,
      href: `/brands/${brand.slug}/`,
      searchTokens: `${brand.name} ${brand.slug}`.toLowerCase(),
    });
  }

  for (const guide of guides) {
    entries.push({
      id: `guide:${guide.slug}`,
      kind: "guide",
      title: guide.title,
      subtitle: "Scenario Guide",
      href: `/guides/${guide.slug}/`,
      categoryId: guide.category,
      searchTokens: `${guide.title} ${guide.slug} ${guide.description}`.toLowerCase(),
    });
  }

  return entries;
}

function querySearchCorpus(
  corpus: readonly SearchEntry[],
  rawQuery: string,
): {
  readonly exactMatches: readonly SearchEntry[];
  readonly fuzzySuggestions: readonly SearchEntry[];
} {
  const normalized = rawQuery.trim().toLowerCase();
  if (normalized.length === 0) {
    return { exactMatches: [], fuzzySuggestions: [] };
  }

  const terms = normalized.split(/\s+/).filter((t) => t.length > 0);
  const scoredExact: { readonly entry: SearchEntry; readonly rank: number }[] = [];

  for (const entry of corpus) {
    const titleLower = entry.title.toLowerCase();
    const allMatch = terms.every((term) => entry.searchTokens.includes(term));
    if (!allMatch) {
      continue;
    }
    let rank = 10;
    if (titleLower === normalized) {
      rank = 0;
    } else if (titleLower.startsWith(normalized)) {
      rank = 1;
    } else if (titleLower.includes(normalized)) {
      rank = 2;
    } else if (entry.kind === "product") {
      rank = 3;
    }
    scoredExact.push({ entry, rank });
  }

  scoredExact.sort((a, b) => a.rank - b.rank || a.entry.title.localeCompare(b.entry.title));
  if (scoredExact.length > 0) {
    return {
      exactMatches: scoredExact.slice(0, 8).map((item) => item.entry),
      fuzzySuggestions: [],
    };
  }

  // Spelling similarity fallback when exact substring match yields 0 items
  const fuzzyScored: { readonly entry: SearchEntry; readonly score: number }[] = [];
  for (const entry of corpus) {
    const words = entry.title.toLowerCase().split(/[\s-]+/);
    const bestWordScore = words.reduce((best, word) => {
      const dist = editDistanceBounded(normalized, word, 3);
      const distScore = dist <= 3 ? 1 - dist / Math.max(normalized.length, word.length, 1) : 0;
      return Math.max(best, distScore, diceSimilarity(normalized, word));
    }, 0);
    const fullDice = diceSimilarity(normalized, entry.title);
    const combined = Math.max(bestWordScore, fullDice);
    if (combined >= 0.24) {
      fuzzyScored.push({
        entry,
        score: entry.kind === "product" ? combined + 0.08 : combined,
      });
    }
  }

  fuzzyScored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  const suggestions = fuzzyScored.length > 0 ? fuzzyScored.slice(0, 4).map((item) => item.entry) : corpus.slice(0, 4);

  return {
    exactMatches: [],
    fuzzySuggestions: suggestions,
  };
}

interface SearchResultsListProps {
  readonly query: string;
  readonly exactMatches: readonly SearchEntry[];
  readonly fuzzySuggestions: readonly SearchEntry[];
  readonly activeIndex: number;
  readonly onSelect: () => void;
}

function SearchResultsList({ query, exactMatches, fuzzySuggestions, activeIndex, onSelect }: SearchResultsListProps) {
  const items = exactMatches.length > 0 ? exactMatches : fuzzySuggestions;
  const isFuzzyFallback = exactMatches.length === 0 && query.trim().length > 0;

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-1">
      {isFuzzyFallback && (
        <div className="px-2.5 py-1.5 text-xs text-muted-foreground">
          No exact match for <span className="font-medium text-foreground">&ldquo;{query.trim()}&rdquo;</span> — closest
          matches:
        </div>
      )}
      <ul role="listbox" aria-label="Search suggestions" className="flex flex-col gap-0.5">
        {items.map((item, idx) => {
          const isSelected = idx === activeIndex;
          return (
            <li key={item.id} role="option" aria-selected={isSelected}>
              <Link
                href={item.href}
                onClick={onSelect}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm transition-colors",
                  isSelected ? "bg-secondary text-foreground" : "text-foreground hover:bg-secondary/70",
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {item.categoryId !== undefined ? (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-muted-foreground">
                      <CategoryIcon category={item.categoryId} className="size-4" />
                    </span>
                  ) : (
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-card text-xs font-semibold text-muted-foreground">
                      {item.title.slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="truncate font-medium">{item.title}</div>
                    <div className="truncate text-xs text-muted-foreground">{item.subtitle}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.priceLabel !== undefined && (
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">{item.priceLabel}</span>
                  )}
                  <ArrowRightIcon className="size-3.5 text-muted-foreground" />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GlobalSearch() {
  const router = useRouter();
  const corpus = React.useMemo(() => buildSearchCorpus(), []);
  const desktopInputRef = React.useRef<HTMLInputElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);

  const [query, setQuery] = React.useState("");
  const [isOpen, setIsOpen] = React.useState(false);
  const [mobileDialogOpen, setMobileDialogOpen] = React.useState(false);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const { exactMatches, fuzzySuggestions } = React.useMemo(() => querySearchCorpus(corpus, query), [corpus, query]);
  const activeItems = exactMatches.length > 0 ? exactMatches : fuzzySuggestions;

  React.useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target !== null &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      if (window.innerWidth < 640) {
        setMobileDialogOpen(true);
      } else {
        desktopInputRef.current?.focus();
        setIsOpen(true);
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  React.useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current !== null && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setIsOpen(false);
      setMobileDialogOpen(false);
      desktopInputRef.current?.blur();
      return;
    }
    if (activeItems.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % activeItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length);
    } else if (event.key === "Enter") {
      const targetItem = activeItems[activeIndex];
      if (targetItem !== undefined) {
        event.preventDefault();
        setIsOpen(false);
        setMobileDialogOpen(false);
        router.push(targetItem.href);
      }
    }
  };

  return (
    <>
      {/* Mobile trigger (<640px) */}
      <Button
        type="button"
        variant="outline"
        size="icon-lg"
        className="rounded-full sm:hidden"
        aria-label="Search hardware and guides"
        onClick={() => setMobileDialogOpen(true)}
      >
        <SearchIcon className="size-4" />
      </Button>

      {/* Desktop capsule search (>=640px) */}
      <div ref={containerRef} className="relative hidden sm:block">
        <div className="relative flex h-9 w-52 items-center rounded-full border border-input bg-card px-3 shadow-pill transition-all duration-150 focus-within:w-68 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25 xl:w-64 xl:focus-within:w-76">
          <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={desktopInputRef}
            type="search"
            value={query}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
              setIsOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search models, brands..."
            aria-label="Search models, brands, and categories"
            className="h-full w-full bg-transparent px-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setActiveIndex(0);
                desktopInputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <XIcon className="size-3.5" />
            </button>
          ) : (
            <kbd className="pointer-events-none inline-flex h-5 shrink-0 items-center justify-center rounded border border-border bg-secondary px-1.5 font-mono text-[11px] font-medium text-muted-foreground">
              /
            </kbd>
          )}
        </div>

        {isOpen && query.trim().length > 0 && (
          <div className="absolute top-11 right-0 z-50 w-88 rounded-xl border border-border bg-popover p-2 shadow-float">
            <SearchResultsList
              query={query}
              exactMatches={exactMatches}
              fuzzySuggestions={fuzzySuggestions}
              activeIndex={activeIndex}
              onSelect={() => setIsOpen(false)}
            />
          </div>
        )}
      </div>

      {/* Mobile Search Dialog */}
      <Dialog open={mobileDialogOpen} onOpenChange={setMobileDialogOpen}>
        <DialogContent className="top-[20%] translate-y-0 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Search GolfSimWiki</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <div className="flex h-10 items-center rounded-full border border-input bg-card px-3 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
              <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Search launch monitors, projectors..."
                aria-label="Search launch monitors, projectors, enclosures, mats, software"
                className="h-full w-full bg-transparent px-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query.length > 0 && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <XIcon className="size-4" />
                </button>
              )}
            </div>
            {query.trim().length > 0 ? (
              <SearchResultsList
                query={query}
                exactMatches={exactMatches}
                fuzzySuggestions={fuzzySuggestions}
                activeIndex={activeIndex}
                onSelect={() => setMobileDialogOpen(false)}
              />
            ) : (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {getAllCategories().map((cat) => (
                  <Link
                    key={cat.id}
                    href={getCategoryHref(cat)}
                    onClick={() => setMobileDialogOpen(false)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-secondary/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
                  >
                    <CategoryIcon category={cat.id} className="size-3.5" />
                    {cat.pluralName}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function InlineCatalogSearch() {
  const router = useRouter();
  const corpus = React.useMemo(() => buildSearchCorpus(), []);
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);

  const { exactMatches, fuzzySuggestions } = React.useMemo(() => querySearchCorpus(corpus, query), [corpus, query]);
  const activeItems = exactMatches.length > 0 ? exactMatches : fuzzySuggestions;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-2">
      <div className="flex h-11 items-center rounded-full border border-input bg-card px-4 shadow-pill focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/25">
        <SearchIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(event) => {
            if (activeItems.length === 0) {
              return;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((prev) => (prev + 1) % activeItems.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((prev) => (prev - 1 + activeItems.length) % activeItems.length);
            } else if (event.key === "Enter") {
              const targetItem = activeItems[activeIndex];
              if (targetItem !== undefined) {
                event.preventDefault();
                router.push(targetItem.href);
              }
            }
          }}
          placeholder="Search models, categories, or guides..."
          aria-label="Search GolfSimWiki"
          className="h-full w-full bg-transparent px-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>
      {query.trim().length > 0 && (
        <div className="rounded-xl border border-border bg-popover p-2 text-left shadow-float">
          <SearchResultsList
            query={query}
            exactMatches={exactMatches}
            fuzzySuggestions={fuzzySuggestions}
            activeIndex={activeIndex}
            onSelect={() => setQuery("")}
          />
        </div>
      )}
    </div>
  );
}
