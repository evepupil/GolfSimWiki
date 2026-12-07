"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { ROOM_PRESETS, presetToRoomSpec, type Handedness, type RoomPresetId, type RoomSpec } from "@golfsim/sim-core";

export const ROOM_FILTER_STORAGE_KEY = "golfsimwiki:my-room-filter" as const;
const ROOM_FILTER_CHANGE_EVENT = "golfsimwiki:my-room-filter-change";

export interface StoredRoomFilterState {
  readonly enabled: boolean;
  readonly hideNonFitting: boolean;
  readonly widthMm: number;
  readonly depthMm: number;
  readonly ceilingMm: number;
  readonly handedness: Handedness;
  readonly hasOverheadGarageOpener: boolean;
}

const DEFAULT_ROOM_FILTER_STATE: StoredRoomFilterState = {
  enabled: false,
  hideNonFitting: false,
  widthMm: ROOM_PRESETS["single-garage"].widthMm,
  depthMm: ROOM_PRESETS["single-garage"].depthMm,
  ceilingMm: ROOM_PRESETS["single-garage"].ceilingMm,
  handedness: "right",
  hasOverheadGarageOpener: false,
};

let cachedRawRoomJson: string | null = null;
let cachedRoomState: StoredRoomFilterState = DEFAULT_ROOM_FILTER_STATE;
let memoryRoomFallback: StoredRoomFilterState | null = null;

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(val)));
}

function parseHandedness(val: unknown): Handedness {
  if (val === "left" || val === "both") {
    return val;
  }
  return "right";
}

function parseStoredRoomJson(raw: string | null): StoredRoomFilterState {
  if (raw === null || raw === "") {
    return DEFAULT_ROOM_FILTER_STATE;
  }
  if (raw === cachedRawRoomJson) {
    return cachedRoomState;
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (typeof parsed === "object" && parsed !== null) {
      const state: StoredRoomFilterState = {
        enabled: parsed.enabled === true,
        hideNonFitting: parsed.hideNonFitting === true,
        widthMm: clampInt(parsed.widthMm, 1800, 15000, DEFAULT_ROOM_FILTER_STATE.widthMm),
        depthMm: clampInt(parsed.depthMm, 2100, 20000, DEFAULT_ROOM_FILTER_STATE.depthMm),
        ceilingMm: clampInt(parsed.ceilingMm, 2000, 7000, DEFAULT_ROOM_FILTER_STATE.ceilingMm),
        handedness: parseHandedness(parsed.handedness),
        hasOverheadGarageOpener: parsed.hasOverheadGarageOpener === true,
      };
      cachedRawRoomJson = raw;
      cachedRoomState = state;
      return state;
    }
  } catch {
    // Ignore malformed JSON
  }
  return DEFAULT_ROOM_FILTER_STATE;
}

function readStoredRoomFilter(): StoredRoomFilterState {
  if (typeof window === "undefined") {
    return DEFAULT_ROOM_FILTER_STATE;
  }
  try {
    const raw = window.localStorage.getItem(ROOM_FILTER_STORAGE_KEY);
    return parseStoredRoomJson(raw);
  } catch {
    return memoryRoomFallback ?? DEFAULT_ROOM_FILTER_STATE;
  }
}

function writeStoredRoomFilter(next: StoredRoomFilterState): void {
  memoryRoomFallback = next;
  if (typeof window === "undefined") {
    return;
  }
  const serialized = JSON.stringify(next);
  cachedRawRoomJson = serialized;
  cachedRoomState = next;
  try {
    window.localStorage.setItem(ROOM_FILTER_STORAGE_KEY, serialized);
  } catch {
    // Keep memory state if localStorage is unavailable
  }
  window.dispatchEvent(new Event(ROOM_FILTER_CHANGE_EVENT));
}

function subscribeRoomFilter(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === ROOM_FILTER_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(ROOM_FILTER_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(ROOM_FILTER_CHANGE_EVENT, onStoreChange);
  };
}

function getServerRoomSnapshot(): StoredRoomFilterState {
  return DEFAULT_ROOM_FILTER_STATE;
}

export function roomFilterToRoomSpec(filter: StoredRoomFilterState): RoomSpec {
  const base = presetToRoomSpec(ROOM_PRESETS["single-garage"]);
  return {
    ...base,
    widthMm: filter.widthMm,
    depthMm: filter.depthMm,
    ceilingMm: filter.ceilingMm,
    handedness: filter.handedness,
    obstacles: {
      ...base.obstacles,
      hasOverheadGarageOpener: filter.hasOverheadGarageOpener,
    },
  };
}

export interface UseMyRoomFilterValue {
  readonly state: StoredRoomFilterState;
  readonly roomSpec: RoomSpec;
  readonly updateRoomFilter: (patch: Partial<StoredRoomFilterState>) => void;
  readonly applyPreset: (presetId: RoomPresetId) => void;
  readonly resetRoomFilter: () => void;
}

export function useMyRoomFilter(): UseMyRoomFilterValue {
  const state = useSyncExternalStore(subscribeRoomFilter, readStoredRoomFilter, getServerRoomSnapshot);

  const roomSpec = useMemo(() => roomFilterToRoomSpec(state), [state]);

  const updateRoomFilter = useCallback((patch: Partial<StoredRoomFilterState>) => {
    const current = readStoredRoomFilter();
    writeStoredRoomFilter({
      ...current,
      ...patch,
      widthMm: patch.widthMm !== undefined ? clampInt(patch.widthMm, 1800, 15000, current.widthMm) : current.widthMm,
      depthMm: patch.depthMm !== undefined ? clampInt(patch.depthMm, 2100, 20000, current.depthMm) : current.depthMm,
      ceilingMm:
        patch.ceilingMm !== undefined ? clampInt(patch.ceilingMm, 2000, 7000, current.ceilingMm) : current.ceilingMm,
    });
  }, []);

  const applyPreset = useCallback((presetId: RoomPresetId) => {
    const preset = ROOM_PRESETS[presetId];
    const current = readStoredRoomFilter();
    writeStoredRoomFilter({
      ...current,
      enabled: true,
      widthMm: preset.widthMm,
      depthMm: preset.depthMm,
      ceilingMm: preset.ceilingMm,
      handedness: preset.handedness,
      hasOverheadGarageOpener: preset.obstacles.hasOverheadGarageOpener,
    });
  }, []);

  const resetRoomFilter = useCallback(() => {
    writeStoredRoomFilter(DEFAULT_ROOM_FILTER_STATE);
  }, []);

  return useMemo(
    () => ({
      state,
      roomSpec,
      updateRoomFilter,
      applyPreset,
      resetRoomFilter,
    }),
    [state, roomSpec, updateRoomFilter, applyPreset, resetRoomFilter],
  );
}
