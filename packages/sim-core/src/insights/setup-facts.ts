import { STANDARD_PARAM_KEYS, type CatalogProduct, type SoftwareCompatibilityRule } from "@golfsim/catalog";
import { getBooleanParam, getNumberParam, getParamRecord, getStringParam } from "../param-helpers";
import { formatShortModelName } from "./format";
import { resolveSpinMethod } from "./pair-verdicts";

/** One line of a launch monitor's setup checklist on its space page. */
export interface SetupFact {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

const TRACKING_TEXT: Readonly<Record<string, string>> = {
  camera: "Camera",
  photometric: "Camera",
  radar: "Radar",
  hybrid: "Radar plus camera",
  infrared: "Infrared camera",
};

const SPIN_TEXT = { measured: "Measured", calculated: "Calculated", none: "Not tracked" } as const;

function clubDataValue(product: CatalogProduct): string | null {
  const keys = STANDARD_PARAM_KEYS.launchMonitor;
  const parts: string[] = [];
  for (const [key, label] of [
    [keys.clubPath, "club path"],
    [keys.faceAngle, "face angle"],
  ] as const) {
    const record = getParamRecord(product, key);
    if (record?.status !== "present") {
      continue;
    }
    if (record.value === false || record.method === "unsupported") {
      continue;
    }
    parts.push(`${label} ${record.method === "calculated" ? "calculated" : "measured"}`);
  }
  if (parts.length === 0) {
    const anyKnown = [keys.clubPath, keys.faceAngle].some((key) => getParamRecord(product, key)?.status === "present");
    return anyKnown ? "Not tracked" : null;
  }
  const text = parts.join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}

function pushBoolean(
  facts: SetupFact[],
  product: CatalogProduct,
  key: string,
  id: string,
  label: string,
  whenTrue: string,
  whenFalse: string,
): void {
  const value = getBooleanParam(product, key);
  if (value !== null) {
    facts.push({ id, label, value: value ? whenTrue : whenFalse });
  }
}

/**
 * Model-specific setup facts that matter when planning a room: tracking type, consumables, computer,
 * putting, club data, battery, weight and which simulator programs it connects to (and which of those
 * let you aim from an off-center ball).
 */
export function buildLaunchMonitorSetupFacts(
  product: CatalogProduct,
  compatibilityRules: readonly SoftwareCompatibilityRule[],
  softwareProducts: readonly CatalogProduct[],
): SetupFact[] {
  const keys = STANDARD_PARAM_KEYS.launchMonitor;
  const facts: SetupFact[] = [];

  const tracking = getStringParam(product, keys.trackingTech);
  if (tracking !== null) {
    facts.push({ id: "tracking", label: "Tracking", value: TRACKING_TEXT[tracking] ?? tracking.replace(/_/g, " ") });
  }
  const where = getStringParam(product, keys.indoorOutdoor);
  if (where !== null) {
    facts.push({
      id: "where",
      label: "Where it works",
      value:
        where === "indoor_only" ? "Indoors only" : where === "both" ? "Indoors and outdoors" : where.replace(/_/g, " "),
    });
  }
  pushBoolean(
    facts,
    product,
    keys.requiresMarkedBalls,
    "balls",
    "Golf balls",
    "Marked balls required",
    "Standard balls",
  );
  pushBoolean(facts, product, keys.requiresClubStickers, "stickers", "Club stickers", "Required", "Not required");
  pushBoolean(facts, product, keys.requiresPc, "pc", "Computer", "PC required", "No PC required");
  pushBoolean(facts, product, keys.measuresPutting, "putting", "Putting", "Tracked", "Not tracked");

  const spin = resolveSpinMethod(product);
  if (spin !== null) {
    facts.push({ id: "spin", label: "Ball spin", value: SPIN_TEXT[spin] });
  }
  const club = clubDataValue(product);
  if (club !== null) {
    facts.push({ id: "club", label: "Club data", value: club });
  }
  const battery = getNumberParam(product, keys.batteryHours);
  if (battery !== null) {
    facts.push({ id: "battery", label: "Battery", value: `About ${String(battery)} hours` });
  }
  const weight = getNumberParam(product, keys.weightG);
  if (weight !== null) {
    const pounds = Math.round((weight / 453.592) * 10) / 10;
    const kilograms = Math.round((weight / 1000) * 100) / 100;
    facts.push({ id: "weight", label: "Weight", value: `${String(pounds)} lb (${String(kilograms)} kg)` });
  }

  const softwareBySlug = new Map(softwareProducts.map((item) => [item.slug, item]));
  const connected = compatibilityRules
    .filter((rule) => rule.launchMonitorSlug === product.slug && rule.supportLevel !== "unsupported")
    .map((rule) => softwareBySlug.get(rule.softwareSlug))
    .filter((item): item is CatalogProduct => item !== undefined)
    .sort((a, b) => formatShortModelName(a).localeCompare(formatShortModelName(b)));
  if (connected.length > 0) {
    facts.push({
      id: "software",
      label: "Simulator software",
      value: connected.map((item) => formatShortModelName(item)).join(", "),
    });
    const offsetAim = connected.filter(
      (item) => getBooleanParam(item, STANDARD_PARAM_KEYS.software.supportsOffsetAim) === true,
    );
    facts.push({
      id: "offset-aim",
      label: "Aim from an off-center ball",
      value:
        offsetAim.length > 0
          ? offsetAim.map((item) => formatShortModelName(item)).join(", ")
          : "None of its connected programs",
    });
  }

  return facts;
}
