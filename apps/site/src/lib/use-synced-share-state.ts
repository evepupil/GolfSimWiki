"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type SetStateAction } from "react";
import { useSearchParams } from "next/navigation";
import {
  ROOM_PRESETS,
  decodeShareState,
  encodeShareState,
  hasShareQueryParams,
  mergeShareQueryWithExternalParams,
  presetToRoomSpec,
  type RoomSpec,
  type SimBuildSelection,
} from "@golfsim/sim-core";

const URL_SYNC_DEBOUNCE_MS = 200;

const DEFAULT_SHARE_QUERY = encodeShareState({
  room: presetToRoomSpec(ROOM_PRESETS["single-garage"]),
  selection: {},
});

const EMPTY_SEARCH_SUBSCRIBE = () => () => undefined;

function normalizeSearchForCompare(search: string): string {
  const trimmed = search.replace(/^\?/, "");
  if (trimmed === "") {
    return "";
  }
  try {
    return new URLSearchParams(trimmed).toString();
  } catch {
    return trimmed;
  }
}

function areSelectionsEqual(a: SimBuildSelection, b: SimBuildSelection): boolean {
  return (
    (a.launchMonitorSlug ?? null) === (b.launchMonitorSlug ?? null) &&
    (a.enclosureSlug ?? null) === (b.enclosureSlug ?? null) &&
    (a.projectorSlug ?? null) === (b.projectorSlug ?? null) &&
    (a.matSlug ?? null) === (b.matSlug ?? null) &&
    (a.softwareSlug ?? null) === (b.softwareSlug ?? null) &&
    (a.accessorySlug ?? null) === (b.accessorySlug ?? null) &&
    (a.customThrowRatio ?? null) === (b.customThrowRatio ?? null)
  );
}

export interface SyncedShareStateResult {
  readonly room: RoomSpec;
  readonly selection: SimBuildSelection;
  readonly shareQuery: string;
  readonly showRecoveryBanner: boolean;
  readonly setRoom: (next: SetStateAction<RoomSpec>) => void;
  readonly setSelection: (next: SetStateAction<SimBuildSelection>) => void;
  readonly dismissRecoveryBanner: () => void;
}

/**
 * Shared URL query-string state synchronizer for `/calculator/` and `/builder/`.
 * - Passes the raw browser query string to `decodeShareState` so truncated/malformed links trigger recovery.
 * - Leaves clean default visits (including attribution-only `?utm_*` landings) untouched until user edits.
 * - Debounces `history.replaceState` by ~200 ms and flushes pending edits before unmount/pagehide.
 * - Distinguishes self-written URL updates from external route transitions and browser Back/Forward via refs.
 * - Preserves external query parameters such as `utm_*`, `fbclid`, and `gclid`.
 */
export function useSyncedShareState(): SyncedShareStateResult {
  const searchParams = useSearchParams();
  const routerSearchStr = searchParams.toString();

  // Read the raw browser search string safely across SSR hydration and client renders
  const rawBrowserSearch = useSyncExternalStore(
    EMPTY_SEARCH_SUBSCRIBE,
    () => window.location.search,
    () => (routerSearchStr !== "" ? `?${routerSearchStr}` : ""),
  );

  const initialDecoded = useMemo(
    () => decodeShareState(rawBrowserSearch),
    // Initial state snapshot on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [room, setRoomState] = useState<RoomSpec>(initialDecoded.room);
  const [selection, setSelectionState] = useState<SimBuildSelection>(initialDecoded.selection);
  const [showRecoveryBanner, setShowRecoveryBanner] = useState<boolean>(initialDecoded.recoveredFromPartial);

  const latestStateRef = useRef<{ room: RoomSpec; selection: SimBuildSelection }>({
    room: initialDecoded.room,
    selection: initialDecoded.selection,
  });
  const debounceTimerRef = useRef<number | null>(null);
  const pendingWriteRef = useRef<boolean>(false);
  const hasWrittenToAddressBarRef = useRef<boolean>(false);
  const mountPathnameRef = useRef<string | null>(null);
  const selfWrittenQueueRef = useRef<string[]>([]);
  const lastProcessedRouterSearchRef = useRef<string>(routerSearchStr);
  const lastDecodedRawSearchRef = useRef<string>(rawBrowserSearch);

  const applyExternalDecode = useCallback((rawSearch: string, normalizedRouterSearch: string) => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    pendingWriteRef.current = false;
    hasWrittenToAddressBarRef.current = false;
    selfWrittenQueueRef.current = [];
    lastProcessedRouterSearchRef.current = normalizedRouterSearch;
    lastDecodedRawSearchRef.current = rawSearch;

    const decoded = decodeShareState(rawSearch);
    latestStateRef.current = { room: decoded.room, selection: decoded.selection };
    setRoomState(decoded.room);
    setSelectionState(decoded.selection);
    setShowRecoveryBanner(decoded.recoveredFromPartial);
  }, []);

  const flushPendingUrlWrite = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (!pendingWriteRef.current) {
      return;
    }
    pendingWriteRef.current = false;

    // If Next.js already transitioned to another pathname before unmount cleanup fired, do not overwrite it
    if (mountPathnameRef.current !== null && window.location.pathname !== mountPathnameRef.current) {
      return;
    }

    const { room: activeRoom, selection: activeSelection } = latestStateRef.current;
    const shareQuery = encodeShareState({ room: activeRoom, selection: activeSelection });
    const mergedQuery = mergeShareQueryWithExternalParams(shareQuery, window.location.search);
    const targetSearch = mergedQuery !== "" ? `?${mergedQuery}` : "";

    if (window.location.search === targetSearch) {
      return;
    }

    const normalizedTarget = normalizeSearchForCompare(targetSearch);
    hasWrittenToAddressBarRef.current = true;
    selfWrittenQueueRef.current.push(normalizedTarget);
    if (selfWrittenQueueRef.current.length > 30) {
      selfWrittenQueueRef.current.shift();
    }
    lastProcessedRouterSearchRef.current = normalizedTarget;
    lastDecodedRawSearchRef.current = targetSearch;

    const nextUrl = `${window.location.pathname}${targetSearch}${window.location.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  }, []);

  const scheduleUrlWrite = useCallback(
    (nextRoom: RoomSpec, nextSelection: SimBuildSelection) => {
      if (typeof window === "undefined") {
        return;
      }
      const nextShareQuery = encodeShareState({ room: nextRoom, selection: nextSelection });
      if (
        !hasWrittenToAddressBarRef.current &&
        !hasShareQueryParams(window.location.search) &&
        nextShareQuery === DEFAULT_SHARE_QUERY
      ) {
        if (debounceTimerRef.current !== null) {
          window.clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = null;
        }
        pendingWriteRef.current = false;
        return;
      }

      pendingWriteRef.current = true;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        flushPendingUrlWrite();
      }, URL_SYNC_DEBOUNCE_MS);
    },
    [flushPendingUrlWrite],
  );

  const setRoom = useCallback(
    (updater: SetStateAction<RoomSpec>) => {
      const prevRoom = latestStateRef.current.room;
      const nextRoom = typeof updater === "function" ? updater(prevRoom) : updater;
      latestStateRef.current = {
        room: nextRoom,
        selection: latestStateRef.current.selection,
      };
      setRoomState(nextRoom);
      scheduleUrlWrite(nextRoom, latestStateRef.current.selection);
    },
    [scheduleUrlWrite],
  );

  const setSelection = useCallback(
    (updater: SetStateAction<SimBuildSelection>) => {
      const prevSelection = latestStateRef.current.selection;
      const nextSelection = typeof updater === "function" ? updater(prevSelection) : updater;
      latestStateRef.current = {
        room: latestStateRef.current.room,
        selection: nextSelection,
      };
      setSelectionState(nextSelection);
      scheduleUrlWrite(latestStateRef.current.room, nextSelection);
    },
    [scheduleUrlWrite],
  );

  const dismissRecoveryBanner = useCallback(() => {
    setShowRecoveryBanner(false);
  }, []);

  // Reconcile initial raw browser search after SSR hydration if raw syntax differed from routerSearchStr
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (mountPathnameRef.current === null) {
      mountPathnameRef.current = window.location.pathname;
    }
    if (rawBrowserSearch !== lastDecodedRawSearchRef.current) {
      const rawDecoded = decodeShareState(rawBrowserSearch);
      const currentEncoded = encodeShareState(latestStateRef.current);
      const rawEncoded = encodeShareState({ room: rawDecoded.room, selection: rawDecoded.selection });
      lastDecodedRawSearchRef.current = rawBrowserSearch;

      if (
        rawDecoded.recoveredFromPartial ||
        rawEncoded !== currentEncoded ||
        !areSelectionsEqual(rawDecoded.selection, latestStateRef.current.selection)
      ) {
        const timerId = window.setTimeout(() => {
          applyExternalDecode(rawBrowserSearch, normalizeSearchForCompare(rawBrowserSearch));
        }, 0);
        return () => window.clearTimeout(timerId);
      }
    }
    return undefined;
  }, [applyExternalDecode, rawBrowserSearch]);

  // Detect genuine external Next.js navigation (e.g. clicking navbar link) while ignoring self-written echoes
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (routerSearchStr === lastProcessedRouterSearchRef.current) {
      return;
    }

    const selfIdx = selfWrittenQueueRef.current.indexOf(routerSearchStr);
    if (selfIdx !== -1) {
      selfWrittenQueueRef.current.splice(0, selfIdx + 1);
      lastProcessedRouterSearchRef.current = routerSearchStr;
      return;
    }

    const rawSearch = window.location.search;
    const timerId = window.setTimeout(() => {
      applyExternalDecode(rawSearch, routerSearchStr);
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [applyExternalDecode, routerSearchStr]);

  // Handle native browser Back/Forward (`popstate`) and flush pending URL write before pagehide/unmount
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    mountPathnameRef.current = window.location.pathname;

    const handlePopState = () => {
      const rawSearch = window.location.search;
      applyExternalDecode(rawSearch, normalizeSearchForCompare(rawSearch));
    };

    const handlePageHide = () => {
      flushPendingUrlWrite();
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("pagehide", handlePageHide);
      flushPendingUrlWrite();
    };
  }, [applyExternalDecode, flushPendingUrlWrite]);

  const shareQuery = useMemo(() => encodeShareState({ room, selection }), [room, selection]);

  return {
    room,
    selection,
    shareQuery,
    showRecoveryBanner,
    setRoom,
    setSelection,
    dismissRecoveryBanner,
  };
}
