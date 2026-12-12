/**
 * 全仓跨层共享核心类型契约（L1 ~ L6 共用）。
 * 物理长度统一以整数毫米（mm）存储，重量统一以克（g）存储，金额统一以美元（USD）存储。
 */

export const CATEGORY_IDS = ["launch-monitor", "projector", "enclosure", "mat", "software", "accessory"] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export type UnitSystem = "imperial" | "metric";

export type CanonicalUnit = "mm" | "g" | "usd" | "lumens" | "ratio" | "hours" | "year" | "db" | "count" | null;

/** 缺失参数三分法：官方未公开 / 多处官方说法不一 / 该机型不适用 */
export type MissingReason = "not_disclosed" | "conflicting" | "not_applicable";

/** 来源权威度级别：品牌官网 > 官方说明书 > 授权零售商 > 第三方实测 */
export type SourceKind = "official" | "manual" | "retailer" | "review";

/** 发射监测仪核心指标获取方式：硬件实测 / 算法推算 / 不支持 */
export type MetricMethod = "measured" | "calculated" | "unsupported";

export type AvailabilityStatus = "current" | "discontinued" | "upcoming";

export type AspectRatioId = "4:3" | "16:9" | "16:10" | "1:1";

export type ParameterType = "number" | "boolean" | "enum" | "multi_enum" | "text";

export interface ParameterGroupDefinition {
  readonly key: string;
  readonly label: string;
}

export interface ParameterDefinition {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: string;
  readonly type: ParameterType;
  readonly unit: CanonicalUnit;
  readonly options?: readonly string[];
  readonly filterable?: boolean;
  readonly sortable?: boolean;
  readonly preferredDirection?: "higher" | "lower";
  readonly supportsMeasurementMethod?: boolean;
}

export interface CategoryDefinition {
  readonly id: CategoryId;
  readonly name: string;
  readonly singularName: string;
  readonly pluralName: string;
  readonly routeSlug: string;
  readonly description: string;
  readonly groups: readonly ParameterGroupDefinition[];
  readonly parameters: readonly ParameterDefinition[];
}

export interface SourceCitation {
  readonly url: string;
  readonly kind: SourceKind;
  readonly checkedAt: string;
  readonly excerpt?: string;
}

export type ParameterPrimitiveValue = number | boolean | string | readonly string[];

export type ParameterValueRecord =
  | {
      readonly status: "present";
      readonly value: ParameterPrimitiveValue;
      readonly rawText?: string;
      readonly method?: MetricMethod;
      readonly source: SourceCitation;
    }
  | {
      readonly status: "missing";
      readonly reason: MissingReason;
      readonly note?: string;
      readonly sources?: readonly SourceCitation[];
    };

export interface RetailerListing {
  readonly retailerId: string;
  readonly url: string;
  readonly label?: string;
  readonly checkedAt: string;
}

export interface RetailerConfig {
  readonly id: string;
  readonly name: string;
  readonly domains: readonly string[];
  readonly priority: number;
  readonly affiliateParamName?: string;
  readonly affiliateTag: string;
  readonly urlTemplate?: string;
}

/** 监测仪与模拟球场软件跨品类直连兼容与捆绑年费规则 */
export interface SoftwareCompatibilityRule {
  readonly launchMonitorSlug: string;
  readonly softwareSlug: string;
  readonly supportLevel: "native" | "official_bridge" | "unsupported";
  readonly requiredVendorTierName: string | null;
  readonly requiredVendorAnnualUsd: number;
  readonly oneTimeUnlockUsd: number;
  readonly note?: string;
  readonly source: SourceCitation;
}

export interface BrandRecord {
  readonly slug: string;
  readonly name: string;
  readonly country?: string;
  readonly websiteUrl: string;
}

export interface ProductImageMeta {
  readonly sha256: string;
  readonly publicPath: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly sourceUrl: string;
}

export type SoftwareBillingMode = "free" | "annual" | "one_time" | "hybrid";

export interface CatalogProduct {
  readonly slug: string;
  readonly category: CategoryId;
  readonly brandSlug: string;
  readonly brandName: string;
  readonly modelName: string;
  readonly availability: AvailabilityStatus;
  readonly releaseYear: number | null;
  readonly predecessorSlug: string | null;
  readonly msrpUsd: number | null;
  readonly msrpSource: SourceCitation | null;
  /** 不连接第三方软件时，使用设备自身核心模拟/基础功能所需的最低官方年费（免费填 0） */
  readonly baseVendorAnnualUsd: number;
  /** 仅针对模拟软件品类：软件自身计费方式、年费与买断价 */
  readonly softwareBillingMode?: SoftwareBillingMode;
  readonly softwareAnnualUsd?: number;
  readonly softwareLifetimeUsd?: number | null;
  readonly summaryFact?: string;
  readonly lastVerifiedAt: string;
  readonly images: readonly ProductImageMeta[];
  readonly parameters: Readonly<Record<string, ParameterValueRecord>>;
  readonly retailerListings: readonly RetailerListing[];
}

export interface CuratedVsPair {
  readonly slug: string;
  readonly category: CategoryId;
  readonly productASlug: string;
  readonly productBSlug: string;
  readonly headline: string;
  /** Last editorial change (ISO date); sitemap lastmod takes the later of this and the models' verification. */
  readonly updatedAt?: string;
}

export interface GuideTopic {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly category: CategoryId;
  readonly filterPreset: Readonly<Record<string, string | number | boolean>>;
  /** Editorial opening paragraph shown under the computed answer (no hard-coded spec numbers). */
  readonly intro?: string;
  /** Scenario-specific buying or setup tips. */
  readonly tips?: readonly string[];
  /** Last editorial change (ISO date). */
  readonly updatedAt?: string;
}

/** Topic hubs pair hand-written explanations with computed tables; `topic` selects the data blocks. */
export const HUB_TOPIC_IDS = ["ceiling-height", "room-size", "garage", "projector-distance"] as const;
export type HubTopicId = (typeof HUB_TOPIC_IDS)[number];

export interface EditorialSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

export interface EditorialFaq {
  readonly question: string;
  readonly answer: string;
}

export interface TopicHub {
  readonly slug: string;
  readonly topic: HubTopicId;
  readonly title: string;
  /** Meta description (also the lede under the H1). */
  readonly description: string;
  readonly intro: string;
  readonly sections: readonly EditorialSection[];
  readonly faq: readonly EditorialFaq[];
  /** Last editorial change (ISO date). */
  readonly updatedAt?: string;
}

/** Whitelist of launch monitors that get a dedicated /<category>/<slug>/space-requirements/ page. */
export interface SpaceRequirementPage {
  readonly productSlug: string;
  /** Last change to the page template or content (ISO date). */
  readonly updatedAt?: string;
}

export interface CatalogBundle {
  readonly generatedAt: string;
  readonly brands: readonly BrandRecord[];
  readonly categories: readonly CategoryDefinition[];
  readonly products: readonly CatalogProduct[];
  readonly softwareCompatibility: readonly SoftwareCompatibilityRule[];
  readonly retailers: readonly RetailerConfig[];
  readonly curatedVsPairs: readonly CuratedVsPair[];
  readonly guides: readonly GuideTopic[];
  readonly hubs: readonly TopicHub[];
  readonly spaceRequirementPages: readonly SpaceRequirementPage[];
}

/**
 * 跨包计算统一引用的标准参数键名常量，禁止在 L2/L6 散落硬编码不同拼写。
 */
export const STANDARD_PARAM_KEYS = {
  launchMonitor: {
    trackingTech: "tracking_tech",
    placement: "placement",
    minRoomWidthMm: "min_room_width_mm",
    minRoomDepthMm: "min_room_depth_mm",
    minCeilingHeightMm: "min_ceiling_height_mm",
    ballToScreenMinMm: "ball_to_screen_min_mm",
    unitToBallMinMm: "unit_to_ball_min_mm",
    hittingZoneWidthMm: "hitting_zone_width_mm",
    hittingZoneLengthMm: "hitting_zone_length_mm",
    bothHandsSeamless: "both_hands_seamless",
    supportsOffsetCalibration: "supports_offset_calibration",
    requiresMarkedBalls: "requires_marked_balls",
    requiresClubStickers: "requires_club_stickers",
    indoorOutdoor: "indoor_outdoor",
    requiresPc: "requires_pc",
    measuresPutting: "measures_putting",
    spinRate: "spin_rate",
    spinAxis: "spin_axis",
    clubPath: "club_path",
    faceAngle: "face_angle",
    weightG: "weight_g",
    batteryHours: "battery_hours",
  },
  projector: {
    throwRatioMin: "throw_ratio_min",
    throwRatioMax: "throw_ratio_max",
    brightnessLumens: "brightness_lumens",
    nativeResolution: "native_resolution",
    nativeAspectRatio: "native_aspect_ratio",
    supportsHorizontalLensShift: "supports_horizontal_lens_shift",
    supportsVerticalLensShift: "supports_vertical_lens_shift",
    supportsCornerKeystone: "supports_corner_keystone",
    lightSource: "light_source",
    mountTypes: "mount_types",
  },
  enclosure: {
    enclosureType: "enclosure_type",
    outerWidthMm: "outer_width_mm",
    outerDepthMm: "outer_depth_mm",
    outerHeightMm: "outer_height_mm",
    viewableWidthMm: "viewable_width_mm",
    viewableHeightMm: "viewable_height_mm",
    aspectRatio: "aspect_ratio",
    rearWallBufferMm: "rear_wall_buffer_mm",
    screenLayers: "screen_layers",
    noiseRating: "noise_rating",
  },
  mat: {
    matWidthMm: "mat_width_mm",
    matLengthMm: "mat_length_mm",
    totalThicknessMm: "total_thickness_mm",
    jointProtection: "joint_protection",
    replaceableHittingStrip: "replaceable_hitting_strip",
    stanceAmbidextrous: "stance_ambidextrous",
  },
  software: {
    supportedPlatforms: "supported_platforms",
    minGpuTier: "min_gpu_tier",
    supportsOffsetAim: "supports_offset_aim",
    courseCount: "course_count",
  },
  accessory: {
    accessoryKind: "accessory_kind",
    solvesObstacle: "solves_obstacle",
    requiredSideClearanceMm: "required_side_clearance_mm",
  },
} as const;
