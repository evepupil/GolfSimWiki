import type { SafetyStatus } from "@golfsim/sim-core";

export type SemanticTone = SafetyStatus | "optics" | "neutral";

export type StatusIconKind = "check" | "warn" | "danger" | "optics" | "none";

export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
}

export interface ViewportRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SceneWallCollar {
  readonly outerRect: ViewportRect;
  readonly innerRect: ViewportRect;
  readonly wallThickness: number;
}

export interface SceneTick {
  readonly pos: number;
  readonly isMajor: boolean;
  readonly label: string | null;
  readonly labelPos: ViewportPoint;
}

export interface SceneLineItem {
  readonly id: string;
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly strokeTone: SemanticTone | "brand" | "input" | "grid" | "foreground" | "muted";
  readonly strokeWidth: number;
  readonly strokeDash?: readonly number[];
  readonly strokeOpacity?: number;
  readonly arrowEnd?: boolean;
}

export interface SceneRectItem {
  readonly id: string;
  readonly rect: ViewportRect;
  readonly radius?: number;
  readonly fillTone: SemanticTone | "buffer" | "secondary" | "card" | "mat" | "matStrip";
  readonly fillOpacity?: number;
  readonly hatch?: "wall" | "buffer" | "danger" | "warn";
  readonly strokeTone?: SemanticTone | "brand" | "foreground" | "muted" | "none";
  readonly strokeWidth?: number;
  readonly strokeDash?: readonly number[];
  readonly strokeOpacity?: number;
}

export interface ScenePolygonItem {
  readonly id: string;
  readonly points: readonly ViewportPoint[];
  readonly fillTone: SemanticTone | "opticsGrad";
  readonly fillOpacity?: number;
  readonly hatch?: "danger" | "warn";
  readonly strokeTone: SemanticTone;
  readonly strokeWidth: number;
  readonly strokeDash?: readonly number[];
  readonly strokeOpacity?: number;
}

export interface SceneEllipseItem {
  readonly id: string;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly fillTone: SemanticTone;
  readonly fillOpacity: number;
  readonly hatch?: "danger";
  readonly strokeTone: SemanticTone;
  readonly strokeWidth: number;
  readonly strokeDash?: readonly number[];
}

export interface SceneBallMarker {
  readonly id: string;
  readonly center: ViewportPoint;
  readonly radius: number;
  readonly handednessTag?: "RH" | "LH";
  readonly tagPos?: ViewportPoint;
}

export interface SceneOffsetArrow {
  readonly originDot: ViewportPoint;
  readonly originRadius: number;
  readonly segments: readonly SceneLineItem[];
  readonly status: "warn" | "danger";
}

export type PathCommand =
  | { readonly type: "M"; readonly x: number; readonly y: number }
  | { readonly type: "L"; readonly x: number; readonly y: number }
  | {
      readonly type: "C";
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly x: number;
      readonly y: number;
    }
  | { readonly type: "Q"; readonly cx: number; readonly cy: number; readonly x: number; readonly y: number }
  | { readonly type: "Z" };

export interface SceneGolferTop {
  readonly id: string;
  readonly ghost: boolean;
  readonly shoes: readonly {
    readonly rect: ViewportRect;
    readonly radius: number;
    readonly rotateDeg: number;
    readonly pivot: ViewportPoint;
  }[];
  readonly forearms: readonly ViewportPoint[];
  readonly torso: {
    readonly cx: number;
    readonly cy: number;
    readonly rx: number;
    readonly ry: number;
  };
  readonly shaft: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
  readonly clubheadCommands: readonly PathCommand[];
  readonly capVisor: {
    readonly cx: number;
    readonly cy: number;
    readonly rx: number;
    readonly ry: number;
  };
  readonly head: {
    readonly cx: number;
    readonly cy: number;
    readonly r: number;
  };
  readonly bounds: ViewportRect;
}

export interface SceneGolferSide {
  readonly anchorX: number;
  readonly headTopY: number;
  readonly scale: number;
  readonly bounds: ViewportRect;
}

export interface SceneProjectorTop {
  readonly chassisRect: ViewportRect;
  readonly lensRect: ViewportRect;
  readonly status: SemanticTone;
  readonly isRearClamped: boolean;
}

export interface SceneProjectorSide {
  readonly mountPlateRect: ViewportRect;
  readonly dropMastRect: ViewportRect;
  readonly lensPivot: ViewportPoint;
  readonly bodyRect: ViewportRect;
  readonly lensRect: ViewportRect;
  readonly louverLines: readonly SceneLineItem[];
  readonly tiltDeg: number;
  readonly status: SemanticTone;
  readonly isRearClamped: boolean;
}

export interface SceneSwingArcSide {
  readonly start: ViewportPoint;
  readonly c1: ViewportPoint;
  readonly c2: ViewportPoint;
  readonly apex: ViewportPoint;
  readonly c3: ViewportPoint;
  readonly c4: ViewportPoint;
  readonly end: ViewportPoint;
  readonly fillClosePoints: readonly [ViewportPoint, ViewportPoint];
  readonly status: SemanticTone;
  readonly dashed: boolean;
  readonly ceilingOvershootMm: number;
  readonly ceilingLineY: number;
  readonly ceilingCrossSpan: { readonly x1: number; readonly x2: number } | null;
  readonly collisionBandRect: ViewportRect | null;
}

export interface SceneWedgeTrajectory {
  readonly start: ViewportPoint;
  readonly end: ViewportPoint;
  readonly arcRadius: number;
  readonly arcStartPoint: ViewportPoint;
  readonly arcEndPoint: ViewportPoint;
  readonly launchAngleDeg: number;
  readonly hitsProjector: boolean;
  readonly hitsBareCeiling: boolean;
  readonly tone: "brand" | "warn";
  readonly labelText: string | null;
  readonly labelPos: ViewportPoint;
  readonly labelAlign: "start" | "end";
  readonly fontSize: number;
}

export interface SceneCallout {
  readonly id: string;
  readonly text: string;
  readonly lines?: readonly string[] | undefined;
  readonly status: SemanticTone;
  readonly icon: StatusIconKind;
  readonly dashedBorder: boolean;
  readonly pillRect: ViewportRect;
  readonly anchor: ViewportPoint;
  readonly leaderPoints: readonly ViewportPoint[];
  readonly fontSize: number;
}

export interface SceneLegendItem {
  readonly id: string;
  readonly label: string;
  readonly swatchKind: "safe-line" | "warn-dash" | "danger-hatch" | "optics-cone" | "wedge-dash";
  readonly icon: StatusIconKind;
}

export interface BlueprintTopViewScene {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly roomRect: ViewportRect;
  readonly wallCollar: SceneWallCollar;
  readonly gridLines: readonly SceneLineItem[];
  readonly xTicks: readonly SceneTick[];
  readonly yTicks: readonly SceneTick[];
  readonly rearBufferRect: ViewportRect;
  readonly sideClearanceRects: readonly SceneRectItem[];
  readonly bounceBackOverlayRect: ViewportRect | null;
  readonly projectorCone: ScenePolygonItem;
  readonly enclosureRect: SceneRectItem;
  readonly screenLine: SceneLineItem;
  readonly centerline: SceneLineItem;
  readonly swingEnvelope: SceneEllipseItem;
  readonly hittingMatRect: SceneRectItem;
  readonly hittingStripRects: readonly SceneRectItem[];
  readonly hittingZoneRect: SceneRectItem | null;
  readonly golfers: readonly SceneGolferTop[];
  readonly projectorMountZone: SceneRectItem;
  readonly projectorUnit: SceneProjectorTop;
  readonly launchMonitorDistanceLine: SceneLineItem | null;
  readonly launchMonitorZone: SceneRectItem;
  readonly obstacles: readonly SceneRectItem[];
  readonly offsetArrow: SceneOffsetArrow | null;
  readonly ballMarkers: readonly SceneBallMarker[];
  readonly callouts: readonly SceneCallout[];
  readonly tickFontSize: number;
}

export interface BlueprintSideViewScene {
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly roomRect: ViewportRect;
  readonly wallCollar: SceneWallCollar;
  readonly gridLines: readonly SceneLineItem[];
  readonly xTicks: readonly SceneTick[];
  readonly yTicks: readonly SceneTick[];
  readonly rearBufferRect: ViewportRect;
  readonly enclosureRect: SceneRectItem;
  readonly projectorCone: ScenePolygonItem;
  readonly shadowZone: ScenePolygonItem | null;
  readonly swingArc: SceneSwingArcSide;
  readonly screenLine: SceneLineItem;
  readonly hittingMatRect: SceneRectItem;
  readonly obstacles: readonly SceneRectItem[];
  readonly wedgeTrajectory: SceneWedgeTrajectory | null;
  readonly golfer: SceneGolferSide;
  readonly launchMonitorZone: SceneRectItem | null;
  readonly projectorMountZone: SceneRectItem;
  readonly projectorUnit: SceneProjectorSide;
  readonly ballMarker: SceneBallMarker;
  readonly callouts: readonly SceneCallout[];
  readonly tickFontSize: number;
}

export interface BlueprintScene {
  readonly topView: BlueprintTopViewScene;
  readonly sideView: BlueprintSideViewScene;
  readonly legendItems: readonly SceneLegendItem[];
}
