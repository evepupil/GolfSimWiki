import type { AspectRatioId, CatalogBundle, CategoryId } from "@golfsim/catalog";
import { evaluateRoom } from "./blueprint";
import { evaluateSimBuild } from "./compatibility";
import {
  formatDimensionByUnit,
  formatFeetInches,
  formatMeters,
  formatProductDisplayName,
  formatSignedMarginByUnit,
  formatSmallLengthByUnit,
  formatUsd,
  isAspectRatioId,
  presetToRoomSpec,
} from "./param-helpers";
import {
  CUSTOM_THROW_RATIO_BOUNDS,
  ROOM_DIMENSION_BOUNDS,
  getLowBeamHeightBounds,
  getSideClearanceBounds,
  normalizeCustomThrowRatio,
} from "./room-bounds";
import {
  ROOM_PRESETS,
  type BuildCompatibilityReport,
  type DecodedShareState,
  type FormatRedditMarkdownInput,
  type Handedness,
  type RoomObstaclesSpec,
  type RoomSpec,
  type SafetyStatus,
  type ShareableSimState,
  type SimBuildSelection,
} from "./types";

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-_]{0,118}[a-z0-9])?$/i;

const KNOWN_QUERY_KEYS = new Set([
  "w",
  "d",
  "h",
  "gh",
  "hand",
  "mt",
  "ar",
  "op",
  "opd",
  "bm",
  "scl",
  "scr",
  "lm",
  "enc",
  "pj",
  "mat",
  "sw",
  "acc",
  "tr",
]);

const CORE_REQUIRED_ROOM_KEYS = ["w", "d", "h", "gh", "hand", "ar", "op"] as const;

function encodeHandedness(handedness: Handedness): string {
  switch (handedness) {
    case "right":
      return "r";
    case "left":
      return "l";
    case "both":
      return "b";
  }
}

function decodeHandedness(raw: string): Handedness | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized === "r" || normalized === "right") {
    return "right";
  }
  if (normalized === "l" || normalized === "left") {
    return "left";
  }
  if (normalized === "b" || normalized === "both") {
    return "both";
  }
  return null;
}

function parseBoundedInt(raw: string | null, min: number, max: number): number | null {
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return parsed;
}

function parseBoundedDecimal(raw: string | null, min: number, max: number): number | null {
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d{1,4})?$/.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return null;
  }
  return Math.round(parsed * 1000) / 1000;
}

function parseBooleanFlag(raw: string | null): boolean | null {
  if (raw === null) {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") {
    return true;
  }
  if (normalized === "0" || normalized === "false") {
    return false;
  }
  return null;
}

function parseValidSlug(raw: string | null): string | null {
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === "" || !SLUG_PATTERN.test(trimmed)) {
    return null;
  }
  return trimmed.toLowerCase();
}

const EXTERNAL_PARAM_KEY_PATTERN = /^[a-zA-Z_][a-zA-Z0-9_.-]*$/;

export function isKnownShareQueryKey(key: string): boolean {
  return KNOWN_QUERY_KEYS.has(key);
}

/**
 * Extracts non-calculator query parameters (e.g. `utm_source`, `fbclid`, `gclid`) from a URL or
 * query string so address-bar sync preserves attribution and external tracking tags.
 */
export function extractExternalQueryEntries(input: string | URLSearchParams): readonly (readonly [string, string])[] {
  const entries: [string, string][] = [];

  if (typeof input !== "string") {
    for (const [key, value] of input.entries()) {
      if (!KNOWN_QUERY_KEYS.has(key) && EXTERNAL_PARAM_KEY_PATTERN.test(key)) {
        entries.push([key, value]);
      }
    }
    return entries;
  }

  let queryPart = input.trim();
  if (queryPart === "" || queryPart === "?") {
    return entries;
  }
  const hashIndex = queryPart.indexOf("#");
  if (hashIndex >= 0) {
    queryPart = queryPart.slice(0, hashIndex);
  }
  const questionIndex = queryPart.indexOf("?");
  if (questionIndex >= 0) {
    queryPart = queryPart.slice(questionIndex + 1);
  } else if (/^https?:\/\//i.test(queryPart) || queryPart.startsWith("/")) {
    return entries;
  }

  if (queryPart === "") {
    return entries;
  }

  for (const segment of queryPart.split("&")) {
    if (segment === "" || !segment.includes("=") || segment.startsWith("=")) {
      continue;
    }
    const eqIndex = segment.indexOf("=");
    const rawKey = segment.slice(0, eqIndex);
    const rawValue = segment.slice(eqIndex + 1);
    try {
      const key = decodeURIComponent(rawKey.replace(/\+/g, " "));
      const value = decodeURIComponent(rawValue.replace(/\+/g, " "));
      if (!KNOWN_QUERY_KEYS.has(key) && EXTERNAL_PARAM_KEY_PATTERN.test(key)) {
        entries.push([key, value]);
      }
    } catch {
      // Skip malformed percent-encoded segments when harvesting external parameters
    }
  }

  return entries;
}

/**
 * Merges a serialized share query string with external query parameters preserved from `existingSearch`.
 */
export function mergeShareQueryWithExternalParams(
  shareQuery: string,
  existingSearch: string | URLSearchParams,
): string {
  const externalEntries = extractExternalQueryEntries(existingSearch);
  if (externalEntries.length === 0) {
    return shareQuery;
  }
  const params = new URLSearchParams(shareQuery);
  for (const [key, value] of externalEntries) {
    params.append(key, value);
  }
  return params.toString();
}

/**
 * Returns true if the URL/query contains any simulator share parameter or malformed/corrupt key syntax.
 */
export function hasShareQueryParams(input: string | URLSearchParams): boolean {
  if (typeof input === "string") {
    const extracted = extractSearchString(input);
    if (extracted.query === "") {
      return extracted.hadCorruptSyntax;
    }
    if (extracted.hadCorruptSyntax || extracted.hadKeylessSegment) {
      return true;
    }
    const params = new URLSearchParams(extracted.query);
    for (const key of params.keys()) {
      if (KNOWN_QUERY_KEYS.has(key) || key.trim() === "" || !EXTERNAL_PARAM_KEY_PATTERN.test(key)) {
        return true;
      }
    }
    return false;
  }

  for (const key of input.keys()) {
    if (KNOWN_QUERY_KEYS.has(key) || key.trim() === "" || !EXTERNAL_PARAM_KEY_PATTERN.test(key)) {
      return true;
    }
  }
  return false;
}

function extractSearchString(rawInput: string): {
  readonly query: string;
  readonly hadCorruptSyntax: boolean;
  readonly hadKeylessSegment: boolean;
} {
  const trimmed = rawInput.trim();
  if (trimmed === "" || trimmed === "?") {
    return { query: "", hadCorruptSyntax: false, hadKeylessSegment: false };
  }

  let queryPart = trimmed;
  const hashIndex = queryPart.indexOf("#");
  if (hashIndex >= 0) {
    queryPart = queryPart.slice(0, hashIndex);
  }

  const questionIndex = queryPart.indexOf("?");
  if (questionIndex >= 0) {
    queryPart = queryPart.slice(questionIndex + 1);
  } else if (/^https?:\/\//i.test(queryPart) || queryPart.startsWith("/")) {
    return { query: "", hadCorruptSyntax: false, hadKeylessSegment: false };
  }

  if (queryPart === "") {
    return { query: "", hadCorruptSyntax: trimmed.includes("??"), hadKeylessSegment: false };
  }

  let hadKeylessSegment = false;
  for (const segment of queryPart.split("&")) {
    if (segment === "" || !segment.includes("=") || segment.startsWith("=")) {
      hadKeylessSegment = true;
      break;
    }
  }

  // Check for malformed percent sequences like "%E0%A4%A" or "%ZZ" before parsing
  let hadCorruptSyntax = false;
  if (/%[^0-9a-fA-F]|%[0-9a-fA-F](?![0-9a-fA-F])/.test(queryPart)) {
    hadCorruptSyntax = true;
  } else {
    try {
      decodeURIComponent(queryPart.replace(/\+/g, " "));
    } catch {
      hadCorruptSyntax = true;
    }
  }

  return { query: queryPart, hadCorruptSyntax, hadKeylessSegment };
}

/**
 * Serializes room geometry parameters and 6-slot build selections into a compact URL query string
 * (without a leading `?`).
 */
export function encodeShareState(state: ShareableSimState): string {
  const params = new URLSearchParams();
  const { room, selection } = state;

  params.set("w", String(Math.round(room.widthMm)));
  params.set("d", String(Math.round(room.depthMm)));
  params.set("h", String(Math.round(room.ceilingMm)));
  params.set("gh", String(Math.round(room.golferHeightMm)));
  params.set("hand", encodeHandedness(room.handedness));
  params.set("mt", String(Math.round(room.matThicknessMm)));
  params.set("ar", room.targetAspectRatio);
  params.set("op", room.obstacles.hasOverheadGarageOpener ? "1" : "0");

  if (room.obstacles.hasOverheadGarageOpener && room.obstacles.openerDropMm !== undefined) {
    params.set("opd", String(Math.round(room.obstacles.openerDropMm)));
  }
  if (room.obstacles.lowBeamHeightMm !== null) {
    params.set("bm", String(Math.round(room.obstacles.lowBeamHeightMm)));
  }
  if (room.obstacles.sideClearanceLeftMm > 0) {
    params.set("scl", String(Math.round(room.obstacles.sideClearanceLeftMm)));
  }
  if (room.obstacles.sideClearanceRightMm > 0) {
    params.set("scr", String(Math.round(room.obstacles.sideClearanceRightMm)));
  }

  if (selection !== undefined) {
    const slotPairs: readonly [string, string | null | undefined][] = [
      ["lm", selection.launchMonitorSlug],
      ["enc", selection.enclosureSlug],
      ["pj", selection.projectorSlug],
      ["mat", selection.matSlug],
      ["sw", selection.softwareSlug],
      ["acc", selection.accessorySlug],
    ];
    for (const [key, slug] of slotPairs) {
      if (slug !== null && slug !== undefined && slug.trim() !== "") {
        params.set(key, slug.trim().toLowerCase());
      }
    }
    const normalizedThrow = normalizeCustomThrowRatio(selection.customThrowRatio);
    if (normalizedThrow !== null) {
      params.set("tr", String(normalizedThrow));
    }
  }

  return params.toString();
}

/**
 * Safely decodes a URL, query string, or `URLSearchParams` back into a `RoomSpec` and `SimBuildSelection`.
 * Never throws on truncated, out-of-range, or malformed input — falls back missing/corrupt fields
 * to the default single-car garage preset and sets `recoveredFromPartial: true`.
 */
export function decodeShareState(input: string | URLSearchParams): DecodedShareState {
  const defaultRoom = presetToRoomSpec(ROOM_PRESETS["single-garage"]);

  let params: URLSearchParams;
  let recoveredFromPartial = false;
  const recoveredFields: string[] = [];

  if (typeof input === "string") {
    const extracted = extractSearchString(input);
    if (extracted.query === "" && !extracted.hadCorruptSyntax) {
      return {
        room: defaultRoom,
        selection: {},
        recoveredFromPartial: false,
        recoveredFields: [],
      };
    }
    if (extracted.hadCorruptSyntax || extracted.hadKeylessSegment) {
      recoveredFromPartial = true;
      recoveredFields.push("syntax");
    }
    params = new URLSearchParams(extracted.query);
  } else {
    params = input;
    if ([...params.keys()].length === 0) {
      return {
        room: defaultRoom,
        selection: {},
        recoveredFromPartial: false,
        recoveredFields: [],
      };
    }
  }

  // Detect stray/corrupted parameter keys with empty names or garbage token characters
  let hasAnyKnownKey = false;
  for (const [key] of params.entries()) {
    if (KNOWN_QUERY_KEYS.has(key)) {
      hasAnyKnownKey = true;
    } else if (key.trim() === "" || !EXTERNAL_PARAM_KEY_PATTERN.test(key)) {
      recoveredFromPartial = true;
      const fieldLabel = key || "empty_key";
      if (!recoveredFields.includes(fieldLabel)) {
        recoveredFields.push(fieldLabel);
      }
    }
  }

  // Clean initial visit carrying only external marketing/referral params (e.g. ?utm_source=reddit)
  if (!hasAnyKnownKey && !recoveredFromPartial) {
    return {
      room: defaultRoom,
      selection: {},
      recoveredFromPartial: false,
      recoveredFields: [],
    };
  }

  for (const requiredKey of CORE_REQUIRED_ROOM_KEYS) {
    if (!params.has(requiredKey)) {
      recoveredFromPartial = true;
      recoveredFields.push(requiredKey);
    }
  }

  const readIntOrFallback = (key: string, min: number, max: number, fallback: number): number => {
    const raw = params.get(key);
    if (raw === null) {
      return fallback;
    }
    const parsed = parseBoundedInt(raw, min, max);
    if (parsed === null) {
      recoveredFromPartial = true;
      if (!recoveredFields.includes(key)) {
        recoveredFields.push(key);
      }
      return fallback;
    }
    return parsed;
  };

  const widthMm = readIntOrFallback(
    "w",
    ROOM_DIMENSION_BOUNDS.widthMm.minMm,
    ROOM_DIMENSION_BOUNDS.widthMm.maxMm,
    defaultRoom.widthMm,
  );
  const depthMm = readIntOrFallback(
    "d",
    ROOM_DIMENSION_BOUNDS.depthMm.minMm,
    ROOM_DIMENSION_BOUNDS.depthMm.maxMm,
    defaultRoom.depthMm,
  );
  const ceilingMm = readIntOrFallback(
    "h",
    ROOM_DIMENSION_BOUNDS.ceilingMm.minMm,
    ROOM_DIMENSION_BOUNDS.ceilingMm.maxMm,
    defaultRoom.ceilingMm,
  );
  const golferHeightMm = readIntOrFallback(
    "gh",
    ROOM_DIMENSION_BOUNDS.golferHeightMm.minMm,
    ROOM_DIMENSION_BOUNDS.golferHeightMm.maxMm,
    defaultRoom.golferHeightMm,
  );
  const matThicknessMm = readIntOrFallback(
    "mt",
    ROOM_DIMENSION_BOUNDS.matThicknessMm.minMm,
    ROOM_DIMENSION_BOUNDS.matThicknessMm.maxMm,
    defaultRoom.matThicknessMm,
  );

  let handedness: Handedness = defaultRoom.handedness;
  const handRaw = params.get("hand");
  if (handRaw !== null) {
    const decodedHand = decodeHandedness(handRaw);
    if (decodedHand === null) {
      recoveredFromPartial = true;
      if (!recoveredFields.includes("hand")) {
        recoveredFields.push("hand");
      }
    } else {
      handedness = decodedHand;
    }
  }

  let targetAspectRatio: AspectRatioId = defaultRoom.targetAspectRatio;
  const arRaw = params.get("ar");
  if (arRaw !== null) {
    const trimmedAr = arRaw.trim();
    if (!isAspectRatioId(trimmedAr)) {
      recoveredFromPartial = true;
      if (!recoveredFields.includes("ar")) {
        recoveredFields.push("ar");
      }
    } else {
      targetAspectRatio = trimmedAr;
    }
  }

  let hasOverheadGarageOpener = defaultRoom.obstacles.hasOverheadGarageOpener;
  const opRaw = params.get("op");
  if (opRaw !== null) {
    const parsedOp = parseBooleanFlag(opRaw);
    if (parsedOp === null) {
      recoveredFromPartial = true;
      if (!recoveredFields.includes("op")) {
        recoveredFields.push("op");
      }
    } else {
      hasOverheadGarageOpener = parsedOp;
    }
  }

  let openerDropMm: number | undefined;
  const opdRaw = params.get("opd");
  if (opdRaw !== null) {
    const parsedOpd = parseBoundedInt(
      opdRaw,
      ROOM_DIMENSION_BOUNDS.openerDropMm.minMm,
      ROOM_DIMENSION_BOUNDS.openerDropMm.maxMm,
    );
    if (parsedOpd === null) {
      recoveredFromPartial = true;
      recoveredFields.push("opd");
      openerDropMm = defaultRoom.obstacles.openerDropMm;
    } else {
      openerDropMm = parsedOpd;
    }
  } else if (!params.has("op") && defaultRoom.obstacles.openerDropMm !== undefined) {
    openerDropMm = defaultRoom.obstacles.openerDropMm;
  }

  let lowBeamHeightMm: number | null = null;
  const bmRaw = params.get("bm");
  if (bmRaw !== null && bmRaw.trim().toLowerCase() !== "none" && bmRaw.trim() !== "") {
    const beamBounds = getLowBeamHeightBounds(ceilingMm);
    const parsedBm = parseBoundedInt(bmRaw, beamBounds.minMm, beamBounds.maxMm);
    if (parsedBm === null) {
      recoveredFromPartial = true;
      recoveredFields.push("bm");
    } else {
      lowBeamHeightMm = parsedBm;
    }
  } else if (bmRaw !== null && bmRaw.trim() === "") {
    recoveredFromPartial = true;
    recoveredFields.push("bm");
  }

  const sideBounds = getSideClearanceBounds(widthMm);
  const sideClearanceLeftMm = readIntOrFallback("scl", sideBounds.minMm, sideBounds.maxMm, 0);
  const sideClearanceRightMm = readIntOrFallback("scr", sideBounds.minMm, sideBounds.maxMm, 0);

  const obstacles: RoomObstaclesSpec =
    openerDropMm !== undefined
      ? {
          hasOverheadGarageOpener,
          openerDropMm,
          lowBeamHeightMm,
          sideClearanceLeftMm,
          sideClearanceRightMm,
        }
      : {
          hasOverheadGarageOpener,
          lowBeamHeightMm,
          sideClearanceLeftMm,
          sideClearanceRightMm,
        };

  const room: RoomSpec = {
    widthMm,
    depthMm,
    ceilingMm,
    golferHeightMm,
    handedness,
    matThicknessMm,
    targetAspectRatio,
    obstacles,
  };

  const readOptionalSlug = (key: string): string | undefined => {
    const raw = params.get(key);
    if (raw === null) {
      return undefined;
    }
    const valid = parseValidSlug(raw);
    if (valid === null) {
      recoveredFromPartial = true;
      recoveredFields.push(key);
      return undefined;
    }
    return valid;
  };

  const lm = readOptionalSlug("lm");
  const enc = readOptionalSlug("enc");
  const pj = readOptionalSlug("pj");
  const mat = readOptionalSlug("mat");
  const sw = readOptionalSlug("sw");
  const acc = readOptionalSlug("acc");

  let customThrowRatio: number | undefined;
  const trRaw = params.get("tr");
  if (trRaw !== null) {
    const parsedTr = parseBoundedDecimal(trRaw, CUSTOM_THROW_RATIO_BOUNDS.min, CUSTOM_THROW_RATIO_BOUNDS.max);
    if (parsedTr === null) {
      recoveredFromPartial = true;
      recoveredFields.push("tr");
    } else {
      customThrowRatio = parsedTr;
    }
  }

  const selection: SimBuildSelection = {
    ...(lm !== undefined ? { launchMonitorSlug: lm } : {}),
    ...(enc !== undefined ? { enclosureSlug: enc } : {}),
    ...(pj !== undefined ? { projectorSlug: pj } : {}),
    ...(mat !== undefined ? { matSlug: mat } : {}),
    ...(sw !== undefined ? { softwareSlug: sw } : {}),
    ...(acc !== undefined ? { accessorySlug: acc } : {}),
    ...(customThrowRatio !== undefined ? { customThrowRatio } : {}),
  };

  return {
    room,
    selection,
    recoveredFromPartial,
    recoveredFields,
  };
}

function formatDualLength(mm: number, unitSystem: "imperial" | "metric"): string {
  if (unitSystem === "metric") {
    return `${formatMeters(mm)} (${formatFeetInches(mm)})`;
  }
  return `${formatFeetInches(mm)} (${formatMeters(mm)})`;
}

function statusBadge(status: SafetyStatus): string {
  switch (status) {
    case "safe":
      return "PASS";
    case "warn":
      return "WARN";
    case "danger":
      return "CONFLICT";
  }
}

const EMPTY_CATALOG_BUNDLE: CatalogBundle = {
  generatedAt: "2026-12-07T00:00:00Z",
  brands: [],
  categories: [],
  products: [],
  softwareCompatibility: [],
  retailers: [],
  curatedVsPairs: [],
  guides: [],
  hubs: [],
  spaceRequirementPages: [],
};

/**
 * Formats a clean, idiomatic English Markdown build & space summary table ready to paste into
 * Reddit's `r/Golfsimulator` community for build feedback.
 */
export function formatRedditMarkdown(input: FormatRedditMarkdownInput): string {
  const unitSystem = input.unitSystem ?? "imperial";
  const selection = input.selection ?? input.report?.selection ?? {};

  const report: BuildCompatibilityReport | null =
    input.report ??
    (input.bundle !== undefined ? evaluateSimBuild(input.room, selection, input.bundle, unitSystem) : null);

  const effectiveRoom = report?.effectiveRoom ?? input.room;
  const roomEval = report?.roomEvaluation ?? evaluateRoom(effectiveRoom, { unitSystem });
  const { swing, optics, obstacles } = roomEval;
  const fmtDim = (mm: number) => formatDimensionByUnit(mm, unitSystem);
  const fmtSmall = (mm: number, decimals = 0) => formatSmallLengthByUnit(mm, decimals, unitSystem);
  const fmtSigned = (mm: number, decimals = 1) => formatSignedMarginByUnit(mm, decimals, unitSystem);

  const handednessLabel =
    effectiveRoom.handedness === "right"
      ? "Right-Handed"
      : effectiveRoom.handedness === "left"
        ? "Left-Handed"
        : "Both RH & LH";

  const offsetSummary =
    swing.recommendedOffsetMm === 0
      ? `Centered (${unitSystem === "metric" ? "0 cm" : "0 in"} offset)`
      : effectiveRoom.handedness === "both"
        ? `Split RH/LH (${fmtSmall(swing.recommendedOffsetMm, 1)} each side of center)`
        : `${fmtSmall(swing.recommendedOffsetMm, 1)} ${swing.offsetDirection === "left" ? "Left" : "Right"} of center`;

  const throwStr =
    formatDimensionByUnit(optics.throwMinMm, unitSystem) === formatDimensionByUnit(optics.throwMaxMm, unitSystem)
      ? formatDimensionByUnit(optics.throwMinMm, unitSystem)
      : `${formatDimensionByUnit(optics.throwMinMm, unitSystem)}–${formatDimensionByUnit(optics.throwMaxMm, unitSystem)}`;

  const lines: string[] = [
    `### Golf Simulator Room & Build Check (${fmtDim(effectiveRoom.widthMm)} W x ${fmtDim(effectiveRoom.depthMm)} D x ${fmtDim(effectiveRoom.ceilingMm)} H)`,
    "",
    "**Room & Geometry Summary**",
    `- **Interior Dimensions:** ${formatDualLength(effectiveRoom.widthMm, unitSystem)} W x ${formatDualLength(effectiveRoom.depthMm, unitSystem)} D x ${formatDualLength(effectiveRoom.ceilingMm, unitSystem)} H`,
    `- **Golfer & Mat:** ${fmtDim(effectiveRoom.golferHeightMm)} golfer · ${handednessLabel} · ${fmtSmall(effectiveRoom.matThicknessMm, 1)} mat -> **${fmtDim(swing.effectiveCeilingMm)} effective ceiling**`,
    `- **Driver Swing Margin:** [${statusBadge(swing.ceilingStatus)}] ${swing.canSwingDriver ? `Clear (${fmtSigned(swing.driverMarginMm, 1)} margin)` : `Driver Shortfall (${fmtSigned(swing.driverMarginMm, 1)} · ${swing.canSwingIrons ? "Irons OK" : "Too Low"})`}`,
    `- **Hitting Offset:** [${statusBadge(swing.lateralStatus)}] ${offsetSummary}`,
    `- **Screen & Optics:** ${optics.aspectRatio} viewable ${fmtDim(optics.screenViewableWidthMm)} x ${fmtDim(optics.screenViewableHeightMm)} (${fmtSmall(optics.rearWallBufferMm, 0)} rear buffer) · Ball ${fmtDim(optics.ballToScreenMm)} from screen · Throw ${throwStr} ([${statusBadge(optics.shadowStatus)}] ${optics.shadowStatus === "safe" ? "Zero Shadow" : optics.shadowStatus === "warn" ? "Horizontal Lens Shift Needed" : "Shadow Hazard"})`,
  ];

  if (obstacles.length > 0) {
    const obstacleNotes = obstacles.map((obs) => `${obs.title} ([${statusBadge(obs.severity)}])`).join("; ");
    lines.push(`- **Room Obstacles:** ${obstacleNotes}`);
  }

  const resolvedReport = report ?? evaluateSimBuild(effectiveRoom, selection, EMPTY_CATALOG_BUNDLE, unitSystem);
  const { resolvedProducts, tco, checks } = resolvedReport;

  const findProductCostColumns = (
    category: CategoryId,
    slug: string | null | undefined,
    fallbackSlugLabel: string | null | undefined,
  ): {
    readonly modelCell: string;
    readonly upfrontCell: string;
    readonly yr1SubCell: string;
    readonly yrs2To3Cell: string;
    readonly threeYrCell: string;
  } => {
    if (slug === null || slug === undefined || slug === "") {
      return {
        modelCell: fallbackSlugLabel ?? "*Not selected*",
        upfrontCell: "—",
        yr1SubCell: "—",
        yrs2To3Cell: "—",
        threeYrCell: "—",
      };
    }
    const matchingItems = tco.lineItems.filter((item) => item.category === category && item.productSlug === slug);
    if (matchingItems.length === 0) {
      return {
        modelCell: fallbackSlugLabel ?? `\`${slug}\``,
        upfrontCell: "TBD",
        yr1SubCell: "$0",
        yrs2To3Cell: "$0",
        threeYrCell: "TBD",
      };
    }
    const upfront = matchingItems.reduce((sum, item) => sum + item.upfrontUsd, 0);
    const yr1Sub = matchingItems.reduce((sum, item) => sum + item.year1SubscriptionUsd, 0);
    const yrs2To3 = matchingItems.reduce((sum, item) => sum + item.years2To3SubscriptionUsd, 0);
    const total3Yr = matchingItems.reduce((sum, item) => sum + item.threeYearTotalUsd, 0);
    const hasMissing = matchingItems.some((item) => item.missingMsrp === true);

    return {
      modelCell: fallbackSlugLabel ?? matchingItems[0]?.label ?? slug,
      upfrontCell: hasMissing && upfront === 0 ? "N/A" : formatUsd(upfront),
      yr1SubCell: formatUsd(yr1Sub),
      yrs2To3Cell: formatUsd(yrs2To3),
      threeYrCell: hasMissing && total3Yr === 0 ? "N/A" : formatUsd(total3Yr),
    };
  };

  const slotRows: readonly {
    readonly category: CategoryId;
    readonly slotName: string;
    readonly slug: string | null | undefined;
    readonly productName: string | null | undefined;
  }[] = [
    {
      category: "launch-monitor",
      slotName: "Launch Monitor",
      slug: selection.launchMonitorSlug,
      productName:
        resolvedProducts.launchMonitor !== null
          ? formatProductDisplayName(resolvedProducts.launchMonitor)
          : selection.launchMonitorSlug,
    },
    {
      category: "enclosure",
      slotName: "Enclosure & Screen",
      slug: selection.enclosureSlug,
      productName:
        resolvedProducts.enclosure !== null
          ? formatProductDisplayName(resolvedProducts.enclosure)
          : selection.enclosureSlug,
    },
    {
      category: "projector",
      slotName: "Projector",
      slug: selection.projectorSlug,
      productName:
        resolvedProducts.projector !== null
          ? formatProductDisplayName(resolvedProducts.projector)
          : (selection.projectorSlug ??
            (selection.customThrowRatio !== undefined && selection.customThrowRatio !== null
              ? `Custom Throw (${selection.customThrowRatio.toFixed(2)}:1)`
              : undefined)),
    },
    {
      category: "mat",
      slotName: "Hitting Mat",
      slug: selection.matSlug,
      productName: resolvedProducts.mat !== null ? formatProductDisplayName(resolvedProducts.mat) : selection.matSlug,
    },
    {
      category: "software",
      slotName: "Sim Software",
      slug: selection.softwareSlug,
      productName:
        resolvedProducts.software !== null
          ? formatProductDisplayName(resolvedProducts.software)
          : selection.softwareSlug,
    },
    {
      category: "accessory",
      slotName: "Space Mods",
      slug: selection.accessorySlug,
      productName:
        resolvedProducts.accessory !== null
          ? formatProductDisplayName(resolvedProducts.accessory)
          : selection.accessorySlug,
    },
  ];

  lines.push(
    "",
    "**Selected Build & 3-Year True Cost Breakdown**",
    "",
    "| Category | Model | Hardware / Unlock | Year-1 Subs | Years 2-3 Subs | 3-Year Total |",
    "| :--- | :--- | ---: | ---: | ---: | ---: |",
  );

  for (const row of slotRows) {
    const cols = findProductCostColumns(row.category, row.slug, row.productName);
    lines.push(
      `| ${row.slotName} | ${cols.modelCell} | ${cols.upfrontCell} | ${cols.yr1SubCell} | ${cols.yrs2To3Cell} | ${cols.threeYrCell} |`,
    );
  }

  lines.push(
    `| **Total** | **Year-1: ${formatUsd(tco.year1TotalUsd)}** | **${formatUsd(tco.upfrontHardwareUsd)}** | **${formatUsd(tco.year1SubscriptionsUsd)}** | **${formatUsd(tco.years2To3SubscriptionsUsd)}** | **${formatUsd(tco.threeYearTotalUsd)}** |`,
    "",
    "**5-Point Compatibility Check**",
  );

  for (const check of checks) {
    lines.push(`- **[${statusBadge(check.status)}] ${check.title}:** ${check.summary}`);
  }

  const footerLink =
    input.shareUrl !== undefined && input.shareUrl.trim() !== ""
      ? `[Interactive 2D Blueprint & TCO Breakdown on GolfSimWiki](${input.shareUrl.trim()})`
      : `[Calculated with GolfSimWiki Room & TCO Planner](https://golfsimwiki.com)`;

  lines.push("", `---`, `*${footerLink}*`);

  return lines.join("\n");
}
