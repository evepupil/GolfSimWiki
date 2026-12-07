import { STANDARD_PARAM_KEYS, type CatalogProduct, type CategoryDefinition, type CategoryId } from "@golfsim/catalog";
import {
  ROOM_PRESETS,
  encodeShareState,
  getNumberParam,
  presetToRoomSpec,
  type RoomSpec,
  type SimBuildSelection,
} from "@golfsim/sim-core";
import { getAllCategories, getCategoryById } from "@/lib/catalog-data";

export function formatFullModelName(product: Pick<CatalogProduct, "brandName" | "modelName">): string {
  const brand = product.brandName.trim();
  const model = product.modelName.trim();
  if (brand.length === 0 || model.toLowerCase().startsWith(brand.toLowerCase())) {
    return model;
  }
  return `${brand} ${model}`;
}

export function getCategoryRouteSlug(
  categoryId: CategoryId,
  categories?: readonly CategoryDefinition[] | undefined,
): string {
  const source = categories ?? getAllCategories();
  const match = source.find((cat) => cat.id === categoryId) ?? getCategoryById(categoryId);
  return match?.routeSlug ?? categoryId;
}

export function getCategoryHref(category: Pick<CategoryDefinition, "routeSlug">): string {
  return `/${category.routeSlug}/`;
}

export function getProductHref(
  product: Pick<CatalogProduct, "category" | "slug">,
  categories?: readonly CategoryDefinition[] | undefined,
): string {
  const routeSlug = getCategoryRouteSlug(product.category, categories);
  return `/${routeSlug}/${product.slug}/`;
}

export function buildSelectionForProduct(
  product: Pick<CatalogProduct, "category" | "slug">,
  pairedSoftwareSlug?: string | null | undefined,
): SimBuildSelection {
  const swPatch =
    pairedSoftwareSlug !== undefined && pairedSoftwareSlug !== null && pairedSoftwareSlug !== ""
      ? { softwareSlug: pairedSoftwareSlug }
      : {};

  switch (product.category) {
    case "launch-monitor":
      return { launchMonitorSlug: product.slug, ...swPatch };
    case "enclosure":
      return { enclosureSlug: product.slug, ...swPatch };
    case "projector":
      return { projectorSlug: product.slug, ...swPatch };
    case "mat":
      return { matSlug: product.slug, ...swPatch };
    case "software":
      return { softwareSlug: product.slug };
    case "accessory":
      return { accessorySlug: product.slug, ...swPatch };
  }
}

export interface ProductSpatialThresholds {
  readonly minWidthMm: number | null;
  readonly minDepthMm: number | null;
  readonly minCeilingMm: number | null;
  readonly label: string;
}

export function extractProductSpatialThresholds(product: CatalogProduct): ProductSpatialThresholds {
  if (product.category === "launch-monitor") {
    return {
      minWidthMm: getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomWidthMm),
      minDepthMm: getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minRoomDepthMm),
      minCeilingMm: getNumberParam(product, STANDARD_PARAM_KEYS.launchMonitor.minCeilingHeightMm),
      label: "Min Room Clearance",
    };
  }

  if (product.category === "enclosure") {
    const outerWidthMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerWidthMm);
    const outerDepthMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerDepthMm);
    const rearBufferMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.rearWallBufferMm) ?? 305;
    const outerHeightMm = getNumberParam(product, STANDARD_PARAM_KEYS.enclosure.outerHeightMm);
    return {
      minWidthMm: outerWidthMm,
      minDepthMm: outerDepthMm !== null ? outerDepthMm + rearBufferMm : null,
      minCeilingMm: outerHeightMm,
      label: "Outer Frame Footprint",
    };
  }

  if (product.category === "mat") {
    return {
      minWidthMm: getNumberParam(product, STANDARD_PARAM_KEYS.mat.matWidthMm),
      minDepthMm: getNumberParam(product, STANDARD_PARAM_KEYS.mat.matLengthMm),
      minCeilingMm: null,
      label: "Mat Footprint",
    };
  }

  return {
    minWidthMm: null,
    minDepthMm: null,
    minCeilingMm: null,
    label: "Room Fit Check",
  };
}

export function buildDefaultRoomForProduct(product: CatalogProduct): RoomSpec {
  const baseRoom = presetToRoomSpec(ROOM_PRESETS["single-garage"]);
  const thresholds = extractProductSpatialThresholds(product);

  const widthMm =
    thresholds.minWidthMm !== null ? Math.max(baseRoom.widthMm, Math.round(thresholds.minWidthMm)) : baseRoom.widthMm;
  const depthMm =
    thresholds.minDepthMm !== null ? Math.max(baseRoom.depthMm, Math.round(thresholds.minDepthMm)) : baseRoom.depthMm;
  const ceilingMm =
    thresholds.minCeilingMm !== null
      ? Math.max(baseRoom.ceilingMm, Math.round(thresholds.minCeilingMm))
      : baseRoom.ceilingMm;

  const matThickness =
    product.category === "mat"
      ? (getNumberParam(product, STANDARD_PARAM_KEYS.mat.totalThicknessMm) ?? baseRoom.matThicknessMm)
      : baseRoom.matThicknessMm;

  return {
    ...baseRoom,
    widthMm,
    depthMm,
    ceilingMm,
    matThicknessMm: Math.round(matThickness),
    obstacles: {
      ...baseRoom.obstacles,
      hasOverheadGarageOpener: false,
    },
  };
}

export function buildCalculatorHrefForProduct(product: CatalogProduct, customRoom?: RoomSpec | undefined): string {
  const room = customRoom ?? buildDefaultRoomForProduct(product);
  const selection = buildSelectionForProduct(product);
  return `/calculator/?${encodeShareState({ room, selection })}`;
}

export function buildSimBuilderHrefForProduct(
  product: CatalogProduct,
  pairedSoftwareSlug?: string | null | undefined,
  customRoom?: RoomSpec | undefined,
): string {
  const room = customRoom ?? buildDefaultRoomForProduct(product);
  const selection = buildSelectionForProduct(product, pairedSoftwareSlug);
  return `/builder/?${encodeShareState({ room, selection })}`;
}
