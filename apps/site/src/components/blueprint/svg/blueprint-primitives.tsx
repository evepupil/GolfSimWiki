import type { SceneCallout, SceneLineItem, SceneRectItem, SceneTick, SceneWallCollar, StatusIconKind } from "../scene";
import { statusBgVar, statusFgVar, statusStrokeVar, type BlueprintSvgIds } from "./blueprint-defs";

export function resolveStrokeColor(tone: SceneLineItem["strokeTone"] | SceneRectItem["strokeTone"]): string {
  switch (tone) {
    case "brand":
      return "var(--brand)";
    case "input":
      return "var(--input)";
    case "grid":
      return "var(--blueprint-grid)";
    case "foreground":
      return "var(--foreground)";
    case "muted":
      return "var(--muted-foreground)";
    case "none":
    case undefined:
      return "none";
    default:
      return statusStrokeVar(tone);
  }
}

export function resolveRectFill(item: SceneRectItem, ids: BlueprintSvgIds): string {
  if (item.hatch === "danger") return `url(#${ids.dangerHatchId})`;
  if (item.hatch === "warn") return `url(#${ids.warnHatchId})`;
  if (item.hatch === "buffer") return `url(#${ids.bufferHatchId})`;
  if (item.hatch === "wall") return `url(#${ids.wallHatchId})`;

  switch (item.fillTone) {
    case "buffer":
      return `url(#${ids.bufferHatchId})`;
    case "secondary":
      return "var(--secondary)";
    case "card":
      return "var(--card)";
    case "mat":
      return "var(--status-safe-bg)";
    case "matStrip":
      return "var(--brand)";
    default:
      return statusBgVar(item.fillTone);
  }
}

export function SvgWallCollar({
  collar,
  wallHatchId,
}: {
  readonly collar: SceneWallCollar;
  readonly wallHatchId: string;
}) {
  const { outerRect: o, innerRect: i } = collar;
  const d = [
    `M ${o.x.toFixed(2)} ${o.y.toFixed(2)}`,
    `H ${(o.x + o.width).toFixed(2)}`,
    `V ${(o.y + o.height).toFixed(2)}`,
    `H ${o.x.toFixed(2)} Z`,
    `M ${i.x.toFixed(2)} ${i.y.toFixed(2)}`,
    `V ${(i.y + i.height).toFixed(2)}`,
    `H ${(i.x + i.width).toFixed(2)}`,
    `V ${i.y.toFixed(2)} Z`,
  ].join(" ");

  return (
    <path
      fillRule="evenodd"
      d={d}
      fill={`url(#${wallHatchId})`}
      stroke="var(--foreground)"
      strokeOpacity={0.45}
      strokeWidth={1.2}
    />
  );
}

export function SvgSceneRect({ item, ids }: { readonly item: SceneRectItem; readonly ids: BlueprintSvgIds }) {
  const stroke = resolveStrokeColor(item.strokeTone);
  const fill = resolveRectFill(item, ids);
  return (
    <rect
      x={item.rect.x}
      y={item.rect.y}
      width={Math.max(0, item.rect.width)}
      height={Math.max(0, item.rect.height)}
      rx={item.radius}
      fill={fill}
      fillOpacity={item.fillOpacity}
      stroke={stroke}
      strokeOpacity={item.strokeOpacity}
      strokeWidth={item.strokeWidth}
      strokeDasharray={item.strokeDash ? item.strokeDash.join(" ") : undefined}
    />
  );
}

export function SvgSceneLine({ line, ids }: { readonly line: SceneLineItem; readonly ids?: BlueprintSvgIds }) {
  let markerEnd: string | undefined;
  if (line.arrowEnd && ids) {
    if (line.strokeTone === "danger") markerEnd = `url(#${ids.arrowDangerId})`;
    else if (line.strokeTone === "warn") markerEnd = `url(#${ids.arrowWarnId})`;
    else if (line.strokeTone === "brand") markerEnd = `url(#${ids.arrowWedgeSafeId})`;
  }

  return (
    <line
      x1={line.x1}
      y1={line.y1}
      x2={line.x2}
      y2={line.y2}
      stroke={resolveStrokeColor(line.strokeTone)}
      strokeWidth={line.strokeWidth}
      strokeOpacity={line.strokeOpacity}
      strokeDasharray={line.strokeDash ? line.strokeDash.join(" ") : undefined}
      markerEnd={markerEnd}
    />
  );
}

export function SvgStatusVectorIcon({
  icon,
  x,
  y,
  size,
  color,
}: {
  readonly icon: StatusIconKind;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly color: string;
}) {
  if (icon === "none" || icon === "optics") {
    return null;
  }
  const s = size / 10;
  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${s.toFixed(4)})`} aria-hidden="true">
      {icon === "check" && (
        <path
          d="M 1.4 5.2 L 3.8 7.6 L 8.6 2.4"
          fill="none"
          stroke={color}
          strokeWidth={1.6 / s}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {icon === "warn" && (
        <>
          <path d="M 5 1.2 L 9 8.6 L 1 8.6 Z" fill="none" stroke={color} strokeWidth={1.3 / s} strokeLinejoin="round" />
          <line x1={5} y1={3.8} x2={5} y2={6.1} stroke={color} strokeWidth={1.3 / s} strokeLinecap="round" />
          <circle cx={5} cy={7.4} r={0.65} fill={color} />
        </>
      )}
      {icon === "danger" && (
        <>
          <path
            d="M 2.2 2.2 L 7.8 7.8 M 7.8 2.2 L 2.2 7.8"
            fill="none"
            stroke={color}
            strokeWidth={1.5 / s}
            strokeLinecap="round"
          />
        </>
      )}
    </g>
  );
}

export function SvgCalloutsLayer({ callouts }: { readonly callouts: readonly SceneCallout[] }) {
  return (
    <g aria-hidden="true">
      {callouts.map((callout) => {
        const stroke = callout.status === "neutral" ? "var(--input)" : statusStrokeVar(callout.status);
        const bg = statusBgVar(callout.status);
        const fg = statusFgVar(callout.status);
        const hasIcon = callout.icon !== "none";
        const lines = callout.lines && callout.lines.length > 0 ? callout.lines : [callout.text];
        const isMultiline = lines.length > 1;
        const cornerRadius = Math.min(10, callout.pillRect.height / 2);
        const iconSize = callout.fontSize * 0.86;
        const leftPad = 6.5;
        const rightPad = 6.5;
        const iconGap = 4.5;
        const lineHeight = callout.fontSize * 1.24;
        const iconX = callout.pillRect.x + leftPad;
        const iconY = isMultiline
          ? callout.pillRect.y + 5.5
          : callout.pillRect.y + (callout.pillRect.height - iconSize) / 2;
        const textCenterX = hasIcon
          ? callout.pillRect.x +
            leftPad +
            iconSize +
            iconGap +
            (callout.pillRect.width - leftPad - iconSize - iconGap - rightPad) / 2
          : callout.pillRect.x + callout.pillRect.width / 2;
        const blockHeight = lines.length * lineHeight;
        const firstLineY = isMultiline
          ? callout.pillRect.y + (callout.pillRect.height - blockHeight) / 2 + callout.fontSize * 0.92
          : callout.pillRect.y + callout.pillRect.height / 2 + callout.fontSize * 0.34;
        const l0 = callout.leaderPoints[0];
        const l1 = callout.leaderPoints[1];

        return (
          <g key={callout.id}>
            {l0 && l1 && (
              <>
                <line
                  x1={l0.x}
                  y1={l0.y}
                  x2={l1.x}
                  y2={l1.y}
                  stroke={stroke}
                  strokeOpacity={0.78}
                  strokeWidth={1.1}
                  strokeDasharray="2.5 2.5"
                />
                <circle cx={l1.x} cy={l1.y} r={2.3} fill={stroke} />
              </>
            )}

            <rect
              x={callout.pillRect.x}
              y={callout.pillRect.y}
              width={callout.pillRect.width}
              height={callout.pillRect.height}
              rx={cornerRadius}
              fill="var(--card)"
            />
            <rect
              x={callout.pillRect.x}
              y={callout.pillRect.y}
              width={callout.pillRect.width}
              height={callout.pillRect.height}
              rx={cornerRadius}
              fill={bg}
              stroke={stroke}
              strokeWidth={1.1}
              strokeDasharray={callout.dashedBorder ? "4 3" : undefined}
            />

            {hasIcon && <SvgStatusVectorIcon icon={callout.icon} x={iconX} y={iconY} size={iconSize} color={fg} />}

            <text
              x={textCenterX}
              y={firstLineY}
              textAnchor="middle"
              fill={fg}
              fontSize={callout.fontSize}
              fontWeight={600}
              className="tabular-nums"
            >
              {lines.map((line, idx) => (
                <tspan key={`${callout.id}-l${String(idx)}`} x={textCenterX} dy={idx === 0 ? 0 : lineHeight}>
                  {line}
                </tspan>
              ))}
            </text>
          </g>
        );
      })}
    </g>
  );
}

export function SvgRulerTicks({
  xTicks,
  yTicks,
  fontSize,
}: {
  readonly xTicks: readonly SceneTick[];
  readonly yTicks: readonly SceneTick[];
  readonly fontSize: number;
}) {
  return (
    <g aria-hidden="true">
      {xTicks.map((tick) =>
        tick.label !== null ? (
          <text
            key={`xt-${String(Math.round(tick.pos))}`}
            x={tick.labelPos.x}
            y={tick.labelPos.y}
            textAnchor="middle"
            fill="var(--muted-foreground)"
            fontSize={fontSize}
            className="tabular-nums"
          >
            {tick.label}
          </text>
        ) : null,
      )}
      {yTicks.map((tick) =>
        tick.label !== null ? (
          <text
            key={`yt-${String(Math.round(tick.pos))}`}
            x={tick.labelPos.x}
            y={tick.labelPos.y}
            textAnchor="end"
            fill="var(--muted-foreground)"
            fontSize={fontSize}
            className="tabular-nums"
          >
            {tick.label}
          </text>
        ) : null,
      )}
    </g>
  );
}
