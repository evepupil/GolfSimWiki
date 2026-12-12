import { STANDARD_PARAM_KEYS, formatUsd, type CatalogProduct, type CategoryId } from "@golfsim/catalog";
import {
  REFERENCE_SCREENS,
  buildLaunchMonitorSpaceProfile,
  buildProjectorThrowProfile,
  formatDualLength,
  formatFeetInches,
  getBooleanParam,
  getNumberParam,
  getStringParam,
  resolveSpinMethod,
  type SpinMethod,
} from "@golfsim/sim-core";

/** One column of a guide's side-by-side table; `value` returns display text (em dash when unknown). */
export interface GuideColumn {
  readonly header: string;
  readonly value: (product: CatalogProduct) => string;
}

const UNKNOWN = "—";

const PLACEMENT_TEXT: Readonly<Record<string, string>> = {
  behind_ball: "Behind the ball",
  side_of_ball: "Beside the ball",
  overhead: "Ceiling mount",
};

const SPIN_TEXT: Readonly<Record<SpinMethod, string>> = {
  measured: "Measured",
  calculated: "Calculated",
  none: "Not tracked",
};

function yesNo(value: boolean | null): string {
  if (value === null) {
    return UNKNOWN;
  }
  return value ? "Yes" : "No";
}

function humanize(value: string | null): string {
  return value === null ? UNKNOWN : value.replace(/_/g, " ");
}

const priceColumn: GuideColumn = {
  header: "List price",
  value: (product) => (product.msrpUsd !== null && product.msrpUsd > 0 ? formatUsd(product.msrpUsd) : UNKNOWN),
};

/** Reference screen for the projector distance column (10 ft wide 4:3). */
const GUIDE_SCREEN = REFERENCE_SCREENS[1];

const COLUMNS_BY_CATEGORY: Readonly<Partial<Record<CategoryId, readonly GuideColumn[]>>> = {
  "launch-monitor": [
    priceColumn,
    { header: "Placement", value: (p) => PLACEMENT_TEXT[buildLaunchMonitorSpaceProfile(p).placement] ?? UNKNOWN },
    { header: "Depth to plan", value: (p) => formatDualLength(buildLaunchMonitorSpaceProfile(p).planningDepthMm) },
    {
      header: "Published min. ceiling",
      value: (p) => {
        const mm = getNumberParam(p, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm);
        return mm === null ? "Not published" : formatDualLength(mm);
      },
    },
    {
      header: "Spin",
      value: (p) => {
        const method = resolveSpinMethod(p);
        return method === null ? UNKNOWN : SPIN_TEXT[method];
      },
    },
    {
      header: "Lefty without moving",
      value: (p) => yesNo(getBooleanParam(p, STANDARD_PARAM_KEYS.launchMonitor.bothHandsSeamless)),
    },
  ],
  projector: [
    priceColumn,
    {
      header: "Throw ratio",
      value: (p) => {
        const profile = buildProjectorThrowProfile(p);
        if (profile === null) {
          return UNKNOWN;
        }
        return profile.hasZoom
          ? `${profile.throwRatioMin.toFixed(2)}–${profile.throwRatioMax.toFixed(2)}`
          : profile.throwRatioMin.toFixed(2);
      },
    },
    {
      header: GUIDE_SCREEN !== undefined ? `Distance, ${GUIDE_SCREEN.label} screen` : "Distance",
      value: (p) => {
        const row = buildProjectorThrowProfile(p)?.rows.find((item) => item.screenId === GUIDE_SCREEN?.id);
        if (row === undefined) {
          return UNKNOWN;
        }
        return row.maxDistanceMm - row.minDistanceMm < 13
          ? formatDualLength(row.minDistanceMm)
          : `${formatFeetInches(row.minDistanceMm)}–${formatFeetInches(row.maxDistanceMm)}`;
      },
    },
    {
      header: "Brightness",
      value: (p) => {
        const lumens = getNumberParam(p, STANDARD_PARAM_KEYS.projector.brightnessLumens);
        return lumens === null ? UNKNOWN : `${lumens.toLocaleString("en-US")} lm`;
      },
    },
    {
      header: "Horizontal lens shift",
      value: (p) => yesNo(getBooleanParam(p, STANDARD_PARAM_KEYS.projector.supportsHorizontalLensShift)),
    },
  ],
  mat: [
    priceColumn,
    {
      header: "Thickness",
      value: (p) => {
        const mm = getNumberParam(p, STANDARD_PARAM_KEYS.mat.totalThicknessMm);
        return mm === null ? UNKNOWN : `${(mm / 25.4).toFixed(2)} in (${String(Math.round(mm))} mm)`;
      },
    },
    {
      header: "Size",
      value: (p) => {
        const width = getNumberParam(p, STANDARD_PARAM_KEYS.mat.matWidthMm);
        const length = getNumberParam(p, STANDARD_PARAM_KEYS.mat.matLengthMm);
        return width === null || length === null ? UNKNOWN : `${formatFeetInches(width)} x ${formatFeetInches(length)}`;
      },
    },
    {
      header: "Ambidextrous stance",
      value: (p) => yesNo(getBooleanParam(p, STANDARD_PARAM_KEYS.mat.stanceAmbidextrous)),
    },
  ],
  accessory: [
    priceColumn,
    { header: "Type", value: (p) => humanize(getStringParam(p, STANDARD_PARAM_KEYS.accessory.accessoryKind)) },
  ],
};

export function getGuideColumns(category: CategoryId): readonly GuideColumn[] {
  return COLUMNS_BY_CATEGORY[category] ?? [priceColumn];
}
