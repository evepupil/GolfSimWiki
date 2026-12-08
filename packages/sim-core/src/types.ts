import type {
  AspectRatioId,
  CatalogBundle,
  CatalogProduct,
  CategoryId,
  SoftwareBillingMode,
  SoftwareCompatibilityRule,
  UnitSystem,
} from "@golfsim/catalog";

export type Handedness = "right" | "left" | "both";

export type SafetyStatus = "safe" | "warn" | "danger";

export type OffsetDirection = "right" | "left" | "none";

export type RoomPresetId = "single-garage" | "double-garage" | "basement" | "spare-room";

export interface RoomObstaclesSpec {
  readonly hasOverheadGarageOpener: boolean;
  readonly openerDropMm?: number;
  readonly lowBeamHeightMm: number | null;
  readonly sideClearanceLeftMm: number;
  readonly sideClearanceRightMm: number;
}

export interface RoomSpec {
  readonly widthMm: number;
  readonly depthMm: number;
  readonly ceilingMm: number;
  readonly golferHeightMm: number;
  readonly handedness: Handedness;
  readonly matThicknessMm: number;
  readonly targetAspectRatio: AspectRatioId;
  readonly obstacles: RoomObstaclesSpec;
}

export interface RoomPreset extends RoomSpec {
  readonly id: RoomPresetId;
  readonly label: string;
  readonly dimensionsLabel: string;
}

/**
 * Built-in common residential golf simulator room presets.
 * All dimensions are stored in integer millimeters:
 * - single-garage: 10' W x 18' D x 9'0" H (3048 x 5486 x 2743 mm), overhead opener enabled by default
 * - double-garage: 18' W x 20' D x 9'6" H (5486 x 6096 x 2896 mm)
 * - basement:      12' W x 16' D x 8'6" H (3658 x 4877 x 2591 mm)
 * - spare-room:    11' W x 14' D x 9'0" H (3353 x 4267 x 2743 mm)
 */
export const ROOM_PRESETS: Readonly<Record<RoomPresetId, RoomPreset>> = {
  "single-garage": {
    id: "single-garage",
    label: "Single Garage",
    dimensionsLabel: "10' W x 18' D x 9' H",
    widthMm: 3048,
    depthMm: 5486,
    ceilingMm: 2743,
    golferHeightMm: 1803,
    handedness: "right",
    matThicknessMm: 38,
    targetAspectRatio: "4:3",
    obstacles: {
      hasOverheadGarageOpener: true,
      openerDropMm: 305,
      lowBeamHeightMm: null,
      sideClearanceLeftMm: 0,
      sideClearanceRightMm: 0,
    },
  },
  "double-garage": {
    id: "double-garage",
    label: "Double Garage",
    dimensionsLabel: "18' W x 20' D x 9'6\" H",
    widthMm: 5486,
    depthMm: 6096,
    ceilingMm: 2896,
    golferHeightMm: 1803,
    handedness: "right",
    matThicknessMm: 38,
    targetAspectRatio: "16:9",
    obstacles: {
      hasOverheadGarageOpener: false,
      lowBeamHeightMm: null,
      sideClearanceLeftMm: 0,
      sideClearanceRightMm: 0,
    },
  },
  basement: {
    id: "basement",
    label: "Basement",
    dimensionsLabel: "12' W x 16' D x 8'6\" H",
    widthMm: 3658,
    depthMm: 4877,
    ceilingMm: 2591,
    golferHeightMm: 1803,
    handedness: "right",
    matThicknessMm: 38,
    targetAspectRatio: "16:10",
    obstacles: {
      hasOverheadGarageOpener: false,
      lowBeamHeightMm: null,
      sideClearanceLeftMm: 0,
      sideClearanceRightMm: 0,
    },
  },
  "spare-room": {
    id: "spare-room",
    label: "Spare Room",
    dimensionsLabel: "11' W x 14' D x 9' H",
    widthMm: 3353,
    depthMm: 4267,
    ceilingMm: 2743,
    golferHeightMm: 1803,
    handedness: "right",
    matThicknessMm: 38,
    targetAspectRatio: "4:3",
    obstacles: {
      hasOverheadGarageOpener: false,
      lowBeamHeightMm: null,
      sideClearanceLeftMm: 0,
      sideClearanceRightMm: 0,
    },
  },
} as const;

export interface SwingClearanceResult {
  /** Room ceiling height minus hitting mat thickness (mm). */
  readonly effectiveCeilingMm: number;
  /** Minimum critical net ceiling height above mat to swing driver without impact (mm). */
  readonly driverMinCeilingMm: number;
  /** Comfortable net ceiling height above mat for anxiety-free driver swing (mm). */
  readonly driverComfortCeilingMm: number;
  /** Minimum critical net ceiling height above mat for mid/short irons (mm). */
  readonly ironMinCeilingMm: number;
  /** Comfortable net ceiling height above mat for irons (mm). */
  readonly ironComfortCeilingMm: number;
  /** Signed margin relative to driverMinCeilingMm: effectiveCeilingMm - driverMinCeilingMm (mm). */
  readonly driverMarginMm: number;
  /** Signed margin relative to driverComfortCeilingMm (mm). */
  readonly driverComfortMarginMm: number;
  /** Signed margin relative to ironMinCeilingMm (mm). */
  readonly ironMarginMm: number;
  readonly canSwingDriver: boolean;
  readonly canSwingIrons: boolean;
  readonly ceilingStatus: SafetyStatus;
  /** Net usable horizontal width after deducting left/right wall clearances (mm). */
  readonly usableWidthMm: number;
  /** Center X coordinate of the usable hitting bay in top-view coordinates (mm from left wall). */
  readonly usableCenterXMm: number;
  /** Recommended ball X coordinate in top-view coordinates (mm from left wall). */
  readonly hittingPointXMm: number;
  /** Recommended ball X coordinate for a right-handed golfer (right-shifted in dual-tee both mode). */
  readonly rightHandedPointXMm: number;
  /** Recommended ball X coordinate for a left-handed golfer (left-shifted in dual-tee both mode). */
  readonly leftHandedPointXMm: number;
  /** Distance from ball to the usable left boundary (mm). */
  readonly leftClearanceFromBallMm: number;
  /** Distance from ball to the usable right boundary (mm). */
  readonly rightClearanceFromBallMm: number;
  /** Lateral shift away from usable bay center required for safe backswing clearance (mm, >= 0). */
  readonly recommendedOffsetMm: number;
  /** Direction to shift the ball relative to screen center when facing the impact screen. */
  readonly offsetDirection: OffsetDirection;
  /** True when usable width >= 4267 mm (14 ft), allowing RH and LH golfers to share a center tee. */
  readonly bothHandsCenterViable: boolean;
  /** True when RH and LH golfers must hit from separate offset positions rather than one center spot. */
  readonly requiresDualHittingPositions: boolean;
  readonly lateralStatus: SafetyStatus;
  readonly overallStatus: SafetyStatus;
}

export type ObstacleKind = "overhead_garage_opener" | "low_beam_or_duct" | "side_clearance_squeeze";

export type SuggestedAccessoryKind = "jackshaft_opener" | "ceiling_baffle" | null;

export interface ObstacleConflict {
  readonly kind: ObstacleKind;
  readonly severity: "warn" | "danger";
  readonly title: string;
  readonly detail: string;
  readonly clearanceHeightMm?: number;
  readonly shortfallMm?: number;
  readonly suggestedAccessoryKind: SuggestedAccessoryKind;
}

export interface OpticsCalculationOptions {
  readonly enclosure?: CatalogProduct | null;
  readonly projector?: CatalogProduct | null;
  readonly launchMonitor?: CatalogProduct | null;
  readonly customThrowRatio?: number | null;
  readonly unitSystem?: UnitSystem;
}

export interface OverheadProjectorCollision {
  readonly status: SafetyStatus;
  /** Signed horizontal depth gap between overhead launch monitor and ceiling projector (mm); negative means overlap. */
  readonly gapMm: number;
  /** Overhead launch monitor depth interval [startYMm, endYMm] from front wall. */
  readonly monitorDepthRangeMm: readonly [number, number];
  /** Ceiling projector depth interval [startYMm, endYMm] from front wall. */
  readonly projectorDepthRangeMm: readonly [number, number];
  /** True when a zoom projector has at least one non-overlapping throw distance in its zoom range. */
  readonly zoomCanAvoid: boolean;
  readonly detail: string;
}

export interface OpticsLayoutResult {
  readonly aspectRatio: AspectRatioId;
  /** Safety air gap between front room wall (y = 0) and impact screen surface (mm). */
  readonly rearWallBufferMm: number;
  /** Y coordinate of the impact screen surface measured from the front wall (mm). */
  readonly screenPlaneYMm: number;
  readonly enclosureOuterWidthMm: number;
  readonly enclosureOuterHeightMm: number;
  readonly enclosureOuterDepthMm: number;
  readonly screenViewableWidthMm: number;
  readonly screenViewableHeightMm: number;
  readonly enclosureFitsRoom: boolean;
  /** Ratio of viewable screen area to usable front wall area (0..1). */
  readonly wallFillRatio: number;
  /** Ratio of projected active image area on screen accounting for native vs target aspect ratio (0..1). */
  readonly aspectFillRatio: number;
  /** Recommended ball-to-screen flight distance (mm). */
  readonly ballToScreenMm: number;
  /** Y coordinate of the ball measured from the front wall: screenPlaneYMm + ballToScreenMm (mm). */
  readonly ballYMm: number;
  /** Remaining room depth behind the ball to the rear wall: depthMm - ballYMm (mm). */
  readonly availableBehindBallMm: number;
  readonly depthStatus: SafetyStatus;
  readonly throwRatioMin: number;
  readonly throwRatioMax: number;
  /** Minimum horizontal throw distance from screen plane (mm). */
  readonly throwMinMm: number;
  /** Maximum horizontal throw distance from screen plane (mm). */
  readonly throwMaxMm: number;
  /** Recommended ceiling mount horizontal distance from screen plane (mm). */
  readonly recommendedMountThrowMm: number;
  readonly throwFitsRoomDepth: boolean;
  /** Height of projector lens from floor: ceilingMm - 180 (mm). */
  readonly projectorLensHeightMm: number;
  /** Golfer shoulder/upper-torso shadow cutoff height from floor: matThicknessMm + golferHeightMm * 0.88 (mm). */
  readonly golferShoulderHeightMm: number;
  /** True when the recommended mount distance sits behind the hitting line (recommendedMountThrowMm > ballToScreenMm). */
  readonly mountedBehindGolfer: boolean;
  /** Height of the bottom projection ray when crossing the hitting plane (mm from floor). */
  readonly bottomRayHeightAtGolferMm: number;
  readonly supportsHorizontalLensShift: boolean;
  readonly requiresHorizontalLensShift: boolean;
  readonly shadowStatus: SafetyStatus;
  /** Vertical launch angle (degrees) used for high-lofted lob wedge ceiling/projector strike checking. */
  readonly wedgeLaunchAngleDeg: number;
  /** True when a 55° lob wedge shot hits the bare room ceiling before reaching the enclosure top canopy. */
  readonly wedgeHitsBareCeiling: boolean;
  /** True when a 55° lob wedge shot intersects an exposed ceiling-mounted projector housing ahead of the canopy. */
  readonly wedgeHitsProjector: boolean;
  /** True when layout uses a user-supplied custom throw ratio (with no catalog projector selected). */
  readonly isCustomThrowRatio: boolean;
  /** Ceiling depth interference result when an overhead launch monitor and ceiling projector share centerline depth. */
  readonly overheadMonitorCollision: OverheadProjectorCollision | null;
  readonly opticsStatus: SafetyStatus;
}

export interface BlueprintPoint {
  readonly xMm: number;
  readonly yMm: number;
}

export interface BlueprintLine {
  readonly x1Mm: number;
  readonly y1Mm: number;
  readonly x2Mm: number;
  readonly y2Mm: number;
}

export interface BlueprintRect {
  readonly xMm: number;
  readonly yMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
}

export interface BlueprintPolygon {
  readonly points: readonly BlueprintPoint[];
}

export interface BlueprintHittingPoint extends BlueprintPoint {
  readonly handedness: Handedness;
}

export interface BlueprintOffsetIndicator {
  readonly fromXMm: number;
  readonly toXMm: number;
  readonly yMm: number;
  readonly offsetMm: number;
  readonly direction: OffsetDirection;
  /** True when both RH and LH golfers require split hitting points on opposite sides of center. */
  readonly isBidirectional: boolean;
  readonly label: string;
}

export interface BlueprintSwingEnvelopeTop {
  readonly centerXMm: number;
  readonly centerYMm: number;
  readonly radiusXMm: number;
  readonly radiusYMm: number;
  readonly status: SafetyStatus;
}

export interface BlueprintSwingArcSide {
  readonly centerXMm: number;
  /** Unclamped apex Y coordinate in side-view space (negative when driver arc pierces ceiling). */
  readonly peakYMm: number;
  /** Millimeters the driver swing arc exceeds above the ceiling (0 when driver clears ceiling). */
  readonly ceilingOvershootMm: number;
  readonly requiredCeilingFromFloorMm: number;
  readonly radiusMm: number;
  readonly status: SafetyStatus;
  readonly startPoint: BlueprintPoint;
  readonly apexPoint: BlueprintPoint;
  readonly endPoint: BlueprintPoint;
  readonly controlPoints: readonly [BlueprintPoint, BlueprintPoint, BlueprintPoint, BlueprintPoint];
}

export interface BlueprintGolferSilhouetteSide {
  readonly xMm: number;
  readonly footYMm: number;
  readonly shoulderYMm: number;
  readonly headTopYMm: number;
  readonly heightMm: number;
}

export interface BlueprintObstacleShape {
  readonly kind: ObstacleKind;
  readonly severity: "warn" | "danger";
  readonly rect: BlueprintRect;
  readonly label: string;
}

export type LaunchMonitorPlacementKind = "rear" | "side" | "overhead" | "generic";

export interface BlueprintDeviceZone {
  readonly label: string;
  readonly rect: BlueprintRect;
  readonly status: SafetyStatus;
}

export interface BlueprintLaunchMonitorPlacement {
  readonly placementKind: LaunchMonitorPlacementKind;
  readonly label: string;
  readonly rect: BlueprintRect;
  readonly status: SafetyStatus;
  /** Distance between the launch monitor unit (or overhead mount) and ball (mm); null for generic placeholder. */
  readonly unitToBallMm: number | null;
  /** True when unitToBallMm uses category defaults because manufacturer placement distance is not disclosed. */
  readonly isDistanceEstimated: boolean;
  /** Ceiling mounting height from floor for overhead units (mm); null for floor monitors. */
  readonly mountHeightMm: number | null;
  /** Formatted placement distance callout (e.g. "6' 6\" behind ball", "16\" beside ball", "3' 6\" ahead / 9' 0\" mount"). */
  readonly distanceLabel: string | null;
  /** Disclosed manufacturer hitting zone rectangle centered on ball (mm), when both width and length are published. */
  readonly hittingZoneRect: BlueprintRect | null;
  readonly hittingZoneWidthMm: number | null;
  readonly hittingZoneLengthMm: number | null;
  /** Formatted hitting zone dimensions (e.g. "28\" × 21\" Zone"). */
  readonly hittingZoneLabel: string | null;
  /** Measurement cue line connecting launch monitor placement to the ball point. */
  readonly distanceAnchorLine: BlueprintLine | null;
  /** Side-view footprint rectangle (ceiling-mounted overhead monitor or floor-standing rear radar). */
  readonly sideRect: BlueprintRect | null;
}

export interface BlueprintAnnotation {
  readonly id: string;
  readonly xMm: number;
  readonly yMm: number;
  readonly text: string;
  readonly status?: SafetyStatus;
}

/**
 * Top-view 2D geometry in integer millimeters.
 * Coordinate system (looking straight down, facing the impact screen at the top):
 * - xMm: 0 at Left Wall -> room.widthMm at Right Wall
 * - yMm: 0 at Front Impact Wall (behind screen) -> room.depthMm at Rear Wall
 */
export interface BlueprintTopView {
  readonly viewBox: BlueprintRect;
  readonly roomBoundary: BlueprintRect;
  readonly rearBufferZone: BlueprintRect;
  readonly sideClearanceZones: readonly BlueprintRect[];
  readonly enclosureOuterRect: BlueprintRect;
  readonly screenLine: BlueprintLine;
  readonly bounceBackZone: BlueprintRect;
  readonly hittingMatRect: BlueprintRect;
  readonly screenCenterPoint: BlueprintPoint;
  readonly hittingBallPoint: BlueprintPoint;
  /** Individual ball markers (two separate RH/LH markers when both-handed split tees are required). */
  readonly hittingBallPoints: readonly BlueprintHittingPoint[];
  readonly hittingOffsetArrow: BlueprintOffsetIndicator | null;
  readonly swingEnvelope: BlueprintSwingEnvelopeTop;
  readonly launchMonitorZone: BlueprintDeviceZone;
  readonly launchMonitorPlacement: BlueprintLaunchMonitorPlacement;
  readonly projectorMountZone: BlueprintDeviceZone;
  readonly projectorCone: BlueprintPolygon;
  readonly obstacleShapes: readonly BlueprintObstacleShape[];
  readonly annotations: readonly BlueprintAnnotation[];
}

export interface BlueprintWedgeTrajectorySide {
  readonly startPoint: BlueprintPoint;
  readonly endPoint: BlueprintPoint;
  readonly launchAngleDeg: number;
  readonly hitsBareCeiling: boolean;
  readonly hitsProjector: boolean;
}

/**
 * Side-view 2D geometry in integer millimeters, mapped directly to SVG top-left coordinates.
 * Coordinate system (viewing from the side, impact screen on the left):
 * - xMm: 0 at Front Impact Wall -> room.depthMm at Rear Wall
 * - yMm: 0 at Ceiling -> room.ceilingMm at Floor
 */
export interface BlueprintSideView {
  readonly viewBox: BlueprintRect;
  readonly roomBoundary: BlueprintRect;
  readonly rearBufferZone: BlueprintRect;
  readonly enclosureOuterRect: BlueprintRect;
  readonly screenLine: BlueprintLine;
  readonly hittingMatRect: BlueprintRect;
  readonly golferSilhouette: BlueprintGolferSilhouetteSide;
  readonly swingArc: BlueprintSwingArcSide;
  readonly wedgeTrajectory: BlueprintWedgeTrajectorySide;
  readonly launchMonitorZone: BlueprintDeviceZone | null;
  readonly projectorMountZone: BlueprintDeviceZone;
  readonly projectorLensPoint: BlueprintPoint;
  readonly projectorCone: BlueprintPolygon;
  readonly shadowZone: BlueprintPolygon | null;
  readonly obstacleShapes: readonly BlueprintObstacleShape[];
  readonly annotations: readonly BlueprintAnnotation[];
}

export interface BlueprintGeometry {
  readonly topView: BlueprintTopView;
  readonly sideView: BlueprintSideView;
}

export interface BlueprintSummaryPill {
  readonly id: string;
  readonly status: SafetyStatus;
  readonly label: string;
}

export interface RoomEvaluationOptions {
  readonly enclosure?: CatalogProduct | null;
  readonly projector?: CatalogProduct | null;
  readonly launchMonitor?: CatalogProduct | null;
  readonly mat?: CatalogProduct | null;
  readonly customThrowRatio?: number | null;
  readonly unitSystem?: UnitSystem;
}

export interface RoomEvaluationResult {
  readonly room: RoomSpec;
  readonly overallStatus: SafetyStatus;
  readonly swing: SwingClearanceResult;
  readonly obstacles: readonly ObstacleConflict[];
  readonly optics: OpticsLayoutResult;
  readonly blueprint: BlueprintGeometry;
  readonly summaryPills: readonly BlueprintSummaryPill[];
}

export type TcoLineItemKind = "hardware_msrp" | "vendor_unlock_one_time" | "vendor_subscription" | "software_license";

export interface TcoLineItem {
  readonly kind: TcoLineItemKind;
  readonly category?: CategoryId;
  readonly productSlug?: string;
  readonly label: string;
  readonly billingNote: string;
  readonly upfrontUsd: number;
  readonly year1SubscriptionUsd: number;
  readonly years2To3SubscriptionUsd: number;
  readonly threeYearTotalUsd: number;
  readonly missingMsrp?: boolean;
}

export interface ThreeYearTcoInput {
  readonly hardwareProducts: readonly CatalogProduct[];
  readonly softwareProduct?: CatalogProduct | null;
  readonly softwareCompatibility?: readonly SoftwareCompatibilityRule[];
}

export interface ThreeYearTcoResult {
  readonly upfrontHardwareUsd: number;
  readonly oneTimeUnlockUsd: number;
  readonly year1SubscriptionsUsd: number;
  readonly year1TotalUsd: number;
  readonly years2To3SubscriptionsUsd: number;
  readonly threeYearSubscriptionsTotalUsd: number;
  readonly threeYearTotalUsd: number;
  readonly chosenSoftwareBillingMode: SoftwareBillingMode | null;
  readonly appliedCompatibilityRule: SoftwareCompatibilityRule | null;
  readonly hasMissingMsrp: boolean;
  readonly lineItems: readonly TcoLineItem[];
}

export interface SimBuildSelection {
  readonly launchMonitorSlug?: string | null;
  readonly enclosureSlug?: string | null;
  readonly projectorSlug?: string | null;
  readonly matSlug?: string | null;
  readonly softwareSlug?: string | null;
  readonly accessorySlug?: string | null;
  readonly customThrowRatio?: number | null;
}

export const COMPATIBILITY_CHECK_IDS = [
  "space_fit",
  "offset_and_handedness",
  "software_link",
  "optics_fit",
  "pc_and_budget",
] as const;

export type CompatibilityCheckId = (typeof COMPATIBILITY_CHECK_IDS)[number];

export interface CompatibilityCheckItem {
  readonly id: CompatibilityCheckId;
  readonly title: string;
  readonly status: SafetyStatus;
  readonly summary: string;
  readonly details: readonly string[];
}

export interface ResolvedBuildProducts {
  readonly launchMonitor: CatalogProduct | null;
  readonly enclosure: CatalogProduct | null;
  readonly projector: CatalogProduct | null;
  readonly mat: CatalogProduct | null;
  readonly software: CatalogProduct | null;
  readonly accessory: CatalogProduct | null;
}

export interface BuildCompatibilityReport {
  readonly overallStatus: SafetyStatus;
  readonly effectiveRoom: RoomSpec;
  readonly selection: SimBuildSelection;
  readonly resolvedProducts: ResolvedBuildProducts;
  readonly roomEvaluation: RoomEvaluationResult;
  readonly tco: ThreeYearTcoResult;
  readonly checks: readonly CompatibilityCheckItem[];
}

export interface ProductRoomFitResult {
  readonly fits: boolean;
  readonly status: SafetyStatus;
  readonly reasons: readonly string[];
  /** True when room depth was assessed using general 3-part guidelines because manufacturer minimum depth was not published. */
  readonly isDepthEstimated: boolean;
  /** Non-null human-readable estimation notice when general depth guidelines were applied. */
  readonly depthEstimateNote: string | null;
}

export type BuildTierId = "budget" | "mid" | "tour";

export interface RecommendedTierBuild {
  readonly tier: BuildTierId;
  readonly label: string;
  readonly available: boolean;
  readonly unavailableReason: string | null;
  readonly note: string;
  readonly selection: SimBuildSelection;
  readonly report: BuildCompatibilityReport;
  /** Inherent room constraints (e.g., irons-only ceiling, narrow-bay offset, structural beam) regardless of gear chosen. */
  readonly roomLimitedReasons: readonly string[];
  /** Conflicts caused by the chosen hardware/software combination itself (empty when gear fits cleanly). */
  readonly productConflicts: readonly string[];
}

export interface ShareableSimState {
  readonly room: RoomSpec;
  readonly selection?: SimBuildSelection;
}

export interface DecodedShareState {
  readonly room: RoomSpec;
  readonly selection: SimBuildSelection;
  readonly recoveredFromPartial: boolean;
  readonly recoveredFields: readonly string[];
}

export interface FormatRedditMarkdownInput {
  readonly room: RoomSpec;
  readonly selection?: SimBuildSelection;
  readonly report?: BuildCompatibilityReport;
  readonly bundle?: CatalogBundle;
  readonly shareUrl?: string;
  readonly unitSystem?: UnitSystem;
}
