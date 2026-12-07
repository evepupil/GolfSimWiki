"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import type { UnitSystem } from "@golfsim/catalog";

export type { UnitSystem };

export const UNIT_SYSTEM_STORAGE_KEY = "golfsimwiki:unit-system" as const;
export const DEFAULT_UNIT_SYSTEM: UnitSystem = "imperial";

const UNIT_SYSTEM_CHANGE_EVENT = "golfsimwiki:unit-system-change";

let memoryFallbackUnitSystem: UnitSystem | null = null;

function isValidUnitSystem(value: unknown): value is UnitSystem {
  return value === "imperial" || value === "metric";
}

function readStoredUnitSystem(fallback: UnitSystem): UnitSystem {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const stored = window.localStorage.getItem(UNIT_SYSTEM_STORAGE_KEY);
    if (isValidUnitSystem(stored)) {
      return stored;
    }
  } catch {
    if (memoryFallbackUnitSystem !== null) {
      return memoryFallbackUnitSystem;
    }
  }
  return memoryFallbackUnitSystem ?? fallback;
}

function writeStoredUnitSystem(next: UnitSystem): void {
  memoryFallbackUnitSystem = next;
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(UNIT_SYSTEM_STORAGE_KEY, next);
  } catch {
    // 浏览器禁用 localStorage 时保留内存态，不阻断切换交互
  }
  window.dispatchEvent(new Event(UNIT_SYSTEM_CHANGE_EVENT));
}

function subscribeUnitSystem(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === UNIT_SYSTEM_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(UNIT_SYSTEM_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(UNIT_SYSTEM_CHANGE_EVENT, onStoreChange);
  };
}

export interface UnitSystemContextValue {
  /** 当前全站激活的单位制：默认 "imperial"（ft/in、lb），可切换为 "metric"（m/cm、kg） */
  readonly unitSystem: UnitSystem;
  /** 是否为英制（ft/in、lb） */
  readonly isImperial: boolean;
  /** 是否为公制（m/cm、kg） */
  readonly isMetric: boolean;
  /** 显式设置单位制并持久化到 localStorage */
  readonly setUnitSystem: (next: UnitSystem) => void;
  /** 在 "imperial" 与 "metric" 之间一键切换并持久化到 localStorage */
  readonly toggleUnitSystem: () => void;
}

const UnitSystemContext = createContext<UnitSystemContextValue | null>(null);

export interface UnitProviderProps {
  readonly children: ReactNode;
  readonly defaultUnitSystem?: UnitSystem | undefined;
}

export function UnitProvider({ children, defaultUnitSystem = DEFAULT_UNIT_SYSTEM }: UnitProviderProps) {
  const getClientSnapshot = useCallback(() => readStoredUnitSystem(defaultUnitSystem), [defaultUnitSystem]);
  const getServerSnapshot = useCallback(() => defaultUnitSystem, [defaultUnitSystem]);

  const unitSystem = useSyncExternalStore(subscribeUnitSystem, getClientSnapshot, getServerSnapshot);

  const setUnitSystem = useCallback((next: UnitSystem) => {
    writeStoredUnitSystem(next);
  }, []);

  const toggleUnitSystem = useCallback(() => {
    const current = readStoredUnitSystem(defaultUnitSystem);
    writeStoredUnitSystem(current === "imperial" ? "metric" : "imperial");
  }, [defaultUnitSystem]);

  const value = useMemo<UnitSystemContextValue>(
    () => ({
      unitSystem,
      isImperial: unitSystem === "imperial",
      isMetric: unitSystem === "metric",
      setUnitSystem,
      toggleUnitSystem,
    }),
    [unitSystem, setUnitSystem, toggleUnitSystem],
  );

  return <UnitSystemContext value={value}>{children}</UnitSystemContext>;
}

export function useUnitSystem(): UnitSystemContextValue {
  const context = useContext(UnitSystemContext);
  if (context === null) {
    throw new Error("useUnitSystem must be used within a UnitProvider");
  }
  return context;
}
