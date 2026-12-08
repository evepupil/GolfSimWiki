import type { SemanticTone } from "../scene";

export interface BlueprintSvgIds {
  readonly wallHatchId: string;
  readonly bufferHatchId: string;
  readonly dangerHatchId: string;
  readonly warnHatchId: string;
  readonly coneGradId: string;
  readonly roomClipId: string;
  readonly overshootClipId: string;
  readonly arrowWarnId: string;
  readonly arrowDangerId: string;
  readonly arrowWedgeSafeId: string;
  readonly arrowWedgeWarnId: string;
}

export function createBlueprintSvgIds(prefix: string): BlueprintSvgIds {
  return {
    wallHatchId: `${prefix}-wall`,
    bufferHatchId: `${prefix}-buffer`,
    dangerHatchId: `${prefix}-danger`,
    warnHatchId: `${prefix}-warn`,
    coneGradId: `${prefix}-cone-grad`,
    roomClipId: `${prefix}-room-clip`,
    overshootClipId: `${prefix}-overshoot-clip`,
    arrowWarnId: `${prefix}-arrow-warn`,
    arrowDangerId: `${prefix}-arrow-danger`,
    arrowWedgeSafeId: `${prefix}-wedge-safe`,
    arrowWedgeWarnId: `${prefix}-wedge-warn`,
  };
}

export function statusStrokeVar(status: SemanticTone): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-stroke)";
    case "warn":
      return "var(--status-warn-stroke)";
    case "danger":
      return "var(--status-danger-stroke)";
    case "optics":
      return "var(--optics-stroke)";
    case "neutral":
      return "var(--border)";
  }
}

export function statusBgVar(status: SemanticTone): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-bg)";
    case "warn":
      return "var(--status-warn-bg)";
    case "danger":
      return "var(--status-danger-bg)";
    case "optics":
      return "var(--optics-bg)";
    case "neutral":
      return "var(--card)";
  }
}

export function statusFgVar(status: SemanticTone): string {
  switch (status) {
    case "safe":
      return "var(--status-safe-fg)";
    case "warn":
      return "var(--status-warn-fg)";
    case "danger":
      return "var(--status-danger-fg)";
    case "optics":
      return "var(--optics-fg)";
    case "neutral":
      return "var(--foreground)";
  }
}

interface BlueprintDefsProps {
  readonly ids: BlueprintSvgIds;
  readonly roomRect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly viewWidth: number;
}

/**
 * Per-SVG `<defs>` block mounted directly inside each `<svg>` element so standalone
 * SVG fragments never lose patterns, gradients, or arrowheads (review #17).
 */
export function BlueprintDefs({ ids, roomRect, viewWidth }: BlueprintDefsProps) {
  return (
    <defs>
      <clipPath id={ids.roomClipId}>
        <rect x={roomRect.x} y={roomRect.y} width={Math.max(0, roomRect.width)} height={Math.max(0, roomRect.height)} />
      </clipPath>

      <clipPath id={ids.overshootClipId}>
        <rect x={0} y={0} width={viewWidth} height={Math.max(0, roomRect.y)} />
      </clipPath>

      <pattern id={ids.wallHatchId} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="8" height="8" fill="var(--secondary)" fillOpacity="0.65" />
        <line x1="0" y1="0" x2="0" y2="8" stroke="var(--foreground)" strokeOpacity="0.24" strokeWidth="1.25" />
      </pattern>

      <pattern
        id={ids.bufferHatchId}
        width="10"
        height="10"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <line x1="0" y1="0" x2="0" y2="10" stroke="var(--muted-foreground)" strokeOpacity="0.28" strokeWidth="1.5" />
      </pattern>

      <pattern id={ids.dangerHatchId} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="9" height="9" fill="var(--status-danger-bg)" fillOpacity="0.55" />
        <line x1="0" y1="0" x2="0" y2="9" stroke="var(--status-danger-stroke)" strokeOpacity="0.65" strokeWidth="2" />
      </pattern>

      <pattern id={ids.warnHatchId} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="10" height="10" fill="var(--status-warn-bg)" fillOpacity="0.45" />
        <line x1="0" y1="0" x2="0" y2="10" stroke="var(--status-warn-stroke)" strokeOpacity="0.5" strokeWidth="1.5" />
      </pattern>

      <linearGradient id={ids.coneGradId} x1="100%" y1="0%" x2="0%" y2="50%">
        <stop offset="0%" stopColor="var(--optics-stroke)" stopOpacity="0.26" />
        <stop offset="100%" stopColor="var(--optics-stroke)" stopOpacity="0.08" />
      </linearGradient>

      <marker id={ids.arrowWarnId} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-warn-stroke)" />
      </marker>

      <marker
        id={ids.arrowDangerId}
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="6"
        markerHeight="6"
        orient="auto"
      >
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-danger-stroke)" />
      </marker>

      <marker
        id={ids.arrowWedgeSafeId}
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="5.5"
        markerHeight="5.5"
        orient="auto"
      >
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--brand)" />
      </marker>

      <marker
        id={ids.arrowWedgeWarnId}
        viewBox="0 0 10 10"
        refX="8"
        refY="5"
        markerWidth="5.5"
        markerHeight="5.5"
        orient="auto"
      >
        <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="var(--status-warn-stroke)" />
      </marker>
    </defs>
  );
}
