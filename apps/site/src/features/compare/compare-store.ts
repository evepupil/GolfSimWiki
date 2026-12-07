"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { CategoryId } from "@golfsim/catalog";
import { getProductBySlug } from "@/lib/catalog-data";

export const COMPARE_STORAGE_KEY = "golfsimwiki:compare-tray" as const;
export const MAX_COMPARE_MODELS = 4;
const COMPARE_CHANGE_EVENT = "golfsimwiki:compare-tray-change";

export interface CompareCategoryConflict {
  readonly attemptedSlug: string;
  readonly attemptedCategory: CategoryId;
  readonly currentCategory: CategoryId;
}

const EMPTY_SLUGS: readonly string[] = [];
let cachedRawJson: string | null = null;
let cachedSlugs: readonly string[] = EMPTY_SLUGS;
let memoryFallbackSlugs: readonly string[] | null = null;
let activeCategoryConflict: CompareCategoryConflict | null = null;

function enforceHomogeneousCategory(slugs: readonly string[]): readonly string[] {
  const unique = [...new Set(slugs.map((s) => s.trim()).filter((s) => s.length > 0))];
  let lockedCategory: CategoryId | null = null;
  const filtered: string[] = [];

  for (const slug of unique) {
    const product = getProductBySlug(slug);
    if (product === undefined) {
      continue;
    }
    if (lockedCategory === null) {
      lockedCategory = product.category;
      filtered.push(slug);
    } else if (product.category === lockedCategory) {
      filtered.push(slug);
    }
    if (filtered.length >= MAX_COMPARE_MODELS) {
      break;
    }
  }

  return filtered;
}

function parseSlugsJson(raw: string | null): readonly string[] {
  if (raw === null || raw === "") {
    return EMPTY_SLUGS;
  }
  if (raw === cachedRawJson) {
    return cachedSlugs;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const rawStrings = parsed.filter((item): item is string => typeof item === "string");
      const cleaned = enforceHomogeneousCategory(rawStrings);
      cachedRawJson = raw;
      cachedSlugs = cleaned;
      return cleaned;
    }
  } catch {
    // Ignore malformed localStorage entry
  }
  return EMPTY_SLUGS;
}

function readCompareSlugs(): readonly string[] {
  if (typeof window === "undefined") {
    return EMPTY_SLUGS;
  }
  try {
    const raw = window.localStorage.getItem(COMPARE_STORAGE_KEY);
    return parseSlugsJson(raw);
  } catch {
    return memoryFallbackSlugs ?? EMPTY_SLUGS;
  }
}

function readCompareConflict(): CompareCategoryConflict | null {
  return activeCategoryConflict;
}

function notifyCompareListeners(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(COMPARE_CHANGE_EVENT));
  }
}

function writeCompareSlugs(next: readonly string[]): void {
  const homogeneous = enforceHomogeneousCategory(next);
  memoryFallbackSlugs = homogeneous;
  if (typeof window === "undefined") {
    return;
  }
  const serialized = JSON.stringify(homogeneous);
  cachedRawJson = serialized;
  cachedSlugs = homogeneous;
  try {
    window.localStorage.setItem(COMPARE_STORAGE_KEY, serialized);
  } catch {
    // Retain in-memory fallback when localStorage is blocked
  }
  notifyCompareListeners();
}

function subscribeCompareStore(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COMPARE_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(COMPARE_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(COMPARE_CHANGE_EVENT, onStoreChange);
  };
}

function getServerCompareSnapshot(): readonly string[] {
  return EMPTY_SLUGS;
}

function getServerConflictSnapshot(): CompareCategoryConflict | null {
  return null;
}

export interface CompareTrayState {
  readonly selectedSlugs: readonly string[];
  readonly activeCategory: CategoryId | null;
  readonly categoryConflict: CompareCategoryConflict | null;
  readonly isFull: boolean;
  readonly isSelected: (slug: string) => boolean;
  readonly toggleSlug: (slug: string) => void;
  readonly switchCategoryAndSelect: (slug: string) => void;
  readonly dismissConflict: () => void;
  readonly removeSlug: (slug: string) => void;
  readonly setSlugs: (slugs: readonly string[]) => void;
  readonly clearAll: () => void;
}

export function useCompareTray(): CompareTrayState {
  const selectedSlugs = useSyncExternalStore(subscribeCompareStore, readCompareSlugs, getServerCompareSnapshot);
  const categoryConflict = useSyncExternalStore(subscribeCompareStore, readCompareConflict, getServerConflictSnapshot);

  const activeCategory = useMemo<CategoryId | null>(() => {
    const firstSlug = selectedSlugs[0];
    if (firstSlug === undefined) {
      return null;
    }
    return getProductBySlug(firstSlug)?.category ?? null;
  }, [selectedSlugs]);

  const isSelected = useCallback((slug: string) => selectedSlugs.includes(slug), [selectedSlugs]);

  const toggleSlug = useCallback((slug: string) => {
    const current = readCompareSlugs();
    if (current.includes(slug)) {
      activeCategoryConflict = null;
      writeCompareSlugs(current.filter((item) => item !== slug));
      return;
    }

    const candidate = getProductBySlug(slug);
    if (candidate === undefined) {
      return;
    }

    const firstExistingSlug = current[0];
    const firstExisting = firstExistingSlug !== undefined ? getProductBySlug(firstExistingSlug) : undefined;

    if (firstExisting !== undefined && firstExisting.category !== candidate.category) {
      activeCategoryConflict = {
        attemptedSlug: slug,
        attemptedCategory: candidate.category,
        currentCategory: firstExisting.category,
      };
      notifyCompareListeners();
      return;
    }

    if (current.length >= MAX_COMPARE_MODELS) {
      return;
    }
    activeCategoryConflict = null;
    writeCompareSlugs([...current, slug]);
  }, []);

  const switchCategoryAndSelect = useCallback((slug: string) => {
    activeCategoryConflict = null;
    writeCompareSlugs([slug]);
  }, []);

  const dismissConflict = useCallback(() => {
    activeCategoryConflict = null;
    notifyCompareListeners();
  }, []);

  const removeSlug = useCallback((slug: string) => {
    activeCategoryConflict = null;
    const current = readCompareSlugs();
    writeCompareSlugs(current.filter((item) => item !== slug));
  }, []);

  const setSlugs = useCallback((slugs: readonly string[]) => {
    activeCategoryConflict = null;
    writeCompareSlugs(slugs);
  }, []);

  const clearAll = useCallback(() => {
    activeCategoryConflict = null;
    writeCompareSlugs([]);
  }, []);

  return useMemo(
    () => ({
      selectedSlugs,
      activeCategory,
      categoryConflict,
      isFull: selectedSlugs.length >= MAX_COMPARE_MODELS,
      isSelected,
      toggleSlug,
      switchCategoryAndSelect,
      dismissConflict,
      removeSlug,
      setSlugs,
      clearAll,
    }),
    [
      selectedSlugs,
      activeCategory,
      categoryConflict,
      isSelected,
      toggleSlug,
      switchCategoryAndSelect,
      dismissConflict,
      removeSlug,
      setSlugs,
      clearAll,
    ],
  );
}
