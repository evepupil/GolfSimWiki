import { SIDE_GOLFER_CAD, pathCommandsToSvgD, type SceneGolferSide, type SceneGolferTop } from "../scene";

export function TopViewGolferSvg({ golfer }: { readonly golfer: SceneGolferTop }) {
  const forearmsD = golfer.forearms
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(" ")
    .concat(" Z");

  if (golfer.ghost) {
    return (
      <g aria-hidden="true" opacity={0.55}>
        <g
          fill="var(--foreground)"
          fillOpacity={0.05}
          stroke="var(--muted-foreground)"
          strokeWidth={1.1}
          strokeDasharray="3 3"
        >
          {golfer.shoes.map((shoe, idx) => (
            <rect
              key={`gs-${String(idx)}`}
              x={shoe.rect.x}
              y={shoe.rect.y}
              width={shoe.rect.width}
              height={shoe.rect.height}
              rx={shoe.radius}
              transform={`rotate(${String(shoe.rotateDeg)} ${shoe.pivot.x.toFixed(1)} ${shoe.pivot.y.toFixed(1)})`}
            />
          ))}
          <ellipse cx={golfer.torso.cx} cy={golfer.torso.cy} rx={golfer.torso.rx} ry={golfer.torso.ry} />
          <line x1={golfer.shaft.x1} y1={golfer.shaft.y1} x2={golfer.shaft.x2} y2={golfer.shaft.y2} />
          <circle cx={golfer.head.cx} cy={golfer.head.cy} r={golfer.head.r} />
        </g>
      </g>
    );
  }

  return (
    <g aria-hidden="true">
      <g fill="var(--foreground)" fillOpacity={0.22} stroke="var(--foreground)" strokeWidth={1.35}>
        {golfer.shoes.map((shoe, idx) => (
          <rect
            key={`s-${String(idx)}`}
            x={shoe.rect.x}
            y={shoe.rect.y}
            width={shoe.rect.width}
            height={shoe.rect.height}
            rx={shoe.radius}
            transform={`rotate(${String(shoe.rotateDeg)} ${shoe.pivot.x.toFixed(1)} ${shoe.pivot.y.toFixed(1)})`}
          />
        ))}
      </g>

      <path
        d={forearmsD}
        fill="var(--foreground)"
        fillOpacity={0.14}
        stroke="var(--foreground)"
        strokeWidth={1.35}
        strokeLinejoin="round"
      />

      <ellipse cx={golfer.torso.cx} cy={golfer.torso.cy} rx={golfer.torso.rx} ry={golfer.torso.ry} fill="var(--card)" />
      <ellipse
        cx={golfer.torso.cx}
        cy={golfer.torso.cy}
        rx={golfer.torso.rx}
        ry={golfer.torso.ry}
        fill="var(--foreground)"
        fillOpacity={0.2}
        stroke="var(--foreground)"
        strokeWidth={1.65}
      />

      <line
        x1={golfer.shaft.x1}
        y1={golfer.shaft.y1}
        x2={golfer.shaft.x2}
        y2={golfer.shaft.y2}
        stroke="var(--foreground)"
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <path
        d={pathCommandsToSvgD(golfer.clubheadCommands)}
        fill="var(--foreground)"
        fillOpacity={0.82}
        stroke="var(--foreground)"
        strokeWidth={1.2}
      />

      <ellipse
        cx={golfer.capVisor.cx}
        cy={golfer.capVisor.cy}
        rx={golfer.capVisor.rx}
        ry={golfer.capVisor.ry}
        fill="var(--foreground)"
        fillOpacity={0.72}
      />
      <circle
        cx={golfer.head.cx}
        cy={golfer.head.cy}
        r={golfer.head.r}
        fill="var(--card)"
        stroke="var(--foreground)"
        strokeWidth={1.75}
      />
      <circle cx={golfer.head.cx} cy={golfer.head.cy} r={golfer.head.r} fill="var(--foreground)" fillOpacity={0.12} />
    </g>
  );
}

export function SideViewGolferSvg({ golfer }: { readonly golfer: SceneGolferSide }) {
  const invScale = 1 / Math.max(0.0001, golfer.scale);

  return (
    <g
      transform={`translate(${golfer.anchorX.toFixed(2)} ${golfer.headTopY.toFixed(2)}) scale(${golfer.scale.toFixed(5)})`}
      aria-hidden="true"
    >
      <g fill="var(--card)">
        <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.underlayTrousers)} />
        <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.underlayTorso)} />
        <circle
          cx={SIDE_GOLFER_CAD.underlayHead.cx}
          cy={SIDE_GOLFER_CAD.underlayHead.cy}
          r={SIDE_GOLFER_CAD.underlayHead.r}
        />
      </g>

      <g fill="var(--foreground)" fillOpacity={0.78} stroke="var(--foreground)" strokeWidth={1.5 * invScale}>
        <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.leadShoe)} />
        <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.trailShoe)} />
      </g>

      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.trousers)}
        fill="var(--foreground)"
        fillOpacity={0.18}
        stroke="var(--foreground)"
        strokeWidth={1.65 * invScale}
        strokeLinejoin="round"
      />

      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.torso)}
        fill="var(--foreground)"
        fillOpacity={0.28}
        stroke="var(--foreground)"
        strokeWidth={1.7 * invScale}
        strokeLinejoin="round"
      />
      <rect
        x={SIDE_GOLFER_CAD.belt.x}
        y={SIDE_GOLFER_CAD.belt.y}
        width={SIDE_GOLFER_CAD.belt.width}
        height={SIDE_GOLFER_CAD.belt.height}
        rx={SIDE_GOLFER_CAD.belt.radius}
        fill="var(--foreground)"
        fillOpacity={0.62}
      />

      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.neck)}
        fill="var(--foreground)"
        fillOpacity={0.18}
        stroke="var(--foreground)"
        strokeWidth={1.4 * invScale}
      />
      <circle
        cx={SIDE_GOLFER_CAD.head.cx}
        cy={SIDE_GOLFER_CAD.head.cy}
        r={SIDE_GOLFER_CAD.head.r}
        fill="var(--foreground)"
        fillOpacity={0.15}
        stroke="var(--foreground)"
        strokeWidth={1.65 * invScale}
      />
      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.capCrown)}
        fill="var(--foreground)"
        fillOpacity={0.78}
        stroke="var(--foreground)"
        strokeWidth={1.4 * invScale}
      />
      <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.capBrim)} fill="var(--foreground)" fillOpacity={0.85} />

      <path d={pathCommandsToSvgD(SIDE_GOLFER_CAD.leadArm)} fill="var(--card)" />
      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.leadArm)}
        fill="var(--foreground)"
        fillOpacity={0.24}
        stroke="var(--foreground)"
        strokeWidth={1.6 * invScale}
        strokeLinejoin="round"
      />
      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.trailArm)}
        fill="var(--foreground)"
        fillOpacity={0.22}
        stroke="var(--foreground)"
        strokeWidth={1.5 * invScale}
        strokeLinejoin="round"
      />
      <circle
        cx={SIDE_GOLFER_CAD.glove.cx}
        cy={SIDE_GOLFER_CAD.glove.cy}
        r={SIDE_GOLFER_CAD.glove.r}
        fill="var(--card)"
        stroke="var(--foreground)"
        strokeWidth={1.6 * invScale}
      />

      <line
        x1={SIDE_GOLFER_CAD.shaft.x1}
        y1={SIDE_GOLFER_CAD.shaft.y1}
        x2={SIDE_GOLFER_CAD.shaft.x2}
        y2={SIDE_GOLFER_CAD.shaft.y2}
        stroke="var(--foreground)"
        strokeWidth={2.2 * invScale}
        strokeLinecap="round"
      />
      <path
        d={pathCommandsToSvgD(SIDE_GOLFER_CAD.clubhead)}
        fill="var(--foreground)"
        fillOpacity={0.88}
        stroke="var(--foreground)"
        strokeWidth={1.4 * invScale}
      />
    </g>
  );
}
